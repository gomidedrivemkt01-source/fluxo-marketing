"""One registry of read tools over the demand board.

Every caller (the MCP endpoint, the internal chat and scheduled summaries) goes through
``run_tool``: it reloads the person's access, checks the same permissions as the REST API,
validates the arguments, limits the call rate and records an audit event.
"""

import time as clock
import uuid
from collections.abc import Callable
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from typing import Annotated, Any, Literal, cast
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import BaseModel, ConfigDict, Field, ValidationError
from sqlalchemy import func, or_, select
from sqlalchemy.engine import RowMapping
from sqlalchemy.orm import Session
from sqlalchemy.sql import Select

from app.api.access import require_permission
from app.api.calendar import calendar_cards
from app.api.errors import ApiError
from app.api.performance import personal_performance
from app.api.reports import STATUS_LABELS, operational_report
from app.auth.service import Principal
from app.core.config import get_settings
from app.models import (
    AuditEvent,
    Comment,
    Company,
    Demand,
    DemandCategory,
    DemandUpdate,
    Membership,
    MembershipStatus,
    PermissionRole,
    TimeEntry,
    UserProfile,
    WorkflowStage,
    utc_now,
)

READ_PERMISSION = "demands:read"
AUDIT_EVENT = "ASSISTANT_TOOL_CALLED"
CALLS_PER_MINUTE = 60
Status = Literal[
    "WAITING_EXECUTION",
    "IN_PROGRESS",
    "WAITING_INFORMATION",
    "WAITING_APPROVAL",
    "BLOCKED",
    "SCHEDULED",
    "COMPLETED",
]
SearchTerm = Annotated[str, Field(max_length=180)]
Channel = Literal["mcp", "chat", "summary"]


class ToolError(ValueError):
    """A refusal the person can read: bad arguments, missing access or no such card."""


def actor_for(db: Session, organization_id: uuid.UUID, profile_id: uuid.UUID) -> Principal:
    """Reload the person's current access; tools never trust a cached role."""
    row = db.execute(
        select(Membership, UserProfile, PermissionRole)
        .join(UserProfile, UserProfile.id == Membership.user_profile_id)
        .join(PermissionRole, PermissionRole.id == Membership.permission_role_id)
        .where(
            Membership.organization_id == organization_id,
            Membership.user_profile_id == profile_id,
            PermissionRole.organization_id == organization_id,
        )
    ).one_or_none()
    if row is None:
        raise ToolError("Conta sem acesso ao Fluxo Marketing.")
    membership, profile, role = row
    # The REST handlers reused here never read the web session.
    return Principal(cast(Any, None), profile, membership, role)


def zone_of(actor: Principal) -> ZoneInfo:
    try:
        return ZoneInfo(actor.profile.timezone)
    except (ValueError, ZoneInfoNotFoundError):
        return ZoneInfo("America/Sao_Paulo")


def public_url() -> str:
    return str(get_settings().public_url).rstrip("/")


def board_query(org: uuid.UUID) -> Select[Any]:
    return (
        select(
            Demand.id,
            Demand.public_id,
            Demand.title,
            Demand.status,
            Demand.priority,
            Demand.deadline_at,
            Company.name.label("company"),
            DemandCategory.name.label("category"),
            WorkflowStage.name.label("stage"),
            UserProfile.full_name.label("assignee"),
        )
        .select_from(Demand)
        .outerjoin(Company, Company.id == Demand.primary_company_id)
        .outerjoin(DemandCategory, DemandCategory.id == Demand.category_id)
        .outerjoin(WorkflowStage, WorkflowStage.id == Demand.current_stage_id)
        .outerjoin(UserProfile, UserProfile.id == Demand.current_assignee_id)
        .where(
            Demand.organization_id == org,
            Demand.deleted_at.is_(None),
            or_(Demand.archived_at.is_(None), Demand.status == "COMPLETED"),
        )
    )


def card_link(card_id: uuid.UUID, title: str) -> dict[str, str]:
    return {"id": str(card_id), "title": title, "url": f"{public_url()}/demands?card={card_id}"}


def details(row: RowMapping) -> dict[str, str | None]:
    return {
        "codigo": row["public_id"],
        "situacao": row["status"],
        "prioridade": row["priority"],
        "empresa": row["company"],
        "categoria": row["category"],
        "etapa": row["stage"],
        "responsavel": row["assignee"],
        "prazo": row["deadline_at"].isoformat() if row["deadline_at"] else None,
    }


def queue_item(row: RowMapping) -> dict[str, Any]:
    return {**card_link(row["id"], row["title"]), **details(row)}


def find_card(db: Session, actor: Principal, key: str) -> RowMapping:
    stmt = board_query(actor.membership.organization_id).add_columns(
        func.left(Demand.description, 12000).label("description")
    )
    try:
        stmt = stmt.where(Demand.id == uuid.UUID(key))
    except ValueError:
        stmt = stmt.where(Demand.public_id == key.strip())
    row = db.execute(stmt).mappings().one_or_none()
    if row is None:
        raise ToolError("Demanda não encontrada.")
    return row


def call_rest(handler: Callable[..., Any], **kwargs: Any) -> Any:
    try:
        return handler(**kwargs)
    except ApiError as error:
        raise ToolError(error.message) from error


def first(items: list[Any], limit: int) -> list[Any]:
    return items[:limit]


# Arguments --------------------------------------------------------------------------------


class Args(BaseModel):
    model_config = ConfigDict(extra="forbid")


class SearchArgs(Args):
    query: SearchTerm = Field(description="Palavras do título, código, marca, etapa ou pessoa.")


class FetchArgs(Args):
    id: str = Field(min_length=1, max_length=100, description="ID ou código do card.")


class QueueArgs(Args):
    minhas: bool = Field(default=False, description="Só cards da pessoa conectada.")
    atrasadas: bool = Field(default=False, description="Só cards com prazo vencido.")
    situacao: Status | None = Field(default=None, description="Sem valor: demandas ativas.")
    empresa: SearchTerm = ""
    responsavel: SearchTerm = ""
    prazo_de: date | None = None
    prazo_ate: date | None = None
    pagina: int = Field(default=1, ge=1, le=100000)


class DayArgs(Args):
    data: date | None = Field(default=None, description="Dia a consultar. Padrão: hoje.")


class PeriodArgs(Args):
    data_inicial: date | None = Field(default=None, description="Padrão: hoje.")
    data_final: date | None = Field(default=None, description="Padrão: hoje.")


class CardArgs(Args):
    id: str = Field(min_length=1, max_length=100, description="ID ou código do card.")


class AgendaArgs(Args):
    de: date = Field(description="Primeiro dia, inclusivo.")
    ate: date = Field(description="Último dia, inclusivo. Até 42 dias.")
    minhas: bool = False


class ReportArgs(Args):
    dias: int = Field(default=30, ge=7, le=365, description="Período quando não há datas.")
    data_inicial: date | None = None
    data_final: date | None = None
    responsavel: SearchTerm = Field(
        default="", description="Nome da pessoa. Só coordenação e administração veem outras."
    )


class NoArgs(Args):
    pass


# Tools ------------------------------------------------------------------------------------


def search_cards(db: Session, actor: Principal, args: SearchArgs) -> dict[str, Any]:
    terms = args.query.strip().split()
    if not terms:
        return {"results": []}
    stmt = board_query(actor.membership.organization_id)
    for term in terms:
        stmt = stmt.where(
            or_(
                *(
                    field.icontains(term, autoescape=True)
                    for field in (
                        Demand.public_id,
                        Demand.title,
                        Company.name,
                        DemandCategory.name,
                        WorkflowStage.name,
                        UserProfile.full_name,
                    )
                )
            )
        )
    rows = db.execute(stmt.order_by(Demand.updated_at.desc(), Demand.id).limit(30)).mappings()
    return {"results": [card_link(row["id"], row["title"]) for row in rows]}


def fetch_card(db: Session, actor: Principal, args: FetchArgs) -> dict[str, Any]:
    row = find_card(db, actor, args.id)
    lines = [f"{k.capitalize()}: {v}" for k, v in details(row).items() if v is not None]
    if row["description"]:
        lines.extend(["", "Descrição (até 12.000 caracteres)", row["description"]])
    comments = db.execute(
        select(UserProfile.full_name, Comment.created_at, func.left(Comment.content, 1200))
        .join(UserProfile, UserProfile.id == Comment.author_id)
        .where(Comment.demand_id == row["id"], Comment.deleted_at.is_(None))
        .order_by(Comment.created_at.desc(), Comment.id.desc())
        .limit(5)
    ).all()
    if comments:
        lines.extend(["", "Comentários mais recentes (até cinco)"])
        lines.extend(
            f"{when.isoformat()} · {name}: {body or 'Comentário com mídia'}"
            for name, when, body in comments
        )
    return {
        **card_link(row["id"], row["title"]),
        "text": "\n".join(lines),
        "metadata": {"codigo": row["public_id"]},
    }


def queue(db: Session, actor: Principal, args: QueueArgs) -> dict[str, Any]:
    zone = zone_of(actor)
    start, end = args.prazo_de, args.prazo_ate
    if start and end and start > end:
        raise ToolError("A data inicial precisa ser anterior ou igual à final.")
    stmt = board_query(actor.membership.organization_id)
    stmt = stmt.where(
        Demand.status == args.situacao if args.situacao else Demand.status != "COMPLETED"
    )
    if args.minhas:
        stmt = stmt.where(Demand.current_assignee_id == actor.profile.id)
    if args.responsavel.strip():
        stmt = stmt.where(
            UserProfile.full_name.icontains(args.responsavel.strip(), autoescape=True)
        )
    if args.empresa.strip():
        stmt = stmt.where(Company.name.icontains(args.empresa.strip(), autoescape=True))
    if args.atrasadas:
        stmt = stmt.where(Demand.status != "COMPLETED", Demand.deadline_at < utc_now())
    if start:
        stmt = stmt.where(Demand.deadline_at >= datetime.combine(start, time.min, zone))
    if end and end != date.max:
        stmt = stmt.where(
            Demand.deadline_at < datetime.combine(end + timedelta(days=1), time.min, zone)
        )
    page = args.pagina
    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    rows = db.execute(
        stmt.order_by(Demand.deadline_at.asc().nulls_last(), Demand.id)
        .limit(25)
        .offset((page - 1) * 25)
    ).mappings()
    return {
        "total": total,
        "pagina": page,
        "proxima_pagina": page + 1 if page * 25 < total else None,
        "fuso": str(zone),
        "consultado_em": utc_now().astimezone(zone).isoformat(),
        "demandas": [queue_item(row) for row in rows],
    }


def performance_brief(result: dict[str, Any]) -> dict[str, Any]:
    """Keep what explains the period; drop minute-by-minute segments."""
    approval = result.get("approval") or {}
    return {
        "periodo": {"de": str(result["startDate"]), "ate": str(result["endDate"])},
        "fuso": result["timezone"],
        "resumo": result["summary"],
        "dias": [
            {**day, "deliveredCards": len(day["deliveredCards"])}
            if isinstance(day.get("deliveredCards"), (list, set))
            else day
            for day in result["days"]
        ],
        "entregas": first(result["deliveries"], 30),
        "retornos": first(result["returns"], 20),
        "aprovacao": {
            "contagens": approval.get("counts"),
            "decididas": approval.get("decided"),
            "taxa_aprovacao": approval.get("approvalRate"),
            "taxa_retrabalho": approval.get("reworkRate"),
        },
        "alertas": first(result.get("alerts") or [], 20),
        "temperatura": result.get("temperature"),
        "comparacoes": result.get("comparisons"),
        "lacunas": first(result.get("gaps") or [], 20),
    }


def run_performance(db: Session, actor: Principal, first_day: date, last_day: date) -> Any:
    return call_rest(
        personal_performance,
        start_date=first_day,
        end_date=last_day,
        gap_minutes=90,
        day_start="08:00",
        day_end="18:00",
        principal=actor,
        db=db,
    )


def my_day(db: Session, actor: Principal, args: DayArgs) -> dict[str, Any]:
    zone = zone_of(actor)
    now = utc_now()
    today = now.astimezone(zone).date()
    day = args.data or today
    if day > today:
        raise ToolError("Consulte hoje ou um dia anterior.")
    day_start = datetime.combine(day, time.min, zone)
    day_end = datetime.combine(day + timedelta(days=1), time.min, zone)
    mine = board_query(actor.membership.organization_id).where(
        Demand.current_assignee_id == actor.profile.id, Demand.status != "COMPLETED"
    )
    rows = list(
        db.execute(mine.order_by(Demand.deadline_at.asc().nulls_last(), Demand.id)).mappings()
    )
    overdue = [r for r in rows if r["deadline_at"] and r["deadline_at"] < now]
    due_today = [r for r in rows if r["deadline_at"] and day_start <= r["deadline_at"] < day_end]
    running = db.execute(
        select(TimeEntry.started_at, Demand.id, Demand.title)
        .join(Demand, Demand.id == TimeEntry.demand_id)
        .where(
            TimeEntry.organization_id == actor.membership.organization_id,
            TimeEntry.user_profile_id == actor.profile.id,
            TimeEntry.state == "RUNNING",
            TimeEntry.deleted_at.is_(None),
        )
    ).all()
    by_status: dict[str, int] = {}
    for row in rows:
        by_status[row["status"]] = by_status.get(row["status"], 0) + 1
    performance = performance_brief(run_performance(db, actor, day, day))
    return {
        "dia": day.isoformat(),
        "fuso": str(zone),
        "pessoa": actor.profile.full_name,
        "cards_ativos": len(rows),
        "por_situacao": {STATUS_LABELS.get(k, k): v for k, v in by_status.items()},
        "atrasadas": [queue_item(r) for r in first(overdue, 20)],
        "total_atrasadas": len(overdue),
        "vencem_no_dia": [queue_item(r) for r in first(due_today, 20)],
        "timers_rodando": [
            {**card_link(card_id, title), "desde": started.astimezone(zone).isoformat()}
            for started, card_id, title in running
        ],
        "desempenho_do_dia": {
            "resumo": performance["resumo"],
            "alertas": performance["alertas"],
            "temperatura": performance["temperatura"],
        },
    }


def my_performance(db: Session, actor: Principal, args: PeriodArgs) -> dict[str, Any]:
    today = utc_now().astimezone(zone_of(actor)).date()
    first_day = args.data_inicial or args.data_final or today
    last_day = args.data_final or (today if args.data_inicial else first_day)
    return performance_brief(run_performance(db, actor, first_day, last_day))


def card_history(db: Session, actor: Principal, args: CardArgs) -> dict[str, Any]:
    zone = zone_of(actor)
    row = find_card(db, actor, args.id)
    events = db.execute(
        select(
            DemandUpdate.created_at, DemandUpdate.kind, DemandUpdate.summary, UserProfile.full_name
        )
        .outerjoin(UserProfile, UserProfile.id == DemandUpdate.created_by)
        .where(DemandUpdate.demand_id == row["id"])
        .order_by(DemandUpdate.created_at.desc(), DemandUpdate.id.desc())
        .limit(60)
    ).all()
    now = utc_now()
    entries = db.execute(
        select(TimeEntry, UserProfile.full_name)
        .join(UserProfile, UserProfile.id == TimeEntry.user_profile_id)
        .where(TimeEntry.demand_id == row["id"], TimeEntry.deleted_at.is_(None))
    ).all()
    minutes: dict[str, float] = {}
    started = False
    for entry, name in entries:
        started = started or entry.source == "TIMER"
        if entry.duration_minutes is not None:
            spent = float(entry.duration_minutes)
        elif entry.state == "RUNNING":
            spent = (now - entry.started_at).total_seconds() / 60
        elif entry.ended_at:
            spent = (entry.ended_at - entry.started_at).total_seconds() / 60
        else:
            spent = 0.0
        minutes[name] = minutes.get(name, 0.0) + max(spent, 0.0)
    return {
        **card_link(row["id"], row["title"]),
        **details(row),
        "timer_ja_iniciado": started,
        "minutos_por_pessoa": {name: round(value) for name, value in minutes.items()},
        "eventos_recentes": [
            {
                "quando": when.astimezone(zone).isoformat(),
                "tipo": kind,
                "resumo": summary[:400],
                "por": name,
            }
            for when, kind, summary, name in events
        ],
    }


def agenda(db: Session, actor: Principal, args: AgendaArgs) -> dict[str, Any]:
    if args.ate < args.de:
        raise ToolError("A data final precisa ser igual ou posterior à inicial.")
    cards = call_rest(
        calendar_cards,
        start=args.de,
        end=args.ate + timedelta(days=1),
        principal=actor,
        db=db,
    )
    if args.minhas:
        cards = [card for card in cards if card.assignee_id == actor.profile.id]
    zone = zone_of(actor)
    return {
        "de": args.de.isoformat(),
        "ate": args.ate.isoformat(),
        "fuso": str(zone),
        "total": len(cards),
        "mostrando": min(len(cards), 60),
        "cards": [
            {
                **card_link(card.id, card.title),
                "codigo": card.public_id,
                "empresa": card.company_name,
                "responsavel": card.assignee_name,
                "etapa": card.stage_name,
                "situacao": card.status,
                "prioridade": card.priority,
                "prazo": card.deadline_at.astimezone(zone).isoformat()
                if card.deadline_at
                else None,
                "iniciado": card.has_started,
            }
            for card in first(cards, 60)
        ],
    }


def operational(db: Session, actor: Principal, args: ReportArgs) -> dict[str, Any]:
    assignee: uuid.UUID | None = None
    name = args.responsavel.strip()
    if name:
        matches = db.execute(
            select(UserProfile.id, UserProfile.full_name)
            .join(Membership, Membership.user_profile_id == UserProfile.id)
            .where(
                Membership.organization_id == actor.membership.organization_id,
                Membership.status == MembershipStatus.ACTIVE,
                UserProfile.full_name.icontains(name, autoescape=True),
            )
            .limit(5)
        ).all()
        if len(matches) != 1:
            names = ", ".join(full for _id, full in matches) or "nenhuma pessoa"
            raise ToolError(f"Informe um nome que identifique uma só pessoa. Encontrado: {names}.")
        assignee = matches[0][0]
    if (args.data_inicial is None) != (args.data_final is None):
        raise ToolError("Informe as duas datas do período ou nenhuma.")
    report = call_rest(
        operational_report,
        days=args.dias,
        start_date=args.data_inicial,
        end_date=args.data_final,
        assignee_id=assignee,
        principal=actor,
        db=db,
    )
    data = report.model_dump(mode="json")
    return {
        "periodo": {"de": data["period_started_at"], "ate": data["period_ended_at"]},
        "escopo": data["scope_profile_name"] or ("equipe" if data["can_view_team"] else None),
        "resumo": data["summary"],
        "por_situacao": data["by_status"],
        "por_responsavel": first(data["by_assignee"], 30),
        "por_empresa": first(data["by_company"], 20),
        "por_etapa": first(data["by_stage"], 20),
        "capacidade": first(data["capacity"], 30),
        "desempenho_por_etapa": first(data["stage_performance"], 20),
        "pedem_atencao": [
            {
                **card_link(uuid.UUID(item["id"]), item["title"]),
                "codigo": item["public_id"],
                "empresa": item["company_name"],
                "responsavel": item["assignee_name"],
                "etapa": item["stage_name"],
                "situacao": item["status"],
                "prazo": item["deadline_at"],
                "motivos": item["reasons"],
            }
            for item in first(data["attention"], 15)
        ],
    }


def catalogs(db: Session, actor: Principal, args: NoArgs) -> dict[str, Any]:
    org = actor.membership.organization_id
    return {
        "situacoes": STATUS_LABELS,
        "empresas": list(
            db.scalars(
                select(Company.name)
                .where(Company.organization_id == org, Company.active)
                .order_by(Company.name)
            )
        ),
        "categorias": list(
            db.scalars(
                select(DemandCategory.name)
                .where(DemandCategory.organization_id == org, DemandCategory.active)
                .order_by(DemandCategory.name)
            )
        ),
        "etapas": sorted(
            set(db.scalars(select(WorkflowStage.name).where(WorkflowStage.organization_id == org)))
        ),
        "pessoas": list(
            db.scalars(
                select(UserProfile.full_name)
                .join(Membership, Membership.user_profile_id == UserProfile.id)
                .where(
                    Membership.organization_id == org,
                    Membership.status == MembershipStatus.ACTIVE,
                )
                .order_by(UserProfile.full_name)
            )
        ),
    }


# Registry ---------------------------------------------------------------------------------


@dataclass(frozen=True)
class Tool:
    name: str
    title: str
    description: str
    args: type[Args]
    run: Callable[[Session, Principal, Any], dict[str, Any]]


TOOLS: dict[str, Tool] = {
    tool.name: tool
    for tool in (
        Tool(
            "search",
            "Buscar demandas",
            "Busca até 30 cards por palavras do título, código, marca, categoria, etapa ou "
            "responsável. Para totais, prazos ou pendências, use consultar_fila.",
            SearchArgs,
            search_cards,
        ),
        Tool(
            "fetch",
            "Consultar um card",
            "Consulta por ID ou código do card. Inclui descrição, prazo, responsável, etapa e "
            "os cinco últimos comentários.",
            FetchArgs,
            fetch_card,
        ),
        Tool(
            "consultar_fila",
            "Consultar a fila de demandas",
            "Conta e lista até 25 cards por página em ordem de prazo. Use minhas para o "
            "responsável conectado, atrasadas para vencidos e COMPLETED para concluídos. As "
            "duas datas de prazo são inclusivas no fuso da pessoa. Sem situação, a fila "
            "contém as demandas ativas.",
            QueueArgs,
            queue,
        ),
        Tool(
            "meu_dia",
            "Meu dia",
            "Resumo do dia da pessoa conectada: cards ativos, atrasados, os que vencem no dia, "
            "timers rodando e o desempenho registrado. Use para planejar ou revisar o dia.",
            DayArgs,
            my_day,
        ),
        Tool(
            "meu_desempenho",
            "Meu desempenho",
            "Desempenho da pessoa conectada em até 31 dias encerrados até hoje: tempo "
            "registrado, avanços de etapa, entregas, retornos, aprovação e alertas.",
            PeriodArgs,
            my_performance,
        ),
        Tool(
            "historico_card",
            "Histórico de um card",
            "Linha do tempo de um card: os 60 eventos mais recentes, se o timer já foi "
            "iniciado e os minutos registrados por pessoa.",
            CardArgs,
            card_history,
        ),
        Tool(
            "agenda",
            "Agenda de prazos",
            "Cards com prazo entre duas datas, até 42 dias, com responsável, etapa e se já "
            "foram iniciados. Mostra até 60 cards e o total; use minhas ou um período menor "
            "para ver todos.",
            AgendaArgs,
            agenda,
        ),
        Tool(
            "relatorio_operacional",
            "Relatório operacional",
            "Totais do período, distribuição por situação, responsável, empresa e etapa, "
            "capacidade, prazos por etapa e cards que pedem atenção. Quem não é da "
            "coordenação vê apenas o próprio relatório.",
            ReportArgs,
            operational,
        ),
        Tool(
            "catalogos",
            "Cadastros",
            "Lista situações, empresas, categorias, etapas e pessoas ativas, para montar "
            "filtros com nomes exatos.",
            NoArgs,
            catalogs,
        ),
    )
}


def recent_calls(db: Session, actor: Principal) -> int:
    return (
        db.scalar(
            select(func.count())
            .select_from(AuditEvent)
            .where(
                AuditEvent.organization_id == actor.membership.organization_id,
                AuditEvent.actor_user_id == actor.profile.id,
                AuditEvent.event_type == AUDIT_EVENT,
                AuditEvent.created_at > utc_now() - timedelta(minutes=1),
            )
        )
        or 0
    )


def run_tool(
    db: Session,
    organization_id: uuid.UUID,
    profile_id: uuid.UUID,
    name: str,
    arguments: dict[str, Any],
    channel: Channel,
) -> dict[str, Any]:
    tool = TOOLS.get(name)
    if tool is None:
        raise ToolError("Ferramenta desconhecida.")
    actor = actor_for(db, organization_id, profile_id)
    try:
        require_permission(actor, READ_PERMISSION)
    except ApiError as error:
        raise ToolError(error.message) from error
    if recent_calls(db, actor) >= CALLS_PER_MINUTE:
        raise ToolError("Muitas consultas em sequência. Aguarde um minuto.")
    try:
        args = tool.args.model_validate(arguments)
    except ValidationError as error:
        raise ToolError(
            "Parâmetros inválidos: "
            + "; ".join(f"{'.'.join(map(str, e['loc']))}: {e['msg']}" for e in error.errors())
        ) from error
    began = clock.monotonic()
    ok = False
    try:
        result = tool.run(db, actor, args)
        ok = True
        return result
    except Exception:
        db.rollback()
        raise
    finally:
        db.add(
            AuditEvent(
                organization_id=organization_id,
                actor_user_id=profile_id,
                event_type=AUDIT_EVENT,
                source=channel,
                metadata_json={
                    "tool": name,
                    "ok": ok,
                    "ms": round((clock.monotonic() - began) * 1000),
                    "arguments": args.model_dump(mode="json"),
                },
            )
        )
        db.commit()


def tool_schemas() -> list[dict[str, Any]]:
    """JSON schemas for an LLM client that calls the registry directly."""
    return [
        {
            "name": tool.name,
            "description": tool.description,
            "input_schema": tool.args.model_json_schema(),
        }
        for tool in TOOLS.values()
    ]

from datetime import timedelta

import pytest
from sqlalchemy import func, select
from test_management_postgres import setup as setup  # noqa: F401

from app.assistant.tools import (
    AUDIT_EVENT,
    CALLS_PER_MINUTE,
    TOOLS,
    ToolError,
    run_tool,
    tool_schemas,
)
from app.models import AuditEvent, DemandUpdate, PermissionRole, TimeEntry, utc_now


def run(s, person, name, arguments=None):
    return run_tool(s.db, s.org.id, s.people[person][0].id, name, arguments or {}, "chat")


def audits(s, ok=None):
    stmt = (
        select(func.count())
        .select_from(AuditEvent)
        .where(AuditEvent.organization_id == s.org.id, AuditEvent.event_type == AUDIT_EVENT)
    )
    if ok is not None:
        stmt = stmt.where(AuditEvent.metadata_json["ok"].as_boolean().is_(ok))
    return s.db.scalar(stmt)


def test_registry_exposes_schemas_for_an_llm_client():
    schemas = {schema["name"]: schema for schema in tool_schemas()}
    assert set(schemas) == set(TOOLS) and len(schemas) == 9
    assert schemas["agenda"]["input_schema"]["required"] == ["de", "ate"]
    assert schemas["catalogos"]["input_schema"]["properties"] == {}


def test_my_day_lists_overdue_cards_and_running_timers(setup):
    s = setup
    card = s.cards[0]
    s.db.add(
        TimeEntry(
            organization_id=s.org.id,
            demand_id=card.id,
            user_profile_id=s.people[1][0].id,
            source="TIMER",
            state="RUNNING",
            started_at=utc_now() - timedelta(minutes=25),
        )
    )
    s.db.commit()
    day = run(s, 1, "meu_dia")
    assert day["pessoa"] == "Pessoa 1" and day["cards_ativos"] == 1
    assert day["total_atrasadas"] == 1 and day["atrasadas"][0]["id"] == str(card.id)
    assert day["timers_rodando"][0]["url"].endswith("/demands?card=" + str(card.id))
    assert "recordedMinutes" in day["desempenho_do_dia"]["resumo"]
    assert run(s, 0, "meu_dia")["cards_ativos"] == 0
    with pytest.raises(ToolError, match="hoje ou um dia anterior"):
        run(s, 1, "meu_dia", {"data": (utc_now() + timedelta(days=3)).date().isoformat()})


def test_performance_and_card_history_use_the_shared_rules(setup):
    s = setup
    card = s.cards[0]
    now = utc_now()
    s.db.add_all(
        [
            TimeEntry(
                organization_id=s.org.id,
                demand_id=card.id,
                user_profile_id=s.people[1][0].id,
                source="TIMER",
                state="COMPLETED",
                started_at=now - timedelta(minutes=50),
                ended_at=now - timedelta(minutes=20),
                duration_minutes=30,
            ),
            DemandUpdate(
                demand_id=card.id,
                created_by=s.people[1][0].id,
                kind="STAGE_CHANGED",
                summary="Etapa alterada para Produção",
            ),
        ]
    )
    s.db.commit()
    history = run(s, 0, "historico_card", {"id": card.public_id})
    assert history["timer_ja_iniciado"] and history["minutos_por_pessoa"] == {"Pessoa 1": 30}
    assert history["eventos_recentes"][0]["resumo"] == "Etapa alterada para Produção"
    performance = run(s, 1, "meu_desempenho")
    assert {"resumo", "dias", "entregas", "aprovacao"} <= set(performance)
    with pytest.raises(ToolError):
        run(s, 1, "meu_desempenho", {"data_inicial": "2026-01-01", "data_final": "2026-12-01"})


def test_reports_keep_the_team_scope_for_coordination_only(setup):
    s = setup
    team = run(s, 0, "relatorio_operacional", {"responsavel": "Pessoa 1"})
    assert team["escopo"] == "Pessoa 1"
    with pytest.raises(ToolError, match="uma só pessoa"):
        run(s, 0, "relatorio_operacional", {"responsavel": "Pessoa"})
    member = PermissionRole(
        organization_id=s.org.id, code="member", name="Equipe", permissions=["demands:read"]
    )
    s.db.add(member)
    s.db.flush()
    s.people[2][1].permission_role_id = member.id
    s.db.commit()
    own = run(s, 2, "relatorio_operacional")
    assert own["escopo"] == "Pessoa 2"
    with pytest.raises(ToolError, match="próprio relatório"):
        run(s, 2, "relatorio_operacional", {"responsavel": "Pessoa 1"})


def test_agenda_and_catalogs(setup):
    s = setup
    today = utc_now().date()
    agenda = run(
        s,
        0,
        "agenda",
        {"de": (today - timedelta(days=7)).isoformat(), "ate": today.isoformat()},
    )
    assert str(s.cards[0].id) in {card["id"] for card in agenda["cards"]}
    mine = run(
        s,
        1,
        "agenda",
        {"de": (today - timedelta(days=7)).isoformat(), "ate": today.isoformat(), "minhas": True},
    )
    assert {card["responsavel"] for card in mine["cards"]} == {"Pessoa 1"}
    with pytest.raises(ToolError):
        run(
            s,
            0,
            "agenda",
            {"de": today.isoformat(), "ate": (today + timedelta(days=60)).isoformat()},
        )
    catalogs = run(s, 0, "catalogos")
    assert "Pessoa 0" in catalogs["pessoas"] and "Vídeo" in catalogs["categorias"]


def test_permissions_arguments_audit_and_rate_limit(setup):
    s = setup
    with pytest.raises(ToolError, match="Parâmetros inválidos"):
        run(s, 0, "consultar_fila", {"pagina": 0})
    with pytest.raises(ToolError, match="desconhecida"):
        run(s, 0, "apagar_tudo")
    run(s, 0, "search", {"query": "Card"})
    with pytest.raises(ToolError):
        run(s, 0, "fetch", {"id": "nao-existe"})
    assert audits(s, ok=True) == 1 and audits(s, ok=False) == 1
    s.people[0][1].permission_role_id = None
    s.db.commit()
    with pytest.raises(ToolError, match="sem acesso"):
        run(s, 0, "search", {"query": "Card"})
    role = s.db.get(PermissionRole, s.people[1][1].permission_role_id)
    role.permissions = ["catalog:read"]
    s.db.commit()
    with pytest.raises(ToolError, match="permissão"):
        run(s, 1, "search", {"query": "Card"})
    role.permissions = ["*"]
    s.db.add_all(
        AuditEvent(
            organization_id=s.org.id,
            actor_user_id=s.people[3][0].id,
            event_type=AUDIT_EVENT,
            source="chat",
        )
        for _ in range(CALLS_PER_MINUTE)
    )
    s.db.commit()
    with pytest.raises(ToolError, match="Aguarde um minuto"):
        run(s, 3, "search", {"query": "Card"})
    assert run(s, 1, "search", {"query": "Card"})["results"]

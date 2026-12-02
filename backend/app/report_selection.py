from collections import defaultdict
from collections.abc import Callable
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Any
from uuid import UUID

from app.models import Demand, DemandStageVisit, UserProfile
from app.report_flow import (
    NO_PERSON,
    NO_ROLE,
    RISK_BANDS,
    FlowFunctions,
    VisitStart,
    active_card,
    deadline_band,
)
from app.report_pace import MIN_SAMPLE


@dataclass(frozen=True)
class ReportSelection:
    category: str | None = None
    function: str | None = None
    risk: str | None = None
    cohort: str | None = None
    priority: str | None = None
    pace: str | None = None
    day: date | None = None
    unassigned: bool = False
    closer: str | None = None


def current_queue(
    cards: list[Demand],
    by_card: dict[UUID, list[DemandStageVisit]],
    actions: dict[UUID, str | None],
    functions: FlowFunctions,
    starts: dict[UUID, VisitStart],
    deadlines: dict[tuple[UUID, UUID | None, UUID | None], datetime],
    scope: UUID | None,
    now: datetime,
    warning_days: int,
    percentile: Callable[[list[float], float], float | None],
) -> dict[UUID, dict[str, Any]]:
    historical = defaultdict(list)
    for sequence in by_card.values():
        for previous_visit in sequence:
            if scope and scope != previous_visit.assignee_id:
                continue
            if (
                not previous_visit.inferred
                and previous_visit.left_at
                and now - timedelta(days=90) <= previous_visit.left_at <= now
                and actions.get(previous_visit.id) in {"ADVANCE", "COMPLETE"}
            ):
                start = starts[previous_visit.id]
                entered = start.assignment if scope else start.stage
                historical[functions.visit_role(previous_visit)].append(
                    (previous_visit.left_at - entered).total_seconds() / 3600
                )
    p90 = {
        key: percentile(values, 0.9)
        for key, values in historical.items()
        if len(values) >= MIN_SAMPLE and key != NO_ROLE
    }
    rows = {}
    for card in cards:
        if not active_card(card) or (scope and card.current_assignee_id != scope):
            continue
        role = functions.role(card.workflow_version_id, card.current_stage_id)
        visit = next(
            (
                v
                for v in reversed(by_card[card.id])
                if v.left_at is None
                and v.workflow_stage_id == card.current_stage_id
                and not v.inferred
            ),
            None,
        )
        stage_start = starts[visit.id] if visit else None
        age = max(0.0, (now - stage_start.stage).total_seconds() / 3600) if stage_start else None
        owned_age = (
            (now - stage_start.assignment).total_seconds() / 3600 if stage_start and scope else age
        )
        sla = functions.sla(card)
        deadline = deadlines.get((card.id, card.workflow_version_id, card.current_stage_id))
        reason = None
        if card.status == "BLOCKED":
            reason = "Bloqueio registrado"
        elif deadline and deadline < now:
            reason = "Prazo da etapa vencido"
        elif age is not None and sla and age > sla:
            reason = "Acima do SLA da etapa"
        elif (
            owned_age is not None
            and not sla
            and (reference := p90.get(role)) is not None
            and owned_age > reference
        ):
            reason = "Acima do P90 da função"
        due = (card.deadline_at - now).total_seconds() / 3600 if card.deadline_at else None
        remaining = functions.remaining_workflow_hours(card, age)
        rows[card.id] = {
            "functionId": role,
            "personId": str(card.current_assignee_id or NO_PERSON),
            "risk": deadline_band(card, now, warning_days),
            "ageHours": age,
            "stalled": bool(reason),
            "reason": reason,
            "dueHours": due,
            "slackHours": due - remaining if due is not None and remaining is not None else None,
        }
    return rows


def selected_cards(
    cards: list[Demand],
    selection: ReportSelection,
    queues: dict[UUID, dict[str, Any]],
    priority_groups: dict[str, set[UUID]],
    pace_rows: list[dict[str, Any]],
    cohort_sets: dict[str, set[UUID]],
    activity: set[UUID],
) -> set[UUID]:
    ids = {
        card.id
        for card in cards
        if not selection.category or str(card.category_id or "unclassified") == selection.category
    }
    if selection.risk:
        ids &= {key for key, q in queues.items() if q["risk"] == selection.risk}
    if selection.unassigned:
        ids &= {key for key, q in queues.items() if q["personId"] == NO_PERSON}
    if selection.cohort:
        ids &= cohort_sets.get(selection.cohort, set())
    if selection.priority:
        ids &= priority_groups.get(selection.priority, set())
    if selection.pace:
        ids &= {row["cardId"] for row in pace_rows if row["state"] == selection.pace}
    if selection.day:
        ids &= activity
    return ids


def queue_summary(
    queues: dict[UUID, dict[str, Any]],
    names: dict[str, str],
    profiles: dict[UUID, UserProfile],
    percentile: Callable[[list[float], float], float | None],
) -> dict[str, Any]:
    grouped = defaultdict(list)
    for q in queues.values():
        grouped[q["functionId"], q["personId"]].append(q)
    people = {str(p.id): p.full_name for p in profiles.values()}
    heat = []
    for (role, person), group in grouped.items():
        ages = [q["ageHours"] for q in group if q["ageHours"] is not None]
        heat.append(
            {
                "functionId": role,
                "functionName": names.get(role, "Função do histórico"),
                "personId": person,
                "personName": people.get(
                    person, "Sem responsável" if person == NO_PERSON else "Pessoa do histórico"
                ),
                "count": len(group),
                "stalled": sum(q["stalled"] for q in group),
                "overdue": sum(q["risk"] == "overdue" for q in group),
                "medianAgeHours": percentile(ages, 0.5),
            }
        )
    return {
        "heat": sorted(heat, key=lambda h: (h["functionName"], h["personName"])),
        "bands": [
            {"id": band, "count": sum(q["risk"] == band for q in queues.values())}
            for band in RISK_BANDS
        ],
        "stalled": sum(q["stalled"] for q in queues.values()),
        "noSlack": sum(
            q["slackHours"] is not None and q["slackHours"] < 0 for q in queues.values()
        ),
        "measuredSlack": sum(q["slackHours"] is not None for q in queues.values()),
    }

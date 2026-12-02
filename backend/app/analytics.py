"""Evidence-based stage participation, final deliveries and operational analytics.

Assignment, timer activity and the person clicking a button do not constitute a
delivery. A real forward handoff is attributed to the recorded stage assignee.
Confirmed credit is distinct per person/card and dated by final completion.
"""

import math
import uuid
from collections import defaultdict
from datetime import datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from app.models import (
    Company,
    Demand,
    DemandCategory,
    DemandStageVisit,
    DemandUpdate,
    TimeEntry,
    UserProfile,
    Workflow,
    WorkflowStage,
    WorkflowVersion,
)
from app.report_flow import NO_PERSON, NO_ROLE, FlowFunctions, priority_signals
from app.report_pace import PACE_STATES, timer_pace
from app.report_selection import ReportSelection, current_queue, queue_summary, selected_cards


def percentile(values: list[float], fraction: float) -> float | None:
    if not values:
        return None
    ordered = sorted(values)
    index = (len(ordered) - 1) * fraction
    low, high = math.floor(index), math.ceil(index)
    return round(ordered[low] + (ordered[high] - ordered[low]) * (index - low), 1)


def version_positions(version: WorkflowVersion | None) -> dict[str, int]:
    return {
        str(item["id"]): int(item.get("position", index))
        for index, item in enumerate((version.definition if version else {}).get("stages", []))
        if isinstance(item, dict) and item.get("id")
    }


def stage_exit(
    visit: DemandStageVisit,
    following: DemandStageVisit | None,
    events: list[DemandUpdate],
    versions: dict[uuid.UUID, WorkflowVersion],
) -> str | None:
    snapshot = visit.acceptance_snapshot or {}
    if not visit.left_at or (visit.inferred and not snapshot.get("exitRecordedAt")):
        return None
    action = snapshot.get("exitAction")
    target = snapshot.get("exitStageId")
    if (
        not action
        and following
        and not following.inferred
        and abs((following.entered_at - visit.left_at).total_seconds()) <= 1
        and str((following.acceptance_snapshot or {}).get("fromStageId"))
        == str(visit.workflow_stage_id)
    ):
        action = following.action.upper()
        target = str(following.workflow_stage_id)
    positions = version_positions(versions.get(visit.workflow_version_id))
    terminal = bool(positions) and positions.get(str(visit.workflow_stage_id)) == max(
        positions.values()
    )
    if (
        not action
        and terminal
        and any(
            event.kind == "DEMAND_COMPLETED"
            and (event.payload or {}).get("action") == "advance"
            and str((event.payload or {}).get("fromStageId")) == str(visit.workflow_stage_id)
            and 0 <= (event.created_at - visit.left_at).total_seconds() <= 60
            for event in events
        )
    ):
        action = "COMPLETE"
    if action == "MANUAL":
        if (
            target in positions
            and str(visit.workflow_stage_id) in positions
            and positions[target] > positions[str(visit.workflow_stage_id)]
        ):
            return "ADVANCE"
        return None
    if action == "COMPLETE" and not terminal:
        return None
    return str(action) if action else None


def recorded_outcomes(
    cards: list[Demand],
    by_card: dict[uuid.UUID, list[DemandStageVisit]],
    events_by_card: dict[uuid.UUID, list[DemandUpdate]],
    versions: dict[uuid.UUID, WorkflowVersion],
    now: datetime,
) -> tuple[
    dict[uuid.UUID, str | None],
    dict[uuid.UUID, datetime],
    dict[uuid.UUID, datetime],
    dict[uuid.UUID, DemandStageVisit],
]:
    actions, final_dates, verified, closing_visits = {}, {}, {}, {}
    for card in cards:
        sequence = by_card[card.id]
        history = events_by_card[card.id]
        for index, visit in enumerate(sequence):
            following = sequence[index + 1] if index + 1 < len(sequence) else None
            actions[visit.id] = stage_exit(visit, following, history, versions)
        if card.status != "COMPLETED":
            continue
        terminals = [v for v in sequence if actions.get(v.id) == "COMPLETE" and v.left_at]
        completed = [e.created_at for e in history if e.kind == "DEMAND_COMPLETED"]
        at = (
            max(completed)
            if completed
            else max((v.left_at for v in terminals if v.left_at is not None), default=None)
        )
        if at is None or at > now:
            continue
        final_dates[card.id] = at
        closing = next(
            (
                v
                for v in reversed(terminals)
                if v.left_at and 0 <= (at - v.left_at).total_seconds() <= 60
            ),
            None,
        )
        if closing:
            verified[card.id], closing_visits[card.id] = at, closing
    return actions, final_dates, verified, closing_visits


def build_analytics(
    *,
    demands: list[Demand],
    visits: list[DemandStageVisit],
    events: list[DemandUpdate],
    entries: list[TimeEntry],
    versions: dict[uuid.UUID, WorkflowVersion],
    profiles: dict[uuid.UUID, UserProfile],
    stages: dict[uuid.UUID, WorkflowStage],
    workflows: dict[uuid.UUID, Workflow],
    companies: dict[uuid.UUID, Company],
    categories: dict[uuid.UUID, DemandCategory],
    scope_profile_id: uuid.UUID | None,
    started_at: datetime,
    ended_at: datetime,
    now: datetime,
    timezone_name: str,
    warning_days: int,
    role_names: dict[str, str] | None = None,
    stage_deadlines: dict[tuple[uuid.UUID, uuid.UUID | None, uuid.UUID | None], datetime]
    | None = None,
    selection: ReportSelection = ReportSelection(),
) -> dict[str, Any]:
    try:
        zone = ZoneInfo(timezone_name)
    except ZoneInfoNotFoundError:
        zone = ZoneInfo("America/Sao_Paulo")
    if selection.day:
        local_start = datetime.combine(selection.day, datetime.min.time(), tzinfo=zone)
        started_at = max(started_at, local_start)
        ended_at = min(ended_at, local_start + timedelta(days=1, microseconds=-1))

    def in_period(at: datetime | None) -> bool:
        return at is not None and started_at <= at <= min(ended_at, now)

    def allowed(person: uuid.UUID | None) -> bool:
        return scope_profile_id is None or person == scope_profile_id

    names = {**(role_names or {}), NO_ROLE: "Sem função identificada"}
    functions = FlowFunctions(versions, stages)
    role = selection.function
    by_card = defaultdict(list)
    for visit in sorted(visits, key=lambda v: v.visit_number):
        by_card[visit.demand_id].append(visit)
    history = defaultdict(list)
    for event in events:
        history[event.demand_id].append(event)
    actions, finals, verified, closers = recorded_outcomes(demands, by_card, history, versions, now)
    cards = {card.id: card for card in demands}
    starts = functions.visit_starts(by_card)
    queues = current_queue(
        demands,
        by_card,
        actions,
        functions,
        starts,
        stage_deadlines or {},
        scope_profile_id,
        now,
        warning_days,
        percentile,
    )
    if role:
        queues = {key: q for key, q in queues.items() if q["functionId"] == role}
    scoped_visits = [
        v
        for v in visits
        if allowed(v.assignee_id) and (not role or functions.visit_role(v) == role)
    ]
    forward = [
        v for v in scoped_visits if v.assignee_id and actions.get(v.id) in {"ADVANCE", "COMPLETE"}
    ]
    advances = [v for v in forward if in_period(v.left_at)]
    pairs = {
        (v.demand_id, v.assignee_id)
        for v in forward
        if v.demand_id in verified
        and in_period(verified[v.demand_id])
        and v.left_at is not None
        and v.left_at <= verified[v.demand_id]
    }
    completed = {key for key, at in finals.items() if in_period(at)}
    if scope_profile_id or role:
        related = {
            v.demand_id
            for v in scoped_visits
            if not v.inferred or (v.acceptance_snapshot or {}).get("exitRecordedAt")
        }
        completed &= related
    awaiting = {(v.demand_id, v.assignee_id) for v in advances if v.demand_id not in verified}
    scoped_entries = [
        e
        for e in entries
        if allowed(e.user_profile_id) and not e.deleted_at and e.demand_id in cards
    ]
    entry_roles = {e.id: functions.timer_role(e, by_card[e.demand_id]) for e in scoped_entries}
    period_entries = [
        e
        for e in scoped_entries
        if e.state == "COMPLETED"
        and in_period(e.ended_at or e.started_at)
        and (not role or entry_roles[e.id] == role)
    ]
    priority = priority_signals(
        demands,
        by_card,
        events,
        actions,
        started_at,
        ended_at,
        now,
        scope_profile_id,
        functions,
        role,
    )
    pace = timer_pace(
        demands,
        scoped_entries,
        entry_roles,
        by_card,
        actions,
        verified,
        functions,
        started_at,
        ended_at,
        now,
        scope_profile_id,
        role,
    )
    deadlines = {}
    for key in completed & closers.keys():
        value = (closers[key].acceptance_snapshot or {}).get("demandDeadlineAt")
        if value:
            try:
                deadlines[key] = finals[key] <= datetime.fromisoformat(
                    str(value).replace("Z", "+00:00")
                )
            except (ValueError, TypeError):
                pass
    groups = {
        "active": set(queues),
        "advanced": {v.demand_id for v in advances},
        "confirmed": {key for key, _ in pairs},
        "awaiting": {key for key, _ in awaiting},
        "completed": completed,
        "timed": {e.demand_id for e in period_entries},
        "onTime": {key for key, met in deadlines.items() if met},
        "stalled": {key for key, q in queues.items() if q["stalled"]},
        "noSlack": {
            key for key, q in queues.items() if q["slackHours"] is not None and q["slackHours"] < 0
        },
    }
    priority_cards = {identifier for group in priority.values() for identifier in group}
    activity = groups["advanced"] | completed | groups["timed"] | priority_cards
    ids = selected_cards(demands, selection, queues, priority, pace, groups, activity)
    if selection.closer:
        ids &= {
            key
            for key in completed
            if str((closers[key].assignee_id if key in closers else None) or NO_PERSON)
            == selection.closer
        }
    if role:
        ids &= (
            {v.demand_id for v in scoped_visits}
            | {e.demand_id for e in period_entries}
            | set(queues)
            | priority_cards
        )
    queues = {key: q for key, q in queues.items() if key in ids}
    queue = queue_summary(queues, names, profiles, percentile)
    completed = completed & ids
    pairs = {(key, who) for key, who in pairs if key in ids}
    awaiting = {(key, who) for key, who in awaiting if key in ids}
    advances = [v for v in advances if v.demand_id in ids]
    days: dict[str, dict[str, Any]] = {}
    cursor = started_at.astimezone(zone).date()
    while cursor <= ended_at.astimezone(zone).date():
        days[cursor.isoformat()] = dict(
            date=cursor.isoformat(),
            cardsCompleted=0,
            confirmedContributions=0,
            stageAdvances=0,
            trackedMinutes=0,
        )
        cursor += timedelta(days=1)
    series: dict[str, dict[str, list[int]]] = defaultdict(lambda: defaultdict(lambda: [0, 0]))

    def day(at: datetime) -> str:
        return at.astimezone(zone).date().isoformat()

    for key in completed:
        date_key = day(finals[key])
        days[date_key]["cardsCompleted"] += 1
        owner = closers[key].assignee_id if key in closers else None
        # A private report measures unique related completions, as in its KPI.
        series[str(scope_profile_id or owner or NO_PERSON)][date_key][0] += 1
    for key, who in pairs:
        date_key = day(verified[key])
        days[date_key]["confirmedContributions"] += 1
        series[str(who)][date_key][1] += 1

    people: dict[uuid.UUID, dict[str, Any]] = {}

    def person(who: uuid.UUID) -> dict[str, Any]:
        if who not in people:
            profile = profiles.get(who)
            people[who] = {
                "profileId": str(who),
                "name": profile.full_name if profile else "Pessoa do histórico",
                "stageAdvances": 0,
                "advancedCards": set(),
                "awaitingFinal": 0,
                "confirmedDeliveries": 0,
                "trackedMinutes": 0,
                "activeCards": 0,
                "overdueCards": 0,
                "pace": dict.fromkeys(PACE_STATES, 0),
            }
        return people[who]

    for _, who in pairs:
        assert who is not None
        person(who)["confirmedDeliveries"] += 1
    for _, who in awaiting:
        assert who is not None
        person(who)["awaitingFinal"] += 1
    for visit in advances:
        assert visit.left_at is not None and visit.assignee_id is not None
        days[day(visit.left_at)]["stageAdvances"] += 1
        row = person(visit.assignee_id)
        row["stageAdvances"] += 1
        row["advancedCards"].add(visit.demand_id)
    for key, q in queues.items():
        who = cards[key].current_assignee_id
        if who:
            row = person(who)
            row["activeCards"] += 1
            row["overdueCards"] += int(q["risk"] == "overdue")

    dwell: dict[str, dict[str, Any]] = defaultdict(
        lambda: {
            "hours": [],
            "returns": 0,
            "within": 0,
            "measured": 0,
            "stages": set(),
            "workflows": set(),
            "minutes": 0,
        }
    )
    for visit in scoped_visits:
        if visit.demand_id not in ids or visit.inferred or not in_period(visit.left_at):
            continue
        action = actions.get(visit.id)
        if action not in {"COMPLETE", "ADVANCE", "RETURN"}:
            continue
        row = dwell[functions.visit_role(visit)]
        row["stages"].add(visit.workflow_stage_id)
        if version := versions.get(visit.workflow_version_id):
            row["workflows"].add(version.workflow_id)
        if action == "RETURN":
            row["returns"] += 1
            continue
        assert visit.left_at is not None
        start = starts[visit.id]
        entered = start.assignment if scope_profile_id else start.stage
        hours = max(0.0, (visit.left_at - entered).total_seconds() / 3600)
        row["hours"].append(hours)
        sla = (visit.acceptance_snapshot or {}).get("slaHours")
        if isinstance(sla, (int, float)) and sla > 0:
            row["measured"] += 1
            row["within"] += int((visit.left_at - start.stage).total_seconds() <= sla * 3600)

    allocation: dict[uuid.UUID | None, int] = defaultdict(int)
    for entry in period_entries:
        if entry.demand_id not in ids:
            continue
        minutes = entry.duration_minutes or 0
        person(entry.user_profile_id)["trackedMinutes"] += minutes
        days[day(entry.ended_at or entry.started_at)]["trackedMinutes"] += minutes
        allocation[cards[entry.demand_id].category_id] += minutes
        if minutes:
            dwell[entry_roles[entry.id]]["minutes"] += minutes
    stage_rows = [
        {
            "id": key,
            "name": names.get(key, "Função do histórico"),
            "stageCount": len(row["stages"]),
            "workflowCount": len(row["workflows"]),
            "completedVisits": len(row["hours"]),
            "totalHours": round(sum(row["hours"]), 1),
            "trackedMinutes": row["minutes"],
            "medianHours": percentile(row["hours"], 0.5),
            "p90Hours": percentile(row["hours"], 0.9),
            "returns": row["returns"],
            "slaRate": round(row["within"] / row["measured"] * 100) if row["measured"] else None,
            "measuredSla": row["measured"],
        }
        for key, row in dwell.items()
    ]
    stage_rows.sort(key=lambda row: (-(row["p90Hours"] or 0), -row["trackedMinutes"], row["name"]))
    color_slots = {identifier: index for index, identifier in enumerate(sorted(categories))}
    category_rows = []
    for identifier, minutes in allocation.items():
        category = categories.get(identifier) if identifier else None
        category_rows.append(
            {
                "id": str(identifier or "unclassified"),
                "label": category.name if category else "Sem categoria",
                "colorIndex": color_slots.get(identifier, len(categories))
                if identifier
                else len(categories),
                "minutes": minutes,
            }
        )
    pace_details = []
    for item in pace:
        key, who = item["cardId"], item["personId"]
        if key not in ids or (selection.pace and item["state"] != selection.pace):
            continue
        row = person(who)
        row["pace"][item["state"]] += 1
        pace_details.append(
            {
                **item,
                "cardId": str(key),
                "personId": str(who),
                "name": row["name"],
                "title": cards[key].title,
                "canOpen": not cards[key].deleted_at,
            }
        )
    for row in people.values():
        row["advancedCards"] = len(row["advancedCards"])
    person_rows = sorted(people.values(), key=lambda row: row["name"].casefold())
    person_names = {row["profileId"]: row["name"] for row in person_rows}
    visible_names = {
        str(key): profile.full_name for key, profile in profiles.items() if allowed(key)
    }
    trend_people = [
        {
            "id": identifier,
            "name": visible_names.get(
                identifier,
                person_names.get(
                    identifier,
                    "Sem responsável final comprovado"
                    if identifier == NO_PERSON
                    else "Pessoa do histórico",
                ),
            ),
            "days": dict(series[identifier]),
        }
        for identifier in dict.fromkeys([*person_names, *series])
    ]

    def card_row(key: uuid.UUID) -> dict[str, Any]:
        card = cards[key]
        q = queues.get(key, {})
        company = companies.get(card.primary_company_id) if card.primary_company_id else None
        return {
            "id": str(key),
            "title": card.title,
            "publicId": card.public_id,
            "canOpen": not card.deleted_at,
            "companyName": company.name if company else None,
            "deadlineAt": card.deadline_at,
            "risk": q.get("risk"),
            "dueHours": q.get("dueHours"),
            "slackHours": q.get("slackHours"),
            "reason": q.get("reason")
            or {
                "overdue": "Prazo vencido",
                "dueSoon": f"Menos de {warning_days} dias",
                "undated": "Sem prazo",
            }.get(q.get("risk", "")),
            "functionName": names.get(q.get("functionId", "")),
            "ageHours": q.get("ageHours"),
        }

    ordered_ids = sorted(
        ids,
        key=lambda key: (
            key not in queues,
            cards[key].deadline_at is None,
            cards[key].deadline_at or now,
            cards[key].public_id,
        ),
    )
    attention = [
        card_row(key)
        for key in ordered_ids
        if key in queues
        and (
            queues[key]["risk"] in {"overdue", "dueSoon", "undated"}
            or queues[key]["stalled"]
            or key in groups["noSlack"]
        )
    ]
    cycle_hours = [
        (finals[k] - cards[k].created_at).total_seconds() / 3600
        for k in completed
        if finals[k] >= cards[k].created_at
    ]
    measured = [met for k, met in deadlines.items() if k in completed]
    bands = {b["id"]: b["count"] for b in queue["bands"]}
    return {
        "summary": {
            "confirmedDeliveries": len(pairs),
            "awaitingFinal": len(awaiting),
            "completedCards": len(completed),
            "advancedCards": len({v.demand_id for v in advances}),
            "stageAdvances": len(advances),
            "activeCards": len(queues),
            "overdueCards": bands["overdue"],
            "dueSoon": bands["dueSoon"],
            "trackedMinutes": sum(allocation.values()),
            "medianCycleHours": percentile(cycle_hours, 0.5),
            "p90CycleHours": percentile(cycle_hours, 0.9),
            "onTimeRate": round(sum(measured) / len(measured) * 100) if measured else None,
            "measuredDeadlines": len(measured),
        },
        "people": person_rows,
        "trend": list(days.values()),
        "trendPeople": trend_people,
        "granularity": "day",
        "stages": stage_rows,
        "timeAllocation": sorted(category_rows, key=lambda row: (-row["minutes"], row["label"])),
        "deadlineRisk": queue["bands"],
        "queue": queue,
        "attention": attention,
        "priorities": {key: len(values & ids) for key, values in priority.items()},
        "paceDetails": pace_details,
        "matchedCount": len(ids),
        "matchedCards": [card_row(k) for k in ordered_ids]
        if selection != ReportSelection()
        else [],
        "quality": {
            "inferredVisitsExcluded": sum(
                bool(v.inferred) for v in scoped_visits if v.demand_id in ids
            ),
            "completedWithoutFinalEvidence": len(completed - verified.keys()),
            "verifiedCompletedCards": len(completed & verified.keys()),
            "undatedActive": bands["undated"],
            "unassignedActive": sum(q["personId"] == NO_PERSON for q in queues.values()),
            "openTimersExcluded": sum(
                e.demand_id in ids
                and e.state in {"PAUSED", "RUNNING"}
                and (not role or entry_roles[e.id] == role)
                for e in scoped_entries
            ),
        },
    }

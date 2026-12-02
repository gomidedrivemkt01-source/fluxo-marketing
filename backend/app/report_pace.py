"""Compare recorded effort to earlier, completed cards of comparable scope."""

from bisect import bisect_left
from collections import defaultdict
from datetime import datetime, timedelta
from itertools import accumulate
from typing import Any
from uuid import UUID

from app.models import Demand, DemandStageVisit, TimeEntry
from app.report_flow import NO_ROLE, FlowFunctions, active_card

MIN_SAMPLE = 8
PACE_STATES = ("above", "typical", "below", "inProgress", "noBase")


def timer_pace(
    cards: list[Demand],
    entries: list[TimeEntry],
    entry_roles: dict[UUID, str],
    by_card: dict[UUID, list[DemandStageVisit]],
    actions: dict[UUID, str | None],
    finals: dict[UUID, datetime],
    functions: FlowFunctions,
    start: datetime,
    end: datetime,
    now: datetime,
    scope: UUID | None,
    role: str | None,
) -> list[dict[str, Any]]:
    minutes: dict[tuple[UUID, UUID], int] = defaultdict(int)
    signatures = defaultdict(set)
    people_by_card = defaultdict(set)
    for card in cards:
        for visit in by_card[card.id]:
            if visit.assignee_id is None or (scope and scope != visit.assignee_id):
                continue
            if actions.get(visit.id) not in {"ADVANCE", "COMPLETE"}:
                continue
            function = functions.visit_role(visit)
            if not role or function == role:
                signatures[card.id, visit.assignee_id].add(function)
                people_by_card[card.id].add(visit.assignee_id)
    for entry in entries:
        if entry.state != "COMPLETED" or entry.deleted_at or not entry.ended_at:
            continue
        if scope and entry.user_profile_id != scope:
            continue
        if entry.ended_at > finals.get(entry.demand_id, now):
            continue
        if role and entry_roles.get(entry.id) != role:
            continue
        minutes[entry.demand_id, entry.user_profile_id] += max(0, entry.duration_minutes or 0)
    histories = defaultdict(list)
    candidates = []
    for card in cards:
        final = finals.get(card.id)
        if final:
            owners = people_by_card[card.id]
        elif (
            active_card(card)
            and card.current_assignee_id
            and (not scope or card.current_assignee_id == scope)
        ):
            owners = {card.current_assignee_id}
        else:
            continue
        for owner in owners:
            signature = signatures[card.id, owner].copy()
            if not final:
                current_role = functions.role(card.workflow_version_id, card.current_stage_id)
                if role and current_role != role:
                    continue
                signature.add(current_role)
            key = (owner, card.category_id, frozenset(signature))
            can_compare = bool(card.category_id and signature and NO_ROLE not in signature)
            actual = minutes[card.id, owner]
            if final and actual and can_compare:
                histories[key].append((final, actual))
            if final is None or start <= final <= end:
                candidates.append((card, owner, key, actual, final, can_compare))

    references = {}
    for key, samples in histories.items():
        samples.sort()
        references[key] = (
            [at for at, _ in samples],
            list(accumulate((m for _, m in samples), initial=0)),
        )
    rows = []
    for card, owner, key, actual, final, can_compare in candidates:
        at = final or now
        dates, totals = references.get(key, ([], [0]))
        first = bisect_left(dates, at - timedelta(days=90))
        last = bisect_left(dates, at)
        n = last - first if can_compare else 0
        mean = (totals[last] - totals[first]) / n if n >= MIN_SAMPLE else None
        if not mean or not actual:
            state = "noBase"
        elif actual >= mean * 1.5:
            state = "above"
        elif final is None:
            state = "inProgress"
        elif actual <= mean * 2 / 3:
            state = "below"
        else:
            state = "typical"
        rows.append(
            {
                "cardId": card.id,
                "personId": owner,
                "state": state,
                "minutes": actual,
                "referenceMinutes": round(mean, 1) if mean else None,
                "sample": n,
                "finished": final is not None,
            }
        )
    return rows

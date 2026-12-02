"""Shared definitions for current deadline pressure and historical workflow functions."""

from collections import defaultdict
from collections.abc import Iterable
from datetime import datetime, timedelta
from typing import Any, NamedTuple
from uuid import UUID

from app.models import (
    Demand,
    DemandStageVisit,
    DemandUpdate,
    TimeEntry,
    WorkflowStage,
    WorkflowVersion,
)

NO_ROLE = "unmapped"
NO_PERSON = "unassigned"
RISK_BANDS = ("overdue", "dueSoon", "later", "undated")


def active_card(card: Demand) -> bool:
    return card.status != "COMPLETED" and not card.archived_at and not card.deleted_at


def deadline_band(card: Demand, now: datetime, warning_days: int) -> str:
    if card.deadline_at is None:
        return "undated"
    if card.deadline_at < now:
        return "overdue"
    return "dueSoon" if card.deadline_at < now + timedelta(days=warning_days) else "later"


def personal_temperature(
    cards: Iterable[Demand], now: datetime, warning_days: int
) -> dict[str, Any]:
    groups = {key: 0 for key in RISK_BANDS}
    rows = []
    for card in sorted(
        cards, key=lambda c: (c.deadline_at is None, c.deadline_at or now, c.public_id)
    ):
        band = deadline_band(card, now, warning_days)
        groups[band] += 1
        rows.append(
            {
                "id": str(card.id),
                "publicId": card.public_id,
                "title": card.title,
                "band": band,
                "deadlineAt": card.deadline_at,
                "priority": card.priority or "NORMAL",
            }
        )
    return {"counts": groups, "total": len(rows), "warningDays": warning_days, "cards": rows}


class VisitStart(NamedTuple):
    stage: datetime
    assignment: datetime


class FlowFunctions:
    def __init__(
        self, versions: dict[UUID, WorkflowVersion], stages: dict[UUID, WorkflowStage]
    ) -> None:
        self.stages = stages
        self.definitions: dict[tuple[UUID | None, str], dict[str, Any]] = {}
        self.sequences: dict[UUID | None, list[dict[str, Any]]] = {}
        for version in versions.values():
            sequence = sorted(
                (
                    s
                    for s in (version.definition or {}).get("stages", [])
                    if isinstance(s, dict) and s.get("id")
                ),
                key=lambda s: s.get("position", 0),
            )
            self.sequences[version.id] = sequence
            for s in sequence:
                self.definitions[(version.id, str(s["id"]))] = s

    def role(self, version_id: UUID | None, stage_id: UUID | None) -> str:
        stage = self.stages.get(stage_id) if stage_id else None
        definition = self.definitions.get((version_id, str(stage_id)), {})
        return str(
            definition.get("ownerRoleId") or (stage.owner_role_id if stage else None) or NO_ROLE
        )

    def visit_role(self, visit: DemandStageVisit) -> str:
        snap = visit.acceptance_snapshot or {}
        if "ownerRoleId" in snap:
            return str(snap["ownerRoleId"] or NO_ROLE)
        return self.role(visit.workflow_version_id, visit.workflow_stage_id)

    def visit_starts(self, by_card: dict[UUID, list[DemandStageVisit]]) -> dict[UUID, VisitStart]:
        starts = {}
        for sequence in by_card.values():
            previous = None
            for visit in sequence:
                start = VisitStart(visit.entered_at, visit.entered_at)
                if (
                    previous is not None
                    and visit.action == "REASSIGN"
                    and not (previous.inferred or visit.inferred)
                    and previous.visit_number + 1 == visit.visit_number
                    and previous.left_at == visit.entered_at
                    and previous.workflow_stage_id == visit.workflow_stage_id
                    and previous.workflow_version_id == visit.workflow_version_id
                    and self.visit_role(previous) == self.visit_role(visit)
                ):
                    prior = starts[previous.id]
                    start = VisitStart(
                        prior.stage,
                        prior.assignment
                        if previous.assignee_id == visit.assignee_id
                        else visit.entered_at,
                    )
                starts[visit.id] = start
                previous = visit
        return starts

    def sla(self, card: Demand) -> float | None:
        stage = self.stages.get(card.current_stage_id) if card.current_stage_id else None
        definition = self.definitions.get(
            (card.workflow_version_id, str(card.current_stage_id)), {}
        )
        hours = definition.get("slaHours") or (stage.sla_hours if stage else None)
        return float(hours) if isinstance(hours, (int, float)) and hours > 0 else None

    def remaining_workflow_hours(self, card: Demand, age: float | None) -> float | None:
        sequence = self.sequences.get(card.workflow_version_id, [])
        index = next(
            (i for i, stage in enumerate(sequence) if stage["id"] == str(card.current_stage_id)),
            None,
        )
        if index is None or age is None:
            return None
        budgets: list[float] = []
        for stage in sequence[index:]:
            hours = stage.get("expectedDurationHours") or stage.get("slaHours")
            if not isinstance(hours, (int, float)) or hours <= 0:
                return None
            budgets.append(float(hours))
        return max(0.0, budgets[0] - age) + sum(budgets[1:])

    def timer_role(self, entry: TimeEntry, sequence: list[DemandStageVisit]) -> str:
        # Resuming a native timer replaces started_at. Prove a continuous, single
        # function across the full possible span before assigning its minutes.
        start = entry.started_at
        if entry.source == "TIMER" and entry.created_at:
            start = min(start, entry.created_at)
        end = entry.ended_at or start
        cursor, roles = start, set()
        for visit in sequence:
            if visit.entered_at > end or (visit.left_at and visit.left_at <= start):
                continue
            if visit.entered_at == end and end > start:
                continue
            if visit.inferred or visit.entered_at > cursor:
                return NO_ROLE
            roles.add(self.visit_role(visit))
            cursor = max(cursor, visit.left_at or end)
        return roles.pop() if len(roles) == 1 and cursor >= end else NO_ROLE


RANK = {"LOW": 1, "NORMAL": 2, "HIGH": 3, "URGENT": 4}


def priority_signals(
    cards: list[Demand],
    by_card: dict[UUID, list[DemandStageVisit]],
    events: list[DemandUpdate],
    actions: dict[UUID, str | None],
    start: datetime,
    end: datetime,
    now: datetime,
    scope: UUID | None,
    functions: FlowFunctions,
    role: str | None,
) -> dict[str, set[UUID]]:
    """Identify arrivals, increases and observed overtaking in one person's queue."""
    edits = defaultdict(list)
    for event in events:
        if event.kind != "DEMAND_UPDATED":
            continue
        payload = event.payload or {}
        before = (payload.get("before") or {}).get("priority")
        after = (payload.get("after") or {}).get("priority")
        if before in RANK and after in RANK:
            edits[event.demand_id].append((event.created_at, before, after))
    for history in edits.values():
        history.sort()
    initial = {}
    inactive_since = {
        card.id: min((date for date in (card.deleted_at, card.archived_at) if date), default=None)
        for card in cards
    }
    history_by_person = defaultdict(list)
    for card in cards:
        sequence = by_card[card.id]
        first = sequence[0] if sequence else None
        original = (first.acceptance_snapshot or {}).get("initialPriority") if first else None
        if (
            not original
            and first
            and not first.inferred
            and first.action == "START"
            and card.source != "trello_import"
        ):
            original = edits[card.id][0][1] if edits[card.id] else card.priority
        initial[card.id] = original
        for previous_visit in sequence:
            if (
                previous_visit.assignee_id
                and not previous_visit.inferred
                and (scope is None or scope == previous_visit.assignee_id)
            ):
                history_by_person[previous_visit.assignee_id].append(previous_visit)

    def rank_at(identifier: UUID, at: datetime) -> int | None:
        value = initial[identifier]
        for moment, before, after in edits[identifier]:
            if moment > at:
                return RANK.get(value or before)
            value = after
        return RANK.get(value or "")

    result: dict[str, set[UUID]] = {key: set() for key in ("newHigh", "raised", "overtook")}
    for card in cards:
        candidates = [
            (at, after, "raised")
            for at, before, after in edits[card.id]
            if RANK[after] > RANK[before]
        ]
        if card.source != "trello_import" and initial[card.id] in ("HIGH", "URGENT"):
            candidates.append((card.created_at, initial[card.id], "newHigh"))
        sequence = by_card[card.id]
        for at, level, kind in candidates:
            if not start <= at <= min(end, now):
                continue
            visit = next(
                (
                    v
                    for v in sequence
                    if not v.inferred
                    and v.entered_at <= at
                    and (v.left_at is None or at < v.left_at)
                ),
                None,
            )
            if scope and (not visit or visit.assignee_id != scope):
                continue
            if role and (functions.visit_role(visit) if visit else NO_ROLE) != role:
                continue
            result[kind].add(card.id)
            if (
                not visit
                or not visit.assignee_id
                or not visit.left_at
                or visit.left_at > min(end, now)
            ):
                continue
            if actions.get(visit.id) not in {"ADVANCE", "COMPLETE"}:
                continue
            # The lower-priority card was already with this person and remained
            # there through the higher-priority handoff. No delay is inferred.
            for older in history_by_person[visit.assignee_id]:
                if older.demand_id == card.id or older.entered_at >= at:
                    continue
                if older.left_at is not None and older.left_at <= visit.left_at:
                    continue
                lower = rank_at(older.demand_id, at)
                inactive_at = inactive_since[older.demand_id]
                if inactive_at and inactive_at <= visit.left_at:
                    continue
                final_lower = rank_at(older.demand_id, visit.left_at)
                final_higher = rank_at(card.id, visit.left_at)
                if (
                    lower is not None
                    and lower < RANK[level]
                    and final_lower is not None
                    and final_higher is not None
                    and final_lower < final_higher
                ):
                    result["overtook"].add(card.id)
                    break
    return result

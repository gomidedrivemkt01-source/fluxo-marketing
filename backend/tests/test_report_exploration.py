import uuid
from datetime import timedelta

from test_analytics import NOW, report
from test_analytics import history as history

from app.models import (
    Demand,
    DemandCategory,
    DemandStageVisit,
    DemandUpdate,
    TimeEntry,
    WorkflowVersion,
)
from app.report_flow import NO_ROLE, FlowFunctions, personal_temperature
from app.report_selection import ReportSelection


def timer(card, who, start, minutes):
    return TimeEntry(
        id=uuid.uuid4(),
        demand_id=card.id,
        user_profile_id=who,
        source="MANUAL",
        state="COMPLETED",
        started_at=start,
        ended_at=start + timedelta(minutes=minutes),
        duration_minutes=minutes,
    )


def test_pool_functions_across_workflows_and_intersect_filters(history):
    h = history
    role = uuid.uuid4()
    version = next(iter(h.versions.values()))
    for stage in version.definition["stages"]:
        stage["ownerRoleId"] = str(role)
    category = DemandCategory(id=uuid.uuid4(), name="Reels")
    h.card.category_id = category.id
    other = Demand(
        id=uuid.uuid4(),
        title="Outro",
        public_id="T-2",
        status="IN_PROGRESS",
        current_assignee_id=h.b,
        created_at=NOW - timedelta(days=3),
    )
    other_stage = uuid.uuid4()
    other_version = WorkflowVersion(
        id=uuid.uuid4(),
        workflow_id=uuid.uuid4(),
        definition={"stages": [{"id": str(other_stage), "ownerRoleId": str(role)}]},
    )
    other_visit = DemandStageVisit(
        id=uuid.uuid4(),
        demand_id=other.id,
        workflow_stage_id=other_stage,
        workflow_version_id=other_version.id,
        assignee_id=h.b,
        entered_at=NOW - timedelta(hours=3),
        left_at=NOW - timedelta(hours=1),
        visit_number=1,
        inferred=False,
        action="START",
        acceptance_snapshot={"exitAction": "ADVANCE"},
    )
    opts = dict(
        demands=[h.card, other],
        visits=[*h.visits, other_visit],
        categories={category.id: category},
        role_names={str(role): "Design"},
        versions={**h.versions, other_version.id: other_version},
        entries=[
            timer(h.card, h.a, h.visits[0].entered_at, 45),
            timer(other, h.b, other_visit.entered_at, 20),
        ],
    )
    result = report(h, **opts)
    assert [
        (r["name"], r["completedVisits"], r["workflowCount"], r["medianHours"], r["trackedMinutes"])
        for r in result["stages"]
    ] == [("Design", 4, 2, 12, 65)]
    assert result["stages"][0]["totalHours"] == 38
    assert sum(v[0] for p in result["trendPeople"] for v in p["days"].values()) == 1
    assert sum(v[1] for p in result["trendPeople"] for v in p["days"].values()) == 2
    filtered = report(
        h, **opts, selection=ReportSelection(category=str(category.id), function=str(role))
    )
    assert filtered["summary"]["trackedMinutes"] == 45
    assert filtered["stages"][0]["completedVisits"] == 3
    assert filtered["queue"]["heat"] == []
    assert [r["id"] for r in filtered["matchedCards"]] == [str(h.card.id)]
    mine = report(h, **opts, scope_profile_id=h.a)
    assert {p["id"] for p in mine["trendPeople"]} == {str(h.a)}
    assert {p["personId"] for p in mine["paceDetails"]} <= {str(h.a)}
    assert mine["summary"]["trackedMinutes"] == 45
    assert all(r["personId"] == str(h.a) for r in mine["queue"]["heat"])


def test_reassignment_keeps_team_stage_clock_and_only_personal_time_for_last_owner(history):
    h = history
    first = h.visits[0]
    role = str(uuid.uuid4())
    h.versions[first.workflow_version_id].definition["stages"][0]["ownerRoleId"] = role
    exit_time = first.left_at
    first.left_at -= timedelta(hours=3)
    exit_snapshot = first.acceptance_snapshot.copy()
    first.acceptance_snapshot["exitAction"] = "REASSIGN"
    for visit in h.visits[1:]:
        visit.visit_number += 1
    last = DemandStageVisit(
        id=uuid.uuid4(),
        demand_id=h.card.id,
        workflow_stage_id=first.workflow_stage_id,
        workflow_version_id=first.workflow_version_id,
        visit_number=2,
        action="REASSIGN",
        inferred=False,
        assignee_id=h.b,
        entered_at=first.left_at,
        left_at=exit_time,
        acceptance_snapshot={**exit_snapshot, "slaHours": 5},
    )
    kwargs = dict(visits=[*h.visits, last], selection=ReportSelection(function=role))
    team = report(h, **kwargs)["stages"][0]
    mine = report(h, **kwargs, scope_profile_id=h.b)["stages"][0]
    assert (team["completedVisits"], team["medianHours"], team["totalHours"]) == (1, 12, 12)
    assert (mine["completedVisits"], mine["totalHours"], mine["slaRate"]) == (1, 3, 0)
    assert report(h, **kwargs, scope_profile_id=h.a)["stages"] == []


def test_crossing_two_functions_does_not_claim_timer_for_last_stage(history):
    h = history
    for v in h.visits:
        v.acceptance_snapshot["ownerRoleId"] = str(uuid.uuid4())
    h.visits[1].entered_at = h.visits[0].left_at
    e = timer(h.card, h.a, h.visits[0].left_at - timedelta(minutes=10), 30)
    assert FlowFunctions(h.versions, {}).timer_role(e, h.visits) == NO_ROLE
    r = report(h, entries=[e], selection=ReportSelection(function=NO_ROLE))
    assert r["summary"]["trackedMinutes"] == 30 and r["stages"][0]["completedVisits"] == 0


def test_priority_overtaking_needs_same_queue_and_real_handoff(history):
    h = history
    h.card.status = "IN_PROGRESS"
    h.card.source = "manual"
    high = h.visits[0]
    h.card.created_at = high.entered_at
    high.acceptance_snapshot["initialPriority"] = "URGENT"
    other = Demand(
        id=uuid.uuid4(),
        title="Fila anterior",
        public_id="L-1",
        current_assignee_id=h.a,
        status="BLOCKED",
        created_at=high.entered_at - timedelta(hours=2),
        deadline_at=NOW - timedelta(hours=2),
        current_stage_id=h.stages[0],
    )
    low = DemandStageVisit(
        id=uuid.uuid4(),
        demand_id=other.id,
        workflow_stage_id=h.stages[0],
        workflow_version_id=high.workflow_version_id,
        visit_number=1,
        action="START",
        inferred=False,
        entered_at=other.created_at,
        assignee_id=h.a,
        acceptance_snapshot={"initialPriority": "NORMAL"},
    )
    kwargs = dict(demands=[other, h.card], visits=[*h.visits, low], events=[])
    r = report(h, **kwargs)
    assert r["priorities"] == {"newHigh": 1, "raised": 0, "overtook": 1}
    h.card.source = "trello_import"
    assert report(h, **kwargs)["priorities"] == {"newHigh": 0, "raised": 0, "overtook": 0}
    h.card.source = "manual"
    assert r["queue"]["stalled"] == 1
    assert [
        q["id"]
        for q in report(h, **kwargs, selection=ReportSelection(priority="overtook"))["matchedCards"]
    ] == [str(h.card.id)]
    low.left_at = high.left_at - timedelta(minutes=1)
    assert report(h, **kwargs)["priorities"]["overtook"] == 0
    low.left_at = None
    low.assignee_id = h.b
    assert report(h, **kwargs)["priorities"]["overtook"] == 0


def test_current_pressure_with_stage_budget_and_no_guesses(history):
    h = history
    card = h.card
    card.status = "IN_PROGRESS"
    card.deadline_at = NOW + timedelta(hours=8)
    card.current_stage_id = h.stages[1]
    card.workflow_version_id = h.visits[0].workflow_version_id
    for s in h.versions[card.workflow_version_id].definition["stages"]:
        s.update(expectedDurationHours=6, slaHours=1)
    visit = h.visits[1]
    visit.entered_at = NOW - timedelta(hours=2)
    visit.left_at = None
    r = report(h, visits=[visit], events=[])
    assert r["queue"]["noSlack"] == 1 and r["queue"]["stalled"] == 1
    assert r["attention"][0]["slackHours"] == -2 and r["attention"][0]["dueHours"] == 8
    visit.inferred = True
    assert report(h, visits=[visit], events=[])["queue"]["measuredSlack"] == 0
    assert personal_temperature([card], NOW, 2)["counts"]["dueSoon"] == 1
    card.deadline_at = NOW + timedelta(days=2)
    assert personal_temperature([card], NOW, 2)["counts"]["later"] == 1


def test_priority_elevations_count_distinct_cards_and_keep_private_scope(history):
    h = history
    v = h.visits[0]
    events = [
        DemandUpdate(
            id=uuid.uuid4(),
            demand_id=h.card.id,
            kind="DEMAND_UPDATED",
            created_at=v.entered_at + timedelta(minutes=i),
            payload={"before": {"priority": a}, "after": {"priority": b}},
        )
        for i, (a, b) in enumerate([("LOW", "NORMAL"), ("NORMAL", "HIGH")])
    ]
    assert report(h, events=events, scope_profile_id=h.a)["priorities"]["raised"] == 1
    assert report(h, events=events, scope_profile_id=h.b)["priorities"]["raised"] == 0


def test_closing_line_drilldown_preserves_contributing_function(history):
    h = history
    design, approval = str(uuid.uuid4()), str(uuid.uuid4())
    for visit in h.visits:
        visit.acceptance_snapshot["ownerRoleId"] = design if visit.assignee_id == h.a else approval
    main = report(h, selection=ReportSelection(function=design))
    closing_day = h.events[0].created_at.date()
    closing = next(p for p in main["trendPeople"] if p["id"] == str(h.b))
    drilled = report(
        h,
        selection=ReportSelection(
            day=closing_day, function=design, closer=str(h.b), cohort="completed"
        ),
    )
    assert drilled["summary"]["completedCards"] == closing["days"][closing_day.isoformat()][0] == 1
    assert drilled["matchedCount"] == 1


def test_historical_mean_is_personal_prior_and_excludes_unfinished_from_fast_results(history):
    from app.report_pace import timer_pace

    h = history
    who, category, role = h.a, uuid.uuid4(), str(uuid.uuid4())
    version = next(iter(h.versions.values()))
    for stage in version.definition["stages"]:
        stage["ownerRoleId"] = role
    samples, entries, visits, finals, actions = [], [], {}, {}, {}

    def sample(days_ago, minutes, finished, owner=who):
        at = NOW - timedelta(days=days_ago)
        c = Demand(
            id=uuid.uuid4(),
            current_stage_id=h.stages[0],
            workflow_version_id=version.id,
            current_assignee_id=owner,
            category_id=category,
            status="COMPLETED" if finished else "IN_PROGRESS",
        )
        v = DemandStageVisit(
            id=uuid.uuid4(),
            demand_id=c.id,
            workflow_stage_id=h.stages[0],
            workflow_version_id=version.id,
            assignee_id=owner,
            acceptance_snapshot={},
        )
        samples.append(c)
        visits[c.id] = [v]
        entries.append(timer(c, owner, at - timedelta(minutes=minutes), minutes))
        if finished:
            finals[c.id] = at
            actions[v.id] = "COMPLETE"
        return c.id

    for age in range(2, 10):
        sample(age, 40, True)
    sample(95, 400, True)
    sample(3, 400, True, h.b)
    fast = sample(1, 20, True)
    active = sample(0, 20, False)
    long = sample(0, 80, False)
    rows = timer_pace(
        samples,
        entries,
        {},
        visits,
        actions,
        finals,
        FlowFunctions(h.versions, {}),
        NOW - timedelta(days=1),
        NOW,
        NOW,
        who,
        None,
    )
    data = {r["cardId"]: r for r in rows}
    assert (data[fast]["state"], data[fast]["referenceMinutes"], data[fast]["sample"]) == (
        "below",
        40,
        8,
    )
    assert data[active]["state"] == "inProgress" and data[long]["state"] == "above"
    assert data[long]["referenceMinutes"] == round((8 * 40 + 20) / 9, 1)
    finals.pop(samples[0].id)
    rows = timer_pace(
        samples,
        entries,
        {},
        visits,
        actions,
        finals,
        FlowFunctions(h.versions, {}),
        NOW - timedelta(days=1),
        NOW,
        NOW,
        who,
        None,
    )
    assert next(r for r in rows if r["cardId"] == fast)["state"] == "noBase"

import uuid
from datetime import timedelta
from unittest.mock import MagicMock

import pytest
from sqlalchemy.orm import Session

from app.api.errors import ApiError
from app.api.time_tracking import (
    ManualTimeEntryCreate,
    TimeEntryDelete,
    TimeEntryEdit,
    TimeEstimateUpdate,
    TimerStart,
    TimerStop,
    can_change_time_entry,
    create_manual_time_entry,
    delete_time_entry,
    get_active_timer,
    pause_timer,
    resume_timer,
    start_timer,
    stop_timer,
    update_time_entry,
    update_time_estimate,
)
from app.auth.service import Principal
from app.models import (
    AppSession,
    AuditEvent,
    Demand,
    DemandUpdate,
    Membership,
    MembershipStatus,
    Organization,
    PermissionRole,
    TimeEntry,
    UserProfile,
    utc_now,
)


def _principal(*, code: str = "collaborator", profile_id: uuid.UUID | None = None) -> Principal:
    organization_id = uuid.uuid4()
    profile = UserProfile(
        id=profile_id or uuid.uuid4(),
        auth_user_id=uuid.uuid4(),
        email=f"{code}@example.com",
        full_name=code.title(),
    )
    membership = Membership(
        id=uuid.uuid4(),
        organization_id=organization_id,
        user_profile_id=profile.id,
        status=MembershipStatus.ACTIVE,
    )
    permissions = (
        ["demands:read", "demands:write"]
        if code == "coordinator"
        else ["demands:read", "demands:work"]
    )
    role = PermissionRole(
        id=uuid.uuid4(),
        organization_id=organization_id,
        code=code,
        name=code.title(),
        permissions=permissions,
    )
    return Principal(MagicMock(spec=AppSession), profile, membership, role)


def _demand(principal: Principal) -> Demand:
    return Demand(
        id=uuid.uuid4(),
        organization_id=principal.membership.organization_id,
        public_id="DMD-2026-000301",
        title="Campanha institucional",
        status="WAITING_EXECUTION",
        priority="NORMAL",
        source="interface",
        revision=3,
        created_by=principal.profile.id,
        created_at=utc_now(),
        updated_at=utc_now(),
    )


def _entry(principal: Principal, demand: Demand, *, state: str = "COMPLETED") -> TimeEntry:
    started_at = utc_now() - timedelta(minutes=30)
    return TimeEntry(
        id=uuid.uuid4(),
        organization_id=demand.organization_id,
        demand_id=demand.id,
        user_profile_id=principal.profile.id,
        source="TIMER" if state == "RUNNING" else "MANUAL",
        state=state,
        started_at=started_at,
        ended_at=None if state == "RUNNING" else started_at + timedelta(minutes=30),
        duration_minutes=None if state == "RUNNING" else 30,
        note="Produção",
        revision=1,
        created_at=started_at,
        updated_at=started_at,
    )


def _assign_entry_database_values(db: MagicMock) -> TimeEntry:
    entry = next(
        value
        for value in (call.args[0] for call in db.add.call_args_list)
        if isinstance(value, TimeEntry)
    )
    entry.id = uuid.uuid4()
    entry.revision = 1
    entry.created_at = utc_now()
    entry.updated_at = entry.created_at
    return entry


def test_manual_entry_persists_duration_timeline_and_audit() -> None:
    principal = _principal()
    demand = _demand(principal)
    db = MagicMock(spec=Session)
    db.scalar.return_value = demand
    db.flush.side_effect = lambda: _assign_entry_database_values(db)
    started_at = utc_now() - timedelta(hours=2)

    result = create_manual_time_entry(
        demand.id,
        ManualTimeEntryCreate(startedAt=started_at, durationMinutes=75, note="  Roteiro  "),
        principal,
        db,
    )

    assert result.duration_minutes == 75
    assert result.note == "Roteiro"
    assert result.ended_at == started_at + timedelta(minutes=75)
    added = [call.args[0] for call in db.add.call_args_list]
    assert any(
        isinstance(value, DemandUpdate)
        and value.kind == "TIME_ENTRY_CREATED"
        and "1h 15min" in value.summary
        for value in added
    )
    assert any(
        isinstance(value, AuditEvent) and value.event_type == "TIME_ENTRY_CREATED"
        for value in added
    )
    db.commit.assert_called_once()


def test_only_author_or_coordinator_can_change_entry() -> None:
    author = _principal()
    demand = _demand(author)
    entry = _entry(author, demand)
    colleague = _principal()
    coordinator = _principal(code="coordinator")

    assert can_change_time_entry(author, entry)
    assert not can_change_time_entry(colleague, entry)
    assert can_change_time_entry(coordinator, entry)


def test_start_timer_rejects_a_third_active_timer_for_user() -> None:
    principal = _principal()
    demand = _demand(principal)
    first = _entry(principal, _demand(principal), state="RUNNING")
    second = _entry(principal, _demand(principal), state="RUNNING")
    db = MagicMock(spec=Session)
    db.scalar.side_effect = [Organization(timer_limit=2), demand]
    db.scalars.return_value = [first, second]

    with pytest.raises(ApiError) as caught:
        start_timer(demand.id, TimerStart(note="Execução"), principal, db)

    assert caught.value.status_code == 409
    assert caught.value.code == "timer_limit_reached"
    db.add.assert_not_called()


def test_global_active_timer_identifies_its_demand() -> None:
    principal = _principal()
    demand = _demand(principal)
    active = _entry(principal, demand, state="RUNNING")
    db = MagicMock(spec=Session)
    db.scalar.side_effect = [active, demand]

    result = get_active_timer(principal, db)

    assert result is not None
    assert result.demand_id == demand.id
    assert result.demand_public_id == demand.public_id
    assert result.timer.id == active.id


def test_start_and_stop_timer_use_minimum_one_minute_and_register_events() -> None:
    principal = _principal()
    demand = _demand(principal)
    create_db = MagicMock(spec=Session)
    create_db.scalar.side_effect = [Organization(timer_limit=None), demand]
    create_db.scalars.return_value = []
    create_db.flush.side_effect = lambda: _assign_entry_database_values(create_db)

    started = start_timer(demand.id, TimerStart(note="Execução"), principal, create_db)
    entry = next(
        value
        for value in (call.args[0] for call in create_db.add.call_args_list)
        if isinstance(value, TimeEntry)
    )
    assert started.state == "RUNNING"
    assert entry.duration_minutes is None
    assert any(
        isinstance(call.args[0], DemandUpdate) and call.args[0].kind == "TIMER_STARTED"
        for call in create_db.add.call_args_list
    )

    entry.started_at = utc_now()
    stop_db = MagicMock(spec=Session)
    stop_db.scalar.side_effect = [demand, entry]
    stopped = stop_timer(
        demand.id,
        TimerStop(expectedRevision=entry.revision),
        principal,
        stop_db,
    )

    assert stopped.state == "COMPLETED"
    assert stopped.duration_minutes == 1
    assert entry.ended_at is not None
    assert any(
        isinstance(call.args[0], AuditEvent) and call.args[0].event_type == "TIME_TIMER_STOPPED"
        for call in stop_db.add.call_args_list
    )
    stop_db.commit.assert_called_once()


def test_timer_can_pause_resume_and_complete_without_losing_accumulated_time() -> None:
    principal = _principal()
    demand = _demand(principal)
    entry = _entry(principal, demand, state="RUNNING")
    entry.started_at = utc_now() - timedelta(minutes=4)
    pause_db = MagicMock(spec=Session)
    pause_db.scalar.side_effect = [demand, entry]

    paused = pause_timer(
        demand.id,
        TimerStop(expectedRevision=entry.revision),
        principal,
        pause_db,
    )

    assert paused.state == "PAUSED"
    assert paused.duration_minutes is not None and paused.duration_minutes >= 4
    accumulated = paused.duration_minutes

    resume_db = MagicMock(spec=Session)
    resume_db.scalar.side_effect = [demand, entry]
    resumed = resume_timer(
        demand.id,
        TimerStop(expectedRevision=entry.revision),
        principal,
        resume_db,
    )

    assert resumed.state == "RUNNING"
    assert resumed.duration_minutes == accumulated
    assert resumed.ended_at is None

    entry.started_at = utc_now()
    stop_db = MagicMock(spec=Session)
    stop_db.scalar.side_effect = [demand, entry]
    completed = stop_timer(
        demand.id,
        TimerStop(expectedRevision=entry.revision),
        principal,
        stop_db,
    )

    assert completed.state == "COMPLETED"
    assert completed.duration_minutes == accumulated + 1


def test_estimate_requires_current_demand_revision_and_updates_timeline() -> None:
    principal = _principal(code="coordinator")
    demand = _demand(principal)
    db = MagicMock(spec=Session)
    db.scalar.return_value = demand

    result = update_time_estimate(
        demand.id,
        TimeEstimateUpdate(expectedEffortMinutes=180, expectedRevision=3),
        principal,
        db,
    )

    assert result.expected_effort_minutes == 180
    assert result.demand_revision == 4
    assert any(
        isinstance(call.args[0], DemandUpdate) and call.args[0].kind == "TIME_ESTIMATE_UPDATED"
        for call in db.add.call_args_list
    )

    stale_db = MagicMock(spec=Session)
    stale_db.scalar.return_value = demand
    with pytest.raises(ApiError) as caught:
        update_time_estimate(
            demand.id,
            TimeEstimateUpdate(expectedEffortMinutes=240, expectedRevision=3),
            principal,
            stale_db,
        )
    assert caught.value.code == "revision_conflict"


def _paused_timer_entry(principal: Principal, demand: Demand) -> TimeEntry:
    """Timer de 190 min: trabalhou 180, continuou dez minutos antes de concluir."""
    entry = _entry(principal, demand)
    stopped_at = utc_now() - timedelta(hours=1)
    entry.source = "TIMER"
    entry.started_at = stopped_at - timedelta(minutes=10)
    entry.ended_at = stopped_at
    entry.duration_minutes = 190
    return entry


def _edit(
    entry: TimeEntry, principal: Principal, demand: Demand, **changes: object
) -> tuple[MagicMock, object]:
    db = MagicMock(spec=Session)
    db.scalar.side_effect = [demand, entry]
    db.get.return_value = principal.profile
    body: dict[str, object] = {
        "startedAt": entry.started_at,
        "durationMinutes": entry.duration_minutes,
        "note": entry.note,
        "expectedRevision": entry.revision,
    }
    body.update(changes)
    result = update_time_entry(demand.id, entry.id, TimeEntryEdit(**body), principal, db)
    return db, result


def _updates(db: MagicMock) -> list[DemandUpdate]:
    added = [call.args[0] for call in db.add.call_args_list]
    return [value for value in added if isinstance(value, DemandUpdate)]


def test_note_only_edit_keeps_the_recorded_times() -> None:
    principal = _principal()
    demand = _demand(principal)
    entry = _paused_timer_entry(principal, demand)
    started_at, ended_at = entry.started_at, entry.ended_at

    db, _ = _edit(entry, principal, demand, note="Revisão do roteiro")

    assert (entry.started_at, entry.ended_at, entry.duration_minutes) == (started_at, ended_at, 190)
    assert entry.note == "Revisão do roteiro"
    assert entry.revision == 2
    assert _updates(db)[0].payload["intervalChanged"] is False


def test_longer_than_a_day_entry_still_accepts_a_new_note() -> None:
    principal = _principal()
    demand = _demand(principal)
    entry = _paused_timer_entry(principal, demand)
    entry.duration_minutes = 2000

    _edit(entry, principal, demand, note="Esquecido ligado")

    assert entry.duration_minutes == 2000
    with pytest.raises(ApiError) as caught:
        _edit(entry, principal, demand, durationMinutes=1500)
    assert caught.value.code == "time_entry_too_long"


def test_new_timer_duration_never_moves_the_end_past_the_stop() -> None:
    principal = _principal()
    demand = _demand(principal)
    entry = _paused_timer_entry(principal, demand)
    stopped_at = entry.ended_at

    db, _ = _edit(entry, principal, demand, durationMinutes=150)

    assert entry.ended_at == stopped_at
    assert entry.started_at == stopped_at - timedelta(minutes=150)
    assert _updates(db)[0].payload["intervalChanged"] is True


def test_shorter_timer_that_fits_keeps_its_start() -> None:
    principal = _principal()
    demand = _demand(principal)
    entry = _paused_timer_entry(principal, demand)
    started_at = entry.started_at

    _edit(entry, principal, demand, durationMinutes=5)

    assert entry.started_at == started_at
    assert entry.ended_at == started_at + timedelta(minutes=5)


def test_chosen_start_defines_the_interval_and_cannot_end_in_the_future() -> None:
    principal = _principal()
    demand = _demand(principal)
    entry = _paused_timer_entry(principal, demand)
    chosen = utc_now() - timedelta(days=2)

    _edit(entry, principal, demand, startedAt=chosen)

    assert entry.started_at == chosen
    assert entry.ended_at == chosen + timedelta(minutes=190)
    with pytest.raises(ApiError) as caught:
        _edit(entry, principal, demand, startedAt=utc_now() - timedelta(minutes=10))
    assert caught.value.code == "time_entry_in_future"


def test_edit_is_refused_for_others_running_timers_and_stale_revision() -> None:
    principal = _principal()
    demand = _demand(principal)
    entry = _paused_timer_entry(principal, demand)

    with pytest.raises(ApiError) as denied:
        _edit(entry, _principal(), demand, note="x")
    assert denied.value.status_code == 403
    with pytest.raises(ApiError) as stale:
        _edit(entry, principal, demand, expectedRevision=9)
    assert stale.value.code == "revision_conflict"
    entry.state = "RUNNING"
    with pytest.raises(ApiError) as running:
        _edit(entry, principal, demand, note="x")
    assert running.value.code == "timer_still_running"


def test_author_removes_an_entry_and_it_is_recorded() -> None:
    principal = _principal()
    demand = _demand(principal)
    entry = _entry(principal, demand)
    db = MagicMock(spec=Session)
    db.scalar.side_effect = [demand, entry]

    delete_time_entry(demand.id, entry.id, TimeEntryDelete(expectedRevision=1), principal, db)

    assert entry.deleted_at is not None
    assert entry.revision == 2
    assert _updates(db)[0].kind == "TIME_ENTRY_REMOVED"
    db.commit.assert_called_once()

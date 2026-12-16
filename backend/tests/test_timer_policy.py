import os

import pytest
from pydantic import ValidationError
from sqlalchemy import select
from test_management_postgres import setup as setup

from app.api.errors import ApiError
from app.api.time_tracking import (
    TimerStart,
    TimerStop,
    get_active_timers,
    pause_timer,
    resume_timer,
    start_timer,
    stop_timer,
)
from app.api.timer_policy import TimerPolicyUpdate, get_timer_policy, save_timer_policy
from app.models import AuditEvent

requires_postgres = pytest.mark.skipif(
    not os.environ.get("FM_MANAGEMENT_TEST_DSN"), reason="Banco de testes não configurado"
)


@pytest.mark.parametrize("limit", [0, -1, 1.2, True, "2", 2_147_483_648])
def test_policy_rejects_invalid_limits(limit):
    with pytest.raises(ValidationError):
        TimerPolicyUpdate(maxOpenTimers=limit, expectedRevision=0)


@requires_postgres
def test_unlimited_default_and_independent_timers(setup):
    s = setup
    s.cards[2].status = "IN_PROGRESS"
    s.db.flush()
    assert get_timer_policy(s.principal, s.db).max_open_timers is None
    timers = [start_timer(c.id, TimerStart(), s.principal, s.db) for c in s.cards]
    assert len(get_active_timers(s.principal, s.db)) == 3
    assert start_timer(s.cards[0].id, TimerStart(), s.principal, s.db).id == timers[0].id
    pause_timer(s.cards[0].id, TimerStop(expectedRevision=timers[0].revision), s.principal, s.db)
    updated = start_timer(s.cards[0].id, TimerStart(), s.principal, s.db)
    assert updated.id == timers[0].id
    stop_timer(s.cards[0].id, TimerStop(expectedRevision=updated.revision), s.principal, s.db)
    assert len(get_active_timers(s.principal, s.db)) == 2


@requires_postgres
def test_lower_limit_preserves_existing_timers_and_is_audited(setup):
    s = setup
    s.cards[2].status = "IN_PROGRESS"
    s.db.flush()
    first = start_timer(s.cards[0].id, TimerStart(), s.principal, s.db)
    second = start_timer(s.cards[1].id, TimerStart(), s.principal, s.db)
    paused = pause_timer(s.cards[0].id, TimerStop(expectedRevision=first.revision), s.principal, s.db)
    policy = save_timer_policy(TimerPolicyUpdate(maxOpenTimers=1, expectedRevision=0), s.principal, s.db)
    assert policy.max_open_timers == 1
    resumed = resume_timer(s.cards[0].id, TimerStop(expectedRevision=paused.revision), s.principal, s.db)
    assert resumed.state == "RUNNING"
    with pytest.raises(ApiError, match="limite") as caught:
        start_timer(s.cards[2].id, TimerStart(), s.principal, s.db)
    assert caught.value.code == "timer_limit_reached"
    stop_timer(s.cards[0].id, TimerStop(expectedRevision=resumed.revision), s.principal, s.db)
    with pytest.raises(ApiError):
        start_timer(s.cards[2].id, TimerStart(), s.principal, s.db)
    stop_timer(s.cards[1].id, TimerStop(expectedRevision=second.revision), s.principal, s.db)
    assert start_timer(s.cards[2].id, TimerStart(), s.principal, s.db).state == "RUNNING"
    saved = save_timer_policy(TimerPolicyUpdate(maxOpenTimers=None, expectedRevision=policy.revision), s.principal, s.db)
    assert saved.max_open_timers is None
    with pytest.raises(ApiError) as conflict:
        save_timer_policy(TimerPolicyUpdate(maxOpenTimers=2, expectedRevision=0), s.principal, s.db)
    assert conflict.value.code == "revision_conflict"
    events = list(s.db.scalars(select(AuditEvent).where(
        AuditEvent.organization_id == s.org.id, AuditEvent.event_type == "TIMER_POLICY_UPDATED"
    )))
    assert len(events) == 2
    assert {event.metadata_json["after"]["maxOpenTimers"] for event in events} == {1, None}


@requires_postgres
@pytest.mark.parametrize("role", ["collaborator", "coordinator"])
def test_only_admin_can_set_limit(setup, role):
    s = setup
    s.principal.role.code = role
    with pytest.raises(ApiError) as denied:
        save_timer_policy(TimerPolicyUpdate(maxOpenTimers=None, expectedRevision=0), s.principal, s.db)
    assert denied.value.status_code == 403

from datetime import datetime, timedelta

from sqlalchemy import select
from starlette.testclient import TestClient
from test_management_postgres import setup as setup  # noqa: F401

from app import mailer, planning_email
from app.auth.dependencies import get_principal
from app.auth.service import Principal
from app.database import get_db
from app.main import app
from app.models import EmailDelivery, EmailSettings

CSRF = {"X-CSRF-Token": "mail-test"}
BASE = "/api/v1/email-settings"


def monday(hour, minute=0):
    return datetime(2030, 1, 7, hour, minute, tzinfo=planning_email.office_zone())


def enable(s, **changes):
    values = dict(organization_id=s.org.id, planning_enabled=True, revision=1)
    s.db.add(EmailSettings(**{**values, **changes}))
    s.db.commit()


def test_sends_each_person_once_a_day_only_with_open_cards(setup, monkeypatch):
    s = setup
    sent = []
    monkeypatch.setattr(mailer, "send_mail", lambda to, subject, text: sent.append((to, text)))
    enable(s)
    assert planning_email.send_due(s.db, s.org.id, monday(7, 29)) == 0
    assert planning_email.send_due(s.db, s.org.id, monday(11)) == 0
    count = planning_email.send_due(s.db, s.org.id, monday(7, 30))
    assert count == len(sent) and count >= 1
    assert "/demands?card=" in sent[0][1] and "ATRASADAS" in sent[0][1]
    assert planning_email.send_due(s.db, s.org.id, monday(7, 31)) == 0
    # Person 0 has no open card, so nothing was addressed to them.
    assert s.people[0][0].email not in {to for to, _ in sent}


def test_respects_days_holidays_and_exclusions(setup, monkeypatch):
    s = setup
    monkeypatch.setattr(mailer, "send_mail", lambda *args: None)
    enable(s, holidays=["2030-01-07"], excluded_profile_ids=[str(p.id) for p, _ in s.people])
    assert planning_email.send_due(s.db, s.org.id, monday(8)) == 0
    saturday = monday(8) + timedelta(days=5)
    assert planning_email.send_due(s.db, s.org.id, saturday) == 0
    assert planning_email.send_due(s.db, s.org.id, monday(8) + timedelta(days=1)) == 0


def test_retries_a_failure_three_times(setup, monkeypatch):
    s = setup
    calls = []

    def fail(to, subject, text):
        calls.append(to)
        raise mailer.MailError("fora do ar")

    monkeypatch.setattr(mailer, "send_mail", fail)
    enable(s)
    for minute in range(31, 37):
        planning_email.send_due(s.db, s.org.id, monday(7, minute))
    rows = list(s.db.scalars(select(EmailDelivery).where(EmailDelivery.organization_id == s.org.id)))
    assert rows and all(row.status == "failed" and row.attempts == 3 for row in rows)
    assert len(calls) == 3 * len(rows)


def test_settings_api_access_revision_and_test_message(setup, monkeypatch):
    s = setup
    sent = []
    monkeypatch.setattr(mailer, "send_mail", lambda to, subject, text: sent.append(to))
    app.dependency_overrides[get_db] = lambda: s.db
    app.dependency_overrides[get_principal] = lambda: s.principal
    try:
        client = TestClient(app)
        client.cookies.set("fm_csrf", "mail-test")
        current = client.get(BASE).json()
        assert current["planningEnabled"] is False and current["revision"] == 0
        body = {key: current[key] for key in ("planningTime", "planningDays", "holidays", "excludedProfileIds")}
        body.update(planningEnabled=True, revision=0)
        assert client.put(BASE, json=body).status_code == 403
        assert client.put(BASE, json=body, headers=CSRF).json()["revision"] == 1
        assert client.put(BASE, json=body, headers=CSRF).status_code == 409
        bad = {**body, "planningTime": "25:00", "revision": 1}
        assert client.put(BASE, json=bad, headers=CSRF).status_code == 422
        assert "Bom dia" in client.get(f"{BASE}/preview").json()["text"]
        own = s.principal.profile.email
        assert client.post(f"{BASE}/test", headers=CSRF).json() == {"sentTo": own}
        assert client.post(f"{BASE}/test", headers=CSRF).status_code == 429
        assert sent == [own]
        collaborator = s.principal.role.__class__(code="collaborator", permissions=["*"])
        app.dependency_overrides[get_principal] = lambda: Principal(
            s.principal.session, s.principal.profile, s.principal.membership, collaborator
        )
        assert client.get(BASE).status_code == 403
    finally:
        app.dependency_overrides.clear()

"""Department access and the publication approval cycle, on a disposable PostgreSQL."""

import os
import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from app import mailer
from app.api.demands import ensure_workflow_version
from app.auth.dependencies import get_principal, require_csrf
from app.auth.service import Principal
from app.core.config import get_settings
from app.database import get_db
from app.main import app
from app.models import (
    AuthAccount,
    Company,
    Demand,
    DemandFile,
    Membership,
    MembershipStatus,
    Organization,
    PermissionRole,
    UserProfile,
    Workflow,
    WorkflowStage,
)

DSN = os.environ.get("FM_MANAGEMENT_TEST_DSN", "")
pytestmark = pytest.mark.skipif(
    not DSN, reason="Set FM_MANAGEMENT_TEST_DSN for isolated PostgreSQL integration tests"
)

ROLES = {
    "admin": ["*"],
    "collaborator": ["demands:read", "demands:work"],
    "viewer": ["demands:read"],
}


@pytest.fixture
def world():
    url = make_url(DSN)
    assert url.host in {"127.0.0.1", "localhost"} and url.database == "fm_test_management"
    connection = create_engine(DSN).connect()
    transaction = connection.begin()
    db = Session(connection, join_transaction_mode="create_savepoint", expire_on_commit=False)
    org = Organization(name="Equipe sintética", slug=f"test-{uuid.uuid4()}")
    db.add(org)
    db.flush()
    roles = {
        code: PermissionRole(organization_id=org.id, code=code, name=code, permissions=grants)
        for code, grants in ROLES.items()
    }
    db.add_all(roles.values())
    db.flush()
    people = {}
    for name, code in [
        ("admin", "admin"),
        ("editor", "collaborator"),
        ("approver", "collaborator"),
        ("outsider", "collaborator"),
        ("viewer", "viewer"),
    ]:
        account = AuthAccount(
            id=uuid.uuid4(), email=f"{name}-{org.id}@example.com", password_hash="test-only"
        )
        profile = UserProfile(auth_user_id=account.id, email=account.email, full_name=name)
        db.add_all([account, profile])
        db.flush()
        membership = Membership(
            organization_id=org.id,
            user_profile_id=profile.id,
            permission_role_id=roles[code].id,
            status=MembershipStatus.ACTIVE,
        )
        db.add(membership)
        db.flush()
        people[name] = Principal(
            session=None, profile=profile, membership=membership, role=roles[code]
        )

    current = {"who": "admin"}
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[require_csrf] = lambda: None
    app.dependency_overrides[get_principal] = lambda: people[current["who"]]
    client = TestClient(app)

    def call(who, method, path, expect=200, **kwargs):
        current["who"] = who
        response = client.request(method, f"/api/v1/departments{path}", **kwargs)
        assert response.status_code == expect, response.text
        return response.json() if response.content else None

    def member(name, role):
        return {"profileId": str(people[name].profile.id), "role": role}

    call(
        "admin",
        "POST",
        "",
        201,
        json={
            "name": "Marketing",
            "tabs": ["posts"],
            "members": [
                member("editor", "member"),
                member("approver", "approver"),
                member("viewer", "member"),
            ],
        },
    )
    call.db, call.org, call.profile = db, org.id, people["editor"].profile.id
    yield call
    app.dependency_overrides.clear()
    db.close()
    transaction.rollback()
    connection.close()


def draft(**changes):
    return {"title": "Carrossel", "channels": ["instagram"], "caption": "Texto"} | changes


def test_only_listed_people_reach_the_department(world):
    assert world("outsider", "GET", "") == []
    world("outsider", "GET", "/marketing/posts", 403)
    world("outsider", "POST", "/marketing/posts", 403, json=draft())
    assert [item["slug"] for item in world("editor", "GET", "")] == ["marketing"]
    assert "members" not in world("editor", "GET", "")[0]
    assert len(world("admin", "GET", "")[0]["members"]) == 3
    world("editor", "POST", "", 403, json={"name": "Financeiro"})


def test_removing_a_member_closes_the_door(world):
    department = world("admin", "GET", "")[0]
    body = {key: department[key] for key in ("name", "tabs", "active", "revision")}
    world("admin", "PUT", f"/{department['id']}", json=body | {"members": []})
    world("editor", "GET", "/marketing/posts", 403)
    world("admin", "PUT", f"/{department['id']}", 409, json=body | {"members": []})


def test_read_only_accounts_cannot_write(world):
    assert world("viewer", "GET", "/marketing/posts") == []
    world("viewer", "POST", "/marketing/posts", 403, json=draft())
    world("approver", "POST", "/marketing/posts", 403, json=draft())


def test_approval_cycle_and_edit_invalidates_approval(world):
    post = world("editor", "POST", "/marketing/posts", 201, json=draft())
    path = f"/marketing/posts/{post['id']}"

    def act(who, action, revision, expect=200, note=None):
        body = {"action": action, "revision": revision, "note": note}
        return world(who, "POST", f"{path}/actions", expect, json=body)

    post = act("editor", "submit", post["revision"])
    act("editor", "approve", post["revision"], 403)
    act("approver", "request_changes", post["revision"], 422)
    post = act("approver", "request_changes", post["revision"], note="Trocar a chamada")
    post = act("editor", "submit", post["revision"])
    post = act("approver", "approve", post["revision"])
    assert post["status"] == "approved"

    moved = world(
        "editor",
        "PATCH",
        f"{path}/schedule",
        json={"scheduledAt": "2030-01-10T12:00:00Z", "revision": post["revision"]},
    )
    assert moved["status"] == "approved"
    changed = world(
        "editor",
        "PUT",
        path,
        json=draft(caption="Outro texto", scheduledAt=moved["scheduledAt"])
        | {"revision": moved["revision"]},
    )
    assert changed["status"] == "draft"
    assert [item["action"] for item in changed["history"]].count("request_changes") == 1
    act("editor", "publish", changed["revision"], 409)


def test_submit_requires_network_and_content(world):
    post = world("editor", "POST", "/marketing/posts", 201, json=draft(channels=[]))
    world(
        "editor",
        "POST",
        f"/marketing/posts/{post['id']}/actions",
        422,
        json={"action": "submit", "revision": post["revision"]},
    )
    world(
        "editor",
        "POST",
        "/marketing/posts",
        422,
        json=draft(mediaFileIds=[str(uuid.uuid4())]),
    )


def test_media_comes_from_the_linked_card(world):
    db = world.db
    workflow = Workflow(organization_id=world.org, code="TEST", name="Teste", is_default=True)
    db.add(workflow)
    db.flush()
    db.add(
        WorkflowStage(
            organization_id=world.org,
            workflow_id=workflow.id,
            code="BRIEFING",
            name="Briefing",
            position=1,
            color="#123456",
        )
    )
    db.flush()
    version = ensure_workflow_version(db, world.org, workflow.id, world.profile)
    card = Demand(
        workflow_id=workflow.id,
        workflow_version_id=version.id,
        organization_id=world.org,
        public_id=f"TEST-{world.org.hex[:12]}",
        title="Card",
        created_by=world.profile,
        status="IN_PROGRESS",
        source="test",
        priority="NORMAL",
    )
    db.add(card)
    db.flush()
    image = DemandFile(
        organization_id=world.org,
        demand_id=card.id,
        uploaded_by=world.profile,
        original_name="arte.png",
        content_type="image/png",
        size_bytes=1,
        sha256="0" * 64,
        external_url="https://example.com/arte.png",
    )
    db.add(image)
    db.flush()
    post = world(
        "editor",
        "POST",
        "/marketing/posts",
        201,
        json=draft(demandId=str(card.id), mediaFileIds=[str(image.id)]),
    )
    assert [item["name"] for item in post["media"]] == ["arte.png"]


def test_notices_reach_whoever_has_to_act(world, monkeypatch):
    sent = []
    monkeypatch.setattr(mailer, "configured", lambda: True)
    monkeypatch.setattr(mailer, "send_mail", lambda to, subject, text: sent.append((to, subject)))
    monkeypatch.setattr(get_settings(), "email_scheduler_enabled", True)

    def bell(who):
        inbox = world(who, "GET", "/../notifications/inbox")
        return [item["reason"] for item in inbox["items"] if item.get("kind") == "post"]

    def act(who, action, post, note=None):
        body = {"action": action, "revision": post["revision"], "note": note}
        return world(who, "POST", f"/marketing/posts/{post['id']}/actions", json=body)

    post = world("editor", "POST", "/marketing/posts", 201, json=draft())
    post = act("editor", "submit", post)
    assert bell("approver") == ["Publicação para aprovar · Marketing"]
    assert bell("editor") == bell("outsider") == bell("admin") == []
    assert [to.split("-")[0] for to, _ in sent] == ["approver"]

    post = act("approver", "request_changes", post, "Trocar a chamada")
    assert bell("editor") == ["Ajustes pedidos na sua publicação · Marketing"]
    assert bell("approver") == []
    assert sent[-1][0].startswith("editor-")

    # With e-mail switched off, as in the local preview, only the bell changes.
    monkeypatch.setattr(get_settings(), "email_scheduler_enabled", False)
    act("editor", "submit", post)
    assert len(sent) == 2
    assert bell("approver")


def test_duplicate_starts_as_an_undated_draft(world):
    original = world(
        "editor",
        "POST",
        "/marketing/posts",
        201,
        json=draft(labels=["verão"], scheduledAt="2030-01-10T12:00:00Z"),
    )
    path = f"/marketing/posts/{original['id']}/duplicate"
    world("approver", "POST", path, 403)
    world("outsider", "POST", path, 403)
    copy = world("editor", "POST", path, 201)
    assert copy["id"] != original["id"]
    assert (copy["title"], copy["status"], copy["scheduledAt"]) == (
        "Carrossel (cópia)",
        "draft",
        None,
    )
    assert (copy["caption"], copy["labels"], copy["channels"]) == ("Texto", ["verão"], ["instagram"])


def test_brand_defaults_are_kept_per_company(world):
    company = Company(organization_id=world.org, name="Aurora", short_name="Aurora", code="AUR")
    world.db.add(company)
    world.db.flush()
    path = f"/marketing/brands/{company.id}"
    body = {"channels": ["instagram"], "signature": "Siga a Aurora", "labels": ["a"], "revision": 0}
    assert world("editor", "GET", "/marketing/brands") == []
    world("approver", "PUT", path, 403, json=body)
    world("outsider", "GET", "/marketing/brands", 403)
    saved = world("editor", "PUT", path, json=body)
    assert saved["revision"] == 1
    world("editor", "PUT", path, 409, json=body)
    assert world("approver", "GET", "/marketing/brands") == [saved]
    world("editor", "PUT", f"/marketing/brands/{uuid.uuid4()}", 404, json=body)

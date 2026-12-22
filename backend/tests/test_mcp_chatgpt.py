import os
import secrets
import uuid
from contextlib import nullcontext
from datetime import timedelta
from urllib.parse import parse_qs, urlsplit

import httpx
import pytest
from pydantic import AnyHttpUrl
from sqlalchemy import func, select
from starlette.testclient import TestClient
from test_management_postgres import setup as setup  # noqa: F401

from app import mcp_oauth, mcp_server
from app.api.demands import ensure_workflow_version
from app.auth.dependencies import get_principal
from app.database import get_db
from app.main import app
from app.models import (
    AuditEvent,
    AuthAccount,
    Demand,
    McpGrant,
    MembershipStatus,
    Organization,
    Workflow,
    utc_now,
)

postgres = pytest.mark.skipif(
    not os.environ.get("FM_MANAGEMENT_TEST_DSN"), reason="Requires isolated PostgreSQL"
)
CSRF = {"X-CSRF-Token": "mcp-test"}
DECISION = "/api/v1/integrations/chatgpt/decision"
PROFILE = "/api/v1/integrations/chatgpt"


@pytest.fixture
def web(monkeypatch, setup):
    def trusted_client(url, **kwargs):
        assert url == mcp_oauth.CLIENT_ID
        return httpx.Response(
            200,
            request=httpx.Request("GET", url),
            json={
                "client_id": url,
                "redirect_uris": [mcp_oauth.CALLBACK],
                "token_endpoint_auth_methods_supported": ["private_key_jwt", "none"],
            },
        )

    monkeypatch.setattr(mcp_oauth, "_client_verified_until", 0.0)
    monkeypatch.setattr(mcp_oauth.httpx, "get", trusted_client)
    monkeypatch.setattr(mcp_server, "SessionLocal", lambda: nullcontext(setup.db))
    monkeypatch.setitem(app.dependency_overrides, get_db, lambda: setup.db)
    monkeypatch.setitem(app.dependency_overrides, get_principal, lambda: setup.principal)
    with TestClient(app, base_url=mcp_oauth.issuer()) as client:
        client.cookies.set("fm_csrf", "mcp-test")
        yield client


def request_params():
    verifier = secrets.token_urlsafe(48)
    return verifier, {
        "client_id": mcp_oauth.CLIENT_ID,
        "redirect_uri": mcp_oauth.CALLBACK,
        "response_type": "code",
        "scope": "demands:read offline_access",
        "state": "state123",
        "code_challenge_method": "S256",
        "code_challenge": mcp_oauth.challenge_for(verifier),
        "resource": mcp_oauth.resource(),
    }


def code_request(client, scope="demands:read offline_access"):
    verifier, params = request_params()
    params["scope"] = scope
    response = client.post(DECISION, headers=CSRF, json={**params, "allow": True})
    assert response.status_code == 200
    returned = parse_qs(urlsplit(response.json()["redirect"]).query)
    assert returned["state"] == [params["state"]] and returned["iss"] == [mcp_oauth.issuer()]
    return {
        "grant_type": "authorization_code",
        "client_id": params["client_id"],
        "resource": params["resource"],
        "code": returned["code"][0],
        "code_verifier": verifier,
        "redirect_uri": mcp_oauth.CALLBACK,
    }


def exchange(client):
    result = client.post("/oauth/token", data=code_request(client))
    assert result.status_code == 200
    return result.json()


def rpc(client, token=None, method="tools/list", params=None):
    headers = {
        "Accept": "application/json, text/event-stream",
        "MCP-Protocol-Version": "2025-11-25",
    }
    if token:
        headers["Authorization"] = "Bearer " + token
    return client.post(
        "/mcp",
        headers=headers,
        json={"jsonrpc": "2.0", "id": 1, "method": method, "params": params or {}},
    )


def call(client, token, tool, arguments):
    response = rpc(client, token, "tools/call", {"name": tool, "arguments": arguments})
    assert response.status_code == 200
    return response.json()["result"]


@postgres
def test_consents_are_explicit_and_tied_to_the_chatgpt_client(web):
    _, params = request_params()
    meta = web.get("/.well-known/oauth-authorization-server").json()
    assert (
        meta["authorization_response_iss_parameter_supported"]
        and meta["client_id_metadata_document_supported"]
    )
    unauth = rpc(web)
    assert unauth.status_code == 401
    assert "/.well-known/oauth-protected-resource/mcp" in unauth.headers["WWW-Authenticate"]
    assert (
        web.get("/.well-known/oauth-protected-resource/mcp").json()["resource"]
        == params["resource"]
    )
    assert (
        web.get("/oauth/authorize", params=params, follow_redirects=False)
        .headers["location"]
        .startswith("/connect/chatgpt?")
    )
    for bad in [
        {"redirect_uri": "https://example.org/callback"},
        {"scope": "demands:write"},
        {"code_challenge_method": "plain"},
        {"resource": "https://example.org/mcp"},
        {"client_id": "https://example.org/client.json"},
    ]:
        assert (
            web.post(DECISION, headers=CSRF, json={**params, **bad, "allow": True}).status_code
            == 400
        )
    assert web.post(DECISION, json={**params, "allow": True}).status_code == 403
    denied = web.post(DECISION, headers=CSRF, json={**params, "allow": False})
    assert parse_qs(urlsplit(denied.json()["redirect"]).query)["error"] == ["access_denied"]
    assert not web.get(PROFILE).json()["linked"]


@postgres
def test_pkce_expiry_refresh_replay_and_revocation(web, setup):
    data = code_request(web)
    assert web.post("/oauth/token", data={**data, "code_verifier": "x" * 45}).status_code == 400
    assert (
        web.post("/oauth/token", data={**data, "resource": "https://example.org/mcp"}).status_code
        == 400
    )
    tokens = web.post("/oauth/token", data=data).json()
    assert web.post("/oauth/token", data=data).status_code == 400
    assert web.get(PROFILE).json()["linked"] and rpc(web, tokens["access_token"]).status_code == 200
    refresh = {
        "grant_type": "refresh_token",
        "client_id": mcp_oauth.CLIENT_ID,
        "refresh_token": tokens["refresh_token"],
    }
    rotated = web.post("/oauth/token", data=refresh).json()
    assert rotated["refresh_token"] != refresh["refresh_token"]
    assert rpc(web, tokens["access_token"]).status_code == 401
    assert web.post("/oauth/token", data=refresh).status_code == 400
    assert rpc(web, rotated["access_token"]).status_code == 401
    again = exchange(web)
    assert web.delete(PROFILE, headers=CSRF).status_code == 204
    assert rpc(web, again["access_token"]).status_code == 401
    assert (
        web.post(
            "/oauth/token", data={**refresh, "refresh_token": again["refresh_token"]}
        ).status_code
        == 400
    )
    expired = code_request(web)
    grant = setup.db.scalar(
        select(McpGrant).where(McpGrant.code_hash == mcp_oauth.digest(expired["code"]))
    )
    grant.expires_at = utc_now() - timedelta(seconds=1)
    setup.db.commit()
    assert web.post("/oauth/token", data=expired).status_code == 400


@postgres
def test_tools_read_visible_cards_and_cite_them(web, setup):
    card, other, completed = setup.cards
    card.title = "Campanha de formatura"
    card.current_assignee_id = setup.principal.profile.id
    other.archived_at = completed.archived_at = utc_now()
    outside = Organization(name="Outra equipe", slug=str(uuid.uuid4()))
    setup.db.add(outside)
    setup.db.flush()
    workflow = Workflow(organization_id=outside.id, code="OUTRO", name="Fluxo da outra equipe")
    setup.db.add(workflow)
    setup.db.flush()
    version = ensure_workflow_version(setup.db, outside.id, workflow.id, setup.principal.profile.id)
    foreign = Demand(
        organization_id=outside.id,
        workflow_id=workflow.id,
        workflow_version_id=version.id,
        public_id="OUTRO",
        title=card.title,
        created_by=setup.principal.profile.id,
    )
    setup.db.add(foreign)
    setup.db.commit()
    token = exchange(web)["access_token"]
    tools = rpc(web, token).json()["result"]["tools"]
    assert {tool["name"] for tool in tools} == {
        "search",
        "fetch",
        "consultar_fila",
        "meu_dia",
        "meu_desempenho",
        "historico_card",
        "agenda",
        "relatorio_operacional",
        "catalogos",
    }
    assert all(tool["annotations"]["readOnlyHint"] for tool in tools)
    search = call(web, token, "search", {"query": card.title})["structuredContent"]["results"]
    assert len(search) == 1 and search[0]["url"].endswith("/demands?card=" + str(card.id))
    fetched = call(web, token, "fetch", {"id": search[0]["id"]})["structuredContent"]
    assert fetched["title"] == card.title and setup.comment.content in fetched["text"]
    queue = call(web, token, "consultar_fila", {"minhas": True, "atrasadas": True})[
        "structuredContent"
    ]
    assert queue["total"] == 1 and queue["demandas"][0]["id"] == str(card.id)
    done = call(web, token, "consultar_fila", {"situacao": "COMPLETED"})["structuredContent"]
    assert done["total"] == 1 and done["demandas"][0]["id"] == str(completed.id)
    history = call(web, token, "historico_card", {"id": card.public_id})["structuredContent"]
    assert history["id"] == str(card.id) and history["responsavel"]
    day = call(web, token, "meu_dia", {})["structuredContent"]
    assert day["total_atrasadas"] == 1
    assert (
        setup.db.scalar(
            select(func.count())
            .select_from(AuditEvent)
            .where(AuditEvent.event_type == "ASSISTANT_TOOL_CALLED", AuditEvent.source == "mcp")
        )
        >= 6
    )
    for hidden in (other, foreign):
        assert call(web, token, "fetch", {"id": str(hidden.id)})["isError"]
    card.deleted_at = utc_now()
    setup.db.commit()
    assert call(web, token, "fetch", {"id": str(card.id)})["isError"]


@postgres
def test_read_only_consent_without_offline_scope_expires_and_can_be_revoked(web):
    tokens = web.post("/oauth/token", data=code_request(web, scope="demands:read")).json()
    assert "refresh_token" not in tokens and 0 < tokens["expires_in"] <= 3600
    assert web.get(PROFILE).json()["linked"]
    assert web.delete(PROFILE, headers=CSRF).status_code == 204
    assert rpc(web, tokens["access_token"]).status_code == 401


def test_internal_http_keeps_platform_available_before_mcp_is_configured(monkeypatch):
    settings = mcp_oauth.get_settings()
    monkeypatch.setattr(settings, "public_url", AnyHttpUrl("http://fluxo.interno:8000"))
    with TestClient(app) as client:
        assert client.get("/health").json() == {"status": "ok"}
        assert rpc(client).status_code == 503


@postgres
def test_every_call_rechecks_membership_and_password(web, setup):
    token = exchange(web)["access_token"]
    setup.principal.membership.status = MembershipStatus.SUSPENDED
    setup.db.commit()
    assert rpc(web, token).status_code == 401
    setup.principal.membership.status = MembershipStatus.ACTIVE
    setup.principal.role.permissions = ["catalog:read"]
    setup.db.commit()
    assert rpc(web, token).status_code == 401
    setup.principal.role.permissions = ["demands:read"]
    account = setup.db.get(AuthAccount, setup.principal.profile.auth_user_id)
    account.password_changed_at = utc_now()
    setup.db.commit()
    assert rpc(web, token).status_code == 401

"""Read-only OAuth grants. Only ChatGPT's verified public web client may request them."""

import base64
import hashlib
import hmac
import re
import secrets
import time
import uuid
from dataclasses import dataclass
from datetime import timedelta
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Depends, Form, Request
from fastapi.responses import JSONResponse, RedirectResponse
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy import delete, or_, select
from sqlalchemy.orm import Session

from app.api.access import require_permission
from app.api.errors import ApiError
from app.auth.dependencies import get_principal, require_csrf
from app.auth.service import Principal
from app.core.config import get_settings
from app.database import get_db
from app.models import (
    AuditEvent,
    AuthAccount,
    McpGrant,
    Membership,
    PermissionRole,
    UserProfile,
    utc_now,
)

router = APIRouter(tags=["Conexão com o ChatGPT"])
CLIENT_ID = "https://chatgpt.com/oauth/client.json"
CALLBACK = "https://chatgpt.com/connector_platform_oauth_redirect"
READ = "demands:read"
OFFLINE = "offline_access"
ACCESS_SECONDS = 3600
NO_STORE = {"Cache-Control": "no-store", "Pragma": "no-cache"}
_client_verified_until = 0.0


def issuer() -> str:
    return str(get_settings().public_url).rstrip("/")


def resource() -> str:
    return issuer() + "/mcp"


def transport_available() -> bool:
    settings = get_settings()
    url = settings.public_url
    return url.scheme == "https" or (
        settings.env != "production" and url.host in {"localhost", "127.0.0.1", "[::1]"}
    )


def require_transport() -> None:
    if not transport_available():
        raise ApiError(
            503,
            "mcp_https_required",
            "Configure o endereço HTTPS do Fluxo para vincular o ChatGPT.",
        )


@router.get("/.well-known/oauth-protected-resource/mcp")
@router.get("/.well-known/oauth-protected-resource")
def protected_resource() -> dict[str, object]:
    return {
        "resource": resource(),
        "resource_name": "Fluxo Marketing",
        "authorization_servers": [issuer()],
        "scopes_supported": [READ],
        "bearer_methods_supported": ["header"],
    }


@router.get("/.well-known/oauth-authorization-server")
def authorization_server() -> dict[str, object]:
    return {
        "issuer": issuer(),
        "authorization_endpoint": issuer() + "/oauth/authorize",
        "token_endpoint": issuer() + "/oauth/token",
        "scopes_supported": [READ, OFFLINE],
        "response_types_supported": ["code"],
        "grant_types_supported": ["authorization_code", "refresh_token"],
        "code_challenge_methods_supported": ["S256"],
        "token_endpoint_auth_methods_supported": ["none"],
        "client_id_metadata_document_supported": True,
        "authorization_response_iss_parameter_supported": True,
    }


def verify_chatgpt_client() -> None:
    global _client_verified_until
    if time.monotonic() < _client_verified_until:
        return
    try:
        # The URL is fixed server-side. Never resolve a URL supplied by the OAuth caller.
        response = httpx.get(CLIENT_ID, timeout=5, follow_redirects=False)
        response.raise_for_status()
        doc = response.json()
        if (
            not isinstance(doc, dict)
            or doc.get("client_id") != CLIENT_ID
            or CALLBACK not in doc.get("redirect_uris", [])
            or "none" not in doc.get("token_endpoint_auth_methods_supported", [])
        ):
            raise ValueError("Client metadata mismatch")
    except (httpx.HTTPError, ValueError, TypeError) as exc:
        raise ApiError(
            503,
            "client_metadata_unavailable",
            "Não foi possível confirmar a identidade do ChatGPT. Tente novamente.",
        ) from exc
    _client_verified_until = time.monotonic() + 300


class AuthorizationRequest(BaseModel):
    client_id: str = Field(max_length=512)
    redirect_uri: str = Field(max_length=512)
    response_type: str = Field(max_length=40)
    code_challenge: str = Field(max_length=128)
    code_challenge_method: str = Field(max_length=20)
    resource: str = Field(max_length=2048)
    scope: str = Field(default=READ, max_length=100)
    state: str = Field(default="", max_length=2048)


def validate_request(params: AuthorizationRequest) -> None:
    require_transport()
    scopes = set(params.scope.split())
    if params.client_id != CLIENT_ID or params.redirect_uri != CALLBACK:
        raise ApiError(400, "invalid_client", "Aplicativo ou endereço de retorno desconhecido.")
    if (
        params.resource != resource()
        or params.response_type != "code"
        or params.code_challenge_method != "S256"
        or not re.fullmatch(r"[a-zA-Z0-9_-]{43}", params.code_challenge)
        or READ not in scopes
        or scopes - {READ, OFFLINE}
    ):
        raise ApiError(
            400,
            "invalid_request",
            "O pedido de conexão é inválido. Reinicie a vinculação no ChatGPT.",
        )
    verify_chatgpt_client()


@router.get("/oauth/authorize", include_in_schema=False)
def authorize(request: Request) -> RedirectResponse:
    try:
        params = AuthorizationRequest.model_validate(dict(request.query_params))
    except ValidationError as exc:
        raise ApiError(400, "invalid_request", "O pedido de conexão está incompleto.") from exc
    validate_request(params)
    return RedirectResponse(
        "/connect/chatgpt?" + urlencode(params.model_dump()), 303, headers=NO_STORE
    )


class Decision(AuthorizationRequest):
    allow: bool


def digest(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def challenge_for(verifier: str) -> str:
    return base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")


@router.post("/api/v1/integrations/chatgpt/decision", dependencies=[Depends(require_csrf)])
def decide(
    params: Decision, principal: Principal = Depends(get_principal), db: Session = Depends(get_db)
) -> JSONResponse:
    validate_request(params)
    require_permission(principal, READ)
    account = db.get(AuthAccount, principal.profile.auth_user_id)
    if not account or account.must_change_password:
        raise ApiError(
            403, "password_change_required", "Atualize sua senha antes de autorizar a conexão."
        )
    result = {"iss": issuer()}
    if params.state:
        result["state"] = params.state
    if params.allow:
        now = utc_now()
        db.execute(
            delete(McpGrant).where(
                McpGrant.membership_id == principal.membership.id, McpGrant.expires_at <= now
            )
        )
        code = secrets.token_urlsafe(32)
        db.add(
            McpGrant(
                membership_id=principal.membership.id,
                resource=params.resource,
                scope=" ".join(sorted(set(params.scope.split()))),
                code_hash=digest(code),
                challenge=params.code_challenge,
                expires_at=now + timedelta(minutes=5),
            )
        )
        db.add(
            AuditEvent(
                organization_id=principal.membership.organization_id,
                actor_user_id=principal.profile.id,
                event_type="MCP_CONSENT_GRANTED",
                metadata_json={"client": "ChatGPT", "scope": READ},
            )
        )
        db.commit()
        result["code"] = code
    else:
        result["error"] = "access_denied"
    return JSONResponse({"redirect": CALLBACK + "?" + urlencode(result)}, headers=NO_STORE)


@dataclass(frozen=True)
class Reader:
    membership: Membership
    profile: UserProfile
    role: PermissionRole


def current_reader(db: Session, grant: McpGrant) -> Reader | None:
    row = db.execute(
        select(Membership, UserProfile, PermissionRole)
        .join(UserProfile, UserProfile.id == Membership.user_profile_id)
        .join(AuthAccount, AuthAccount.id == UserProfile.auth_user_id)
        .join(PermissionRole, PermissionRole.id == Membership.permission_role_id)
        .where(
            Membership.id == grant.membership_id,
            PermissionRole.organization_id == Membership.organization_id,
            AuthAccount.must_change_password.is_(False),
            or_(
                AuthAccount.password_changed_at.is_(None),
                AuthAccount.password_changed_at <= grant.created_at,
            ),
        )
    ).one_or_none()
    if not row:
        return None
    reader = Reader(*row)
    try:
        require_permission(reader, READ)
    except ApiError:
        return None
    return reader


def refresh_signature(payload: str) -> str:
    key = get_settings().session_secret.get_secret_value().encode()
    return hmac.new(key, ("fluxo:mcp:refresh:" + payload).encode(), hashlib.sha256).hexdigest()


def refresh_family(token: str) -> uuid.UUID | None:
    parts = token.split(".")
    if len(parts) != 3 or not re.fullmatch(r"[a-f0-9]{32}", parts[0]):
        return None
    payload = ".".join(parts[:2])
    if not hmac.compare_digest(refresh_signature(payload).encode(), parts[2].encode()):
        return None
    return uuid.UUID(hex=parts[0])


def token_error(code: str = "invalid_grant") -> JSONResponse:
    return JSONResponse({"error": code}, status_code=400, headers=NO_STORE)


@router.post("/oauth/token", include_in_schema=False)
def token_endpoint(
    grant_type: str = Form(max_length=80),
    client_id: str = Form(max_length=512),
    requested_resource: str | None = Form(None, alias="resource", max_length=2048),
    code: str = Form("", max_length=256),
    code_verifier: str = Form("", max_length=128),
    redirect_uri: str = Form("", max_length=512),
    refresh_token: str = Form("", max_length=256),
    scope: str | None = Form(None, max_length=100),
    db: Session = Depends(get_db),
) -> JSONResponse:
    require_transport()
    if client_id != CLIENT_ID:
        return token_error("invalid_client")
    if requested_resource is not None and requested_resource != resource():
        return token_error("invalid_target")
    now = utc_now()
    if grant_type == "authorization_code":
        if (
            not code
            or redirect_uri != CALLBACK
            or not re.fullmatch(r"[a-zA-Z0-9._~-]{43,128}", code_verifier)
        ):
            return token_error()
        grant = db.scalar(
            select(McpGrant).where(McpGrant.code_hash == digest(code)).with_for_update()
        )
        if (
            not grant
            or not grant.challenge
            or not hmac.compare_digest(grant.challenge, challenge_for(code_verifier))
        ):
            return token_error()
    elif grant_type == "refresh_token":
        family_id = refresh_family(refresh_token)
        if not family_id:
            return token_error()
        grant = db.get(McpGrant, family_id, with_for_update=True)
        if not grant:
            return token_error()
        if grant.refresh_hash != digest(refresh_token):
            # A previously issued refresh token was reused. Invalidate this family.
            db.delete(grant)
            db.commit()
            return token_error()
    else:
        return token_error("unsupported_grant_type")
    if grant.resource != resource() or grant.expires_at <= now or not current_reader(db, grant):
        return token_error()
    if scope is not None and set(scope.split()) != set(grant.scope.split()):
        return token_error("invalid_scope")
    if grant_type == "authorization_code":
        lifetime = (
            timedelta(days=30)
            if OFFLINE in grant.scope.split()
            else timedelta(seconds=ACCESS_SECONDS)
        )
        grant.expires_at = now + lifetime
        grant.code_hash = grant.challenge = None
    access = secrets.token_urlsafe(32)
    grant.access_hash = digest(access)
    grant.access_expires_at = min(now + timedelta(seconds=ACCESS_SECONDS), grant.expires_at)
    result: dict[str, object] = {
        "access_token": access,
        "token_type": "Bearer",
        "expires_in": int((grant.access_expires_at - now).total_seconds()),
        "scope": grant.scope,
    }
    if OFFLINE in grant.scope.split():
        payload = grant.id.hex + "." + secrets.token_urlsafe(24)
        refresh = payload + "." + refresh_signature(payload)
        grant.refresh_hash = digest(refresh)
        result["refresh_token"] = refresh
    db.commit()
    return JSONResponse(result, headers=NO_STORE)


@router.get("/api/v1/integrations/chatgpt")
def connection(
    principal: Principal = Depends(get_principal), db: Session = Depends(get_db)
) -> dict[str, object]:
    require_permission(principal, READ)
    grant = db.scalar(
        select(McpGrant)
        .where(
            McpGrant.membership_id == principal.membership.id,
            McpGrant.access_hash.is_not(None),
            McpGrant.expires_at > utc_now(),
            McpGrant.resource == resource(),
        )
        .order_by(McpGrant.created_at.desc())
        .limit(1)
    )
    return {
        "linked": grant is not None and current_reader(db, grant) is not None,
        "endpoint": resource(),
        "webReady": issuer().startswith("https://"),
    }


@router.delete(
    "/api/v1/integrations/chatgpt", status_code=204, dependencies=[Depends(require_csrf)]
)
def disconnect(
    principal: Principal = Depends(get_principal), db: Session = Depends(get_db)
) -> None:
    db.execute(delete(McpGrant).where(McpGrant.membership_id == principal.membership.id))
    db.add(
        AuditEvent(
            organization_id=principal.membership.organization_id,
            actor_user_id=principal.profile.id,
            event_type="MCP_CONSENT_REVOKED",
            metadata_json={"client": "ChatGPT"},
        )
    )
    db.commit()

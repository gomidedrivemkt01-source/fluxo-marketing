"""Administrator settings for concurrent timers, scoped to the organization."""

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict, Field, StrictInt
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.access import require_permission
from app.api.errors import ApiError
from app.auth.dependencies import get_principal, require_csrf
from app.auth.service import Principal
from app.database import get_db
from app.models import AuditEvent, Organization

router = APIRouter(prefix="/time", tags=["Configuração de timers"])


class TimerPolicyOut(BaseModel):
    model_config = ConfigDict(populate_by_name=True)
    max_open_timers: int | None = Field(alias="maxOpenTimers")
    revision: int


class TimerPolicyUpdate(BaseModel):
    max_open_timers: StrictInt | None = Field(alias="maxOpenTimers", ge=1, le=2_147_483_647)
    expected_revision: int = Field(alias="expectedRevision", ge=0)


def policy_out(organization: Organization) -> TimerPolicyOut:
    return TimerPolicyOut(
        max_open_timers=organization.timer_limit, revision=organization.timer_policy_revision
    )


@router.get("/timer-policy", response_model=TimerPolicyOut)
def get_timer_policy(
    principal: Principal = Depends(get_principal), db: Session = Depends(get_db)
) -> TimerPolicyOut:
    require_permission(principal, "demands:read")
    organization = db.get(Organization, principal.membership.organization_id)
    assert organization is not None
    return policy_out(organization)


@router.put(
    "/timer-policy", response_model=TimerPolicyOut, dependencies=[Depends(require_csrf)]
)
def save_timer_policy(
    payload: TimerPolicyUpdate,
    principal: Principal = Depends(get_principal),
    db: Session = Depends(get_db),
) -> TimerPolicyOut:
    if not principal.role or principal.role.code != "admin":
        raise ApiError(403, "admin_required", "Somente administradores podem configurar os timers.")
    organization = db.scalar(
        select(Organization)
        .where(Organization.id == principal.membership.organization_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    assert organization is not None
    if organization.timer_policy_revision != payload.expected_revision:
        raise ApiError(
            409, "revision_conflict", "O limite foi alterado. Recarregue a configuração e tente novamente."
        )
    before = policy_out(organization).model_dump(by_alias=True)
    organization.timer_limit = payload.max_open_timers
    organization.timer_policy_revision += 1
    db.add(AuditEvent(
        organization_id=organization.id,
        actor_user_id=principal.profile.id,
        event_type="TIMER_POLICY_UPDATED",
        source="interface",
        metadata_json={"before": before, "after": policy_out(organization).model_dump(by_alias=True)},
    ))
    db.commit()
    return policy_out(organization)

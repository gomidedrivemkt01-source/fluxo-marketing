"""Administration and coordination settings for the notification e-mails."""

from datetime import date, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import mailer, planning_email
from app.api.errors import ApiError
from app.auth.dependencies import get_principal, require_csrf
from app.auth.service import Principal
from app.database import get_db
from app.models import AuditEvent, EmailDelivery, EmailSettings, UserProfile, utc_now

router = APIRouter(prefix="/email-settings", tags=["E-mails de aviso"])

TEST_EVENT = "EMAIL_TEST_SENT"


def manager(principal: Principal = Depends(get_principal)) -> Principal:
    if not principal.role or principal.role.code not in {"admin", "coordinator"}:
        raise ApiError(403, "manager_required", "Disponível para administradores e coordenadores.")
    return principal


class SettingsBody(BaseModel):
    model_config = ConfigDict(populate_by_name=True, extra="forbid")
    planning_enabled: bool = Field(alias="planningEnabled")
    planning_time: str = Field(alias="planningTime", pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    planning_days: list[Annotated[int, Field(ge=0, le=6)]] = Field(alias="planningDays", max_length=7)
    holidays: list[date] = Field(max_length=200)
    excluded_profile_ids: list[str] = Field(alias="excludedProfileIds", max_length=500)
    revision: int = Field(ge=0)


def view(db: Session, organization_id: object) -> dict[str, object]:
    saved = db.get(EmailSettings, organization_id)
    people = planning_email.recipients(db, organization_id)  # type: ignore[arg-type]
    history = db.execute(
        select(EmailDelivery, UserProfile.full_name)
        .join(UserProfile, UserProfile.id == EmailDelivery.user_profile_id)
        .where(EmailDelivery.organization_id == organization_id)
        .order_by(EmailDelivery.updated_at.desc())
        .limit(20)
    )
    return {
        "planningEnabled": saved.planning_enabled if saved else False,
        "planningTime": saved.planning_time if saved else "07:30",
        "planningDays": saved.planning_days if saved else [0, 1, 2, 3, 4],
        "holidays": saved.holidays if saved else [],
        "excludedProfileIds": saved.excluded_profile_ids if saved else [],
        "revision": saved.revision if saved else 0,
        "smtpConfigured": mailer.configured(),
        "people": [{"id": str(person.id), "name": person.full_name} for person in people],
        "deliveries": [
            {
                "name": name,
                "day": row.day.isoformat(),
                "status": row.status,
                "error": row.error,
            }
            for row, name in history
        ],
    }


@router.get("")
def read_settings(
    principal: Principal = Depends(manager), db: Session = Depends(get_db)
) -> dict[str, object]:
    return view(db, principal.membership.organization_id)


@router.put("", dependencies=[Depends(require_csrf)])
def save_settings(
    body: SettingsBody,
    principal: Principal = Depends(manager),
    db: Session = Depends(get_db),
) -> dict[str, object]:
    organization_id = principal.membership.organization_id
    saved = db.get(EmailSettings, organization_id, with_for_update=True, populate_existing=True)
    if (saved.revision if saved else 0) != body.revision:
        raise ApiError(409, "revision_conflict", "A configuração foi alterada. Recarregue a página.")
    if saved is None:
        saved = EmailSettings(organization_id=organization_id, revision=0)
        db.add(saved)
    saved.planning_enabled = body.planning_enabled
    saved.planning_time = body.planning_time
    saved.planning_days = sorted(set(body.planning_days))
    saved.holidays = sorted({day.isoformat() for day in body.holidays})
    saved.excluded_profile_ids = sorted(set(body.excluded_profile_ids))
    saved.revision += 1
    saved.updated_by = principal.profile.id
    saved.updated_at = utc_now()
    db.add(
        AuditEvent(
            organization_id=organization_id,
            actor_user_id=principal.profile.id,
            event_type="EMAIL_SETTINGS_UPDATED",
            source="interface",
            metadata_json=body.model_dump(mode="json", by_alias=True, exclude={"revision"}),
        )
    )
    db.commit()
    return view(db, organization_id)


def own_preview(db: Session, principal: Principal) -> tuple[str, str]:
    organization_id = principal.membership.organization_id
    saved = db.get(EmailSettings, organization_id)
    cards = planning_email.open_cards(db, organization_id, principal.profile.id)
    holidays = set(saved.holidays) if saved else set()
    return planning_email.compose(principal.profile.full_name, cards, utc_now(), holidays)


@router.get("/preview")
def preview(
    principal: Principal = Depends(manager), db: Session = Depends(get_db)
) -> dict[str, str]:
    subject, text = own_preview(db, principal)
    return {"subject": subject, "text": text}


@router.post("/test", dependencies=[Depends(require_csrf)])
def send_test(
    principal: Principal = Depends(manager), db: Session = Depends(get_db)
) -> dict[str, str]:
    """Only ever sends the caller's own plan to the caller's registered address."""
    recent = db.scalar(
        select(func.count())
        .select_from(AuditEvent)
        .where(
            AuditEvent.organization_id == principal.membership.organization_id,
            AuditEvent.actor_user_id == principal.profile.id,
            AuditEvent.event_type == TEST_EVENT,
            AuditEvent.created_at > utc_now() - timedelta(minutes=1),
        )
    )
    if recent:
        raise ApiError(429, "test_too_soon", "Aguarde um minuto para enviar outro teste.")
    subject, text = own_preview(db, principal)
    try:
        mailer.send_mail(principal.profile.email, f"[Teste] {subject}", text)
    except mailer.MailError as error:
        raise ApiError(409, "email_failed", str(error)) from error
    db.add(
        AuditEvent(
            organization_id=principal.membership.organization_id,
            actor_user_id=principal.profile.id,
            event_type=TEST_EVENT,
            source="interface",
            metadata_json={},
        )
    )
    db.commit()
    return {"sentTo": principal.profile.email}

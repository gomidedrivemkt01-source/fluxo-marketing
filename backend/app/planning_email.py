"""The morning planning e-mail: what each person has on their plate today."""

import asyncio
import logging
import uuid
from contextlib import suppress
from datetime import date, datetime, timedelta, timezone, tzinfo
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import RowMapping, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import mailer
from app.assistant.tools import board_query, card_link
from app.database import SessionLocal
from app.models import (
    Demand,
    EmailDelivery,
    EmailSettings,
    Membership,
    MembershipStatus,
    Organization,
    UserProfile,
    utc_now,
)

logger = logging.getLogger(__name__)

KIND = "planning"
MAX_ATTEMPTS = 3
# After a long outage the morning plan is skipped instead of arriving in the afternoon.
LATEST_DELAY = timedelta(hours=3)
ITEMS_PER_SECTION = 15


def office_zone() -> tzinfo:
    try:
        return ZoneInfo("America/Sao_Paulo")
    except ZoneInfoNotFoundError:
        return timezone(timedelta(hours=-3), name="America/Sao_Paulo")


def next_business_days(day: date, count: int, holidays: set[str]) -> date:
    while count:
        day += timedelta(days=1)
        if day.weekday() < 5 and day.isoformat() not in holidays:
            count -= 1
    return day


def open_cards(db: Session, organization_id: uuid.UUID, profile_id: uuid.UUID) -> list[RowMapping]:
    query = (
        board_query(organization_id)
        .add_columns(Demand.expected_effort_minutes.label("effort"))
        .where(Demand.current_assignee_id == profile_id, Demand.status != "COMPLETED")
        .order_by(Demand.deadline_at.asc().nulls_last(), Demand.id)
    )
    return list(db.execute(query).mappings())


def sections(
    cards: list[RowMapping], now: datetime, holidays: set[str]
) -> list[tuple[str, list[RowMapping]]]:
    """Each card appears once, in the most urgent section that applies."""
    zone = office_zone()
    today = now.astimezone(zone).date()
    horizon = next_business_days(today, 3, holidays)

    def due(card: RowMapping) -> date | None:
        return card["deadline_at"].astimezone(zone).date() if card["deadline_at"] else None

    groups: dict[str, list[RowMapping]] = {
        "Atrasadas": [],
        "Vencem hoje": [],
        "Em andamento": [],
        "Vencem nos próximos 3 dias úteis": [],
    }
    for card in cards:
        day = due(card)
        if card["deadline_at"] and card["deadline_at"] < now:
            groups["Atrasadas"].append(card)
        elif day == today:
            groups["Vencem hoje"].append(card)
        elif card["status"] == "IN_PROGRESS":
            groups["Em andamento"].append(card)
        elif day and day <= horizon:
            groups["Vencem nos próximos 3 dias úteis"].append(card)
    return list(groups.items())


def card_lines(card: RowMapping) -> list[str]:
    zone = office_zone()
    detail = [card["company"] or "Sem empresa"]
    if card["deadline_at"]:
        detail.append(f"prazo {card['deadline_at'].astimezone(zone):%d/%m %H:%M}")
    return [
        f"- {card['title']} ({', '.join(detail)})",
        f"  {card_link(card['id'], card['title'])['url']}",
    ]


def compose(name: str, cards: list[RowMapping], now: datetime, holidays: set[str]) -> tuple[str, str]:
    today = now.astimezone(office_zone()).date()
    grouped = sections(cards, now, holidays)
    subject = f"Suporte de Planejamento de {today:%d/%m}"
    lines = [f"Bom dia, {name.split()[0] if name.split() else name}.", ""]
    lines.append(f"Você tem {len(cards)} demanda(s) em aberto.")
    for title, group in grouped:
        if not group:
            continue
        lines += ["", f"{title.upper()} ({len(group)})"]
        for card in group[:ITEMS_PER_SECTION]:
            lines += card_lines(card)
        if len(group) > ITEMS_PER_SECTION:
            lines.append(f"  e mais {len(group) - ITEMS_PER_SECTION}.")
    focus = [card for title, group in grouped[:3] for card in group]
    if not any(group for _, group in grouped):
        lines += ["", "Nada atrasado, em andamento ou vencendo nos próximos dias."]
    elif focus:
        estimated = sum(card["effort"] or 0 for card in focus)
        missing = sum(1 for card in focus if not card["effort"])
        if estimated:
            hours, minutes = divmod(estimated, 60)
            lines += ["", f"Tempo estimado do que pede atenção hoje: {hours}h{minutes:02d}."]
            if missing:
                lines.append(f"{missing} demanda(s) sem estimativa ficaram fora dessa soma.")
    lines += [
        "",
        "Os links abrem na rede da empresa.",
        "Mensagem automática do Fluxo Marketing. Não responda este e-mail.",
    ]
    return subject, "\n".join(lines)


def recipients(db: Session, organization_id: uuid.UUID) -> list[UserProfile]:
    return list(
        db.scalars(
            select(UserProfile)
            .join(Membership, Membership.user_profile_id == UserProfile.id)
            .where(
                Membership.organization_id == organization_id,
                Membership.status == MembershipStatus.ACTIVE,
            )
            .order_by(UserProfile.full_name)
        )
    )


def claim(db: Session, organization_id: uuid.UUID, profile_id: uuid.UUID, day: date) -> uuid.UUID | None:
    """Reserve today's message. None means it was sent, is being sent or gave up."""
    delivery = EmailDelivery(
        organization_id=organization_id,
        user_profile_id=profile_id,
        kind=KIND,
        day=day,
        status="sending",
    )
    try:
        with db.begin_nested():
            db.add(delivery)
        db.commit()
        return delivery.id
    except IntegrityError:
        retried = db.scalar(
            update(EmailDelivery)
            .where(
                EmailDelivery.organization_id == organization_id,
                EmailDelivery.user_profile_id == profile_id,
                EmailDelivery.kind == KIND,
                EmailDelivery.day == day,
                EmailDelivery.status == "failed",
                EmailDelivery.attempts < MAX_ATTEMPTS,
            )
            .values(status="sending", attempts=EmailDelivery.attempts + 1, updated_at=utc_now())
            .returning(EmailDelivery.id)
        )
        db.commit()
        return retried


def is_due(settings: EmailSettings, now: datetime) -> bool:
    local = now.astimezone(office_zone())
    if local.weekday() not in settings.planning_days:
        return False
    if local.date().isoformat() in settings.holidays:
        return False
    hour, minute = map(int, settings.planning_time.split(":"))
    start = local.replace(hour=hour, minute=minute, second=0, microsecond=0)
    return start <= local < start + LATEST_DELAY


def send_due(db: Session, organization_id: uuid.UUID, now: datetime) -> int:
    settings: Any = db.get(EmailSettings, organization_id)
    if settings is None or not settings.planning_enabled or not is_due(settings, now):
        return 0
    day = now.astimezone(office_zone()).date()
    holidays, excluded = set(settings.holidays), set(settings.excluded_profile_ids)
    sent = 0
    for person in recipients(db, organization_id):
        if str(person.id) in excluded:
            continue
        cards = open_cards(db, organization_id, person.id)
        if not cards:
            continue
        delivery_id = claim(db, organization_id, person.id, day)
        if delivery_id is None:
            continue
        status, problem = "sent", None
        try:
            mailer.send_mail(person.email, *compose(person.full_name, cards, now, holidays))
            sent += 1
        except mailer.MailError as error:
            status, problem = "failed", str(error)[:200]
        db.execute(
            update(EmailDelivery)
            .where(EmailDelivery.id == delivery_id)
            .values(status=status, error=problem, updated_at=utc_now())
        )
        db.commit()
    return sent


def run_due_emails() -> None:
    if not mailer.configured():
        return
    with SessionLocal() as db:
        for organization_id in list(
            db.scalars(select(Organization.id).where(Organization.active.is_(True)))
        ):
            send_due(db, organization_id, utc_now())


async def email_loop() -> None:
    while True:
        try:
            await asyncio.to_thread(run_due_emails)
        except Exception:
            logger.exception("planning e-mail run failed")
        with suppress(asyncio.TimeoutError):
            await asyncio.sleep(60)

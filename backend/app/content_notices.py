"""Who has to act on a publication: the bell and the e-mail use the same rule."""

import logging
import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app import mailer
from app.core.config import get_settings
from app.models import (
    ContentPost,
    Department,
    DepartmentMember,
    Membership,
    MembershipStatus,
    PermissionRole,
    UserProfile,
    utc_now,
)

logger = logging.getLogger(__name__)

APPROVER_ROLES = {"manager", "approver"}
WRITE_PERMISSIONS = {"*", "demands:work", "demands:write"}
REASONS = {
    "in_review": "Publicação para aprovar",
    "changes_requested": "Ajustes pedidos na sua publicação",
    "approved": "Publicação aprovada, falta publicar",
}


def people_of(db: Session, organization_id: uuid.UUID) -> list[tuple]:
    """(membership id, profile, permission role) of everyone who can still sign in."""
    return [
        tuple(row)
        for row in db.execute(
            select(Membership.id, UserProfile, PermissionRole)
            .join(UserProfile, UserProfile.id == Membership.user_profile_id)
            .join(PermissionRole, PermissionRole.id == Membership.permission_role_id)
            .where(
                Membership.organization_id == organization_id,
                Membership.status == MembershipStatus.ACTIVE,
                Membership.removed_at.is_(None),
            )
        )
    ]


def audience(db: Session, post: ContentPost, people: list[tuple]) -> list[UserProfile]:
    """Approvers for a post under review; its author once it was answered."""
    roles = dict(
        db.execute(
            select(DepartmentMember.membership_id, DepartmentMember.role).where(
                DepartmentMember.department_id == post.department_id
            )
        ).all()
    )
    if post.status == "in_review":
        listed = [
            profile
            for membership, profile, role in people
            if roles.get(membership) in APPROVER_ROLES
            and WRITE_PERMISSIONS & set(role.permissions)
        ]
        # A department without an approver still has someone to tell.
        return listed or [profile for _, profile, role in people if role.code == "admin"]
    if post.status in REASONS:
        return [
            profile
            for membership, profile, role in people
            if profile.id == post.created_by and (membership in roles or role.code == "admin")
        ]
    return []


def bell_items(db: Session, organization_id: uuid.UUID, profile_id: uuid.UUID) -> list[dict]:
    rows = db.execute(
        select(ContentPost, Department.slug, Department.name)
        .join(Department, Department.id == ContentPost.department_id)
        .where(
            ContentPost.organization_id == organization_id,
            ContentPost.deleted_at.is_(None),
            ContentPost.status.in_(REASONS),
            Department.active.is_(True),
        )
        .order_by(ContentPost.scheduled_at.asc().nulls_last(), ContentPost.title)
    ).all()
    if not rows:
        return []
    people = people_of(db, organization_id)
    now = utc_now()
    return [
        {
            "id": str(post.id),
            "kind": "post",
            "departmentSlug": slug,
            "publicId": "",
            "title": post.title,
            "reason": f"{REASONS[post.status]} · {name}",
            "deadlineAt": post.scheduled_at,
            "severity": "overdue" if post.scheduled_at and post.scheduled_at < now else "upcoming",
            "participating": False,
        }
        for post, slug, name in rows
        if any(person.id == profile_id for person in audience(db, post, people))
    ]


def approval_messages(
    db: Session, post: ContentPost, department: Department, actor: UserProfile, note: str | None
) -> list[tuple[str, str, str]]:
    """(address, subject, text) for the people who now have to act, never the actor."""
    settings = get_settings()
    # The switch that keeps the local preview from writing to real people.
    if not settings.email_scheduler_enabled or not mailer.configured():
        return []
    lines = [
        f"{REASONS[post.status]}: {post.title}",
        f"Departamento: {department.name}",
        f"Por: {actor.full_name}",
    ]
    if note:
        lines.append(f"Observação: {note}")
    link = f"{str(settings.public_url).rstrip('/')}/departments/{department.slug}"
    lines += ["", link, "", "Mensagem automática do Fluxo Marketing. Não responda este e-mail."]
    subject = f"{REASONS[post.status]}: {post.title}"
    text = "\n".join(lines)
    return [
        (person.email, " ".join(subject.split()), text)
        for person in audience(db, post, people_of(db, post.organization_id))
        if person.id != actor.id
    ]


def send_messages(messages: list[tuple[str, str, str]]) -> None:
    for address, subject, text in messages:
        try:
            mailer.send_mail(address, subject, text)
        except mailer.MailError as error:
            logger.warning("approval e-mail not sent: %s", error)

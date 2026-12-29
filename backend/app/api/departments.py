"""Departments: who sees each area, and the content publications planned inside it."""

import re
import unicodedata
import uuid
from dataclasses import dataclass
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, BackgroundTasks, Depends, Query, Response
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, StringConstraints
from sqlalchemy import delete, func, or_, select
from sqlalchemy.orm import Session

from app.api.access import require_active, require_any_permission
from app.api.errors import ApiError
from app.api.notifications import policy_for
from app.auth.dependencies import get_principal, require_csrf
from app.auth.service import Principal
from app.content_notices import approval_messages, send_messages
from app.database import get_db
from app.models import (
    AuditEvent,
    Company,
    ContentBrand,
    ContentPost,
    ContentPostEvent,
    Demand,
    DemandFile,
    Department,
    DepartmentMember,
    Membership,
    MembershipStatus,
    UserProfile,
    utc_now,
)

router = APIRouter(prefix="/departments", tags=["Departamentos"])

Tab = Literal["calendar", "posts", "approvals", "brands"]
Channel = Literal[
    "instagram", "facebook", "tiktok", "linkedin", "youtube", "pinterest", "threads", "x", "google"
]
Format = Literal["feed", "carousel", "reels", "stories", "video", "text"]
Status = Literal["draft", "in_review", "changes_requested", "approved", "published"]
MemberRole = Literal["manager", "member", "approver"]
Action = Literal["submit", "approve", "request_changes", "publish", "reopen"]

EDITORS = {"manager", "member"}
APPROVERS = {"manager", "approver"}
# action: (statuses it applies to, resulting status, department roles allowed)
TRANSITIONS: dict[str, tuple[set[str], str, set[str]]] = {
    "submit": ({"draft", "changes_requested"}, "in_review", EDITORS),
    "approve": ({"in_review"}, "approved", APPROVERS),
    "request_changes": ({"in_review", "approved"}, "changes_requested", APPROVERS),
    "publish": ({"approved"}, "published", EDITORS),
    "reopen": ({"published", "approved", "in_review"}, "draft", EDITORS),
}


class Body(BaseModel):
    model_config = ConfigDict(populate_by_name=True, extra="forbid", str_strip_whitespace=True)


class MemberBody(Body):
    profile_id: uuid.UUID = Field(alias="profileId")
    role: MemberRole


class DepartmentBody(Body):
    name: str = Field(min_length=2, max_length=80)
    description: str | None = Field(default=None, max_length=300)
    active: bool = True
    tabs: list[Tab] = Field(default_factory=list)
    members: list[MemberBody] = Field(default_factory=list, max_length=500)


class DepartmentUpdate(DepartmentBody):
    revision: int = Field(ge=1)


Label = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40)]


class PostBody(Body):
    title: str = Field(min_length=1, max_length=200)
    company_id: uuid.UUID | None = Field(default=None, alias="companyId")
    demand_id: uuid.UUID | None = Field(default=None, alias="demandId")
    channels: list[Channel] = Field(default_factory=list)
    format: Format = "feed"
    caption: str = Field(default="", max_length=10_000)
    channel_captions: dict[Channel, Annotated[str, StringConstraints(max_length=10_000)]] = Field(
        default_factory=dict, alias="channelCaptions"
    )
    first_comment: str = Field(default="", max_length=2_200, alias="firstComment")
    labels: list[Label] = Field(default_factory=list, max_length=12)
    media_file_ids: list[uuid.UUID] = Field(default_factory=list, max_length=20, alias="mediaFileIds")
    scheduled_at: AwareDatetime | None = Field(default=None, alias="scheduledAt")


class PostUpdate(PostBody):
    revision: int = Field(ge=1)


class BrandBody(Body):
    channels: list[Channel] = Field(default_factory=list)
    signature: str = Field(default="", max_length=2_000)
    labels: list[Label] = Field(default_factory=list, max_length=12)
    # 0 while the company has no settings yet.
    revision: int = Field(ge=0)


class ScheduleBody(Body):
    scheduled_at: AwareDatetime | None = Field(alias="scheduledAt")
    revision: int = Field(ge=1)


class ActionBody(Body):
    action: Action
    note: str | None = Field(default=None, max_length=2_000)
    revision: int = Field(ge=1)


@dataclass
class Access:
    principal: Principal
    department: Department
    role: str

    @property
    def writes(self) -> bool:
        permissions = set(self.principal.role.permissions if self.principal.role else [])
        return bool(permissions & {"*", "demands:work", "demands:write"})

    @property
    def can_edit(self) -> bool:
        return self.writes and self.role in EDITORS

    @property
    def can_approve(self) -> bool:
        return self.writes and self.role in APPROVERS


def is_admin(principal: Principal) -> bool:
    return bool(principal.role and principal.role.code == "admin")


def active_principal(principal: Principal = Depends(get_principal)) -> Principal:
    require_active(principal)
    return principal


def admin(principal: Principal = Depends(active_principal)) -> Principal:
    if not is_admin(principal):
        raise ApiError(403, "admin_required", "Disponível para administradores.")
    return principal


def member_access(
    slug: str,
    principal: Principal = Depends(active_principal),
    db: Session = Depends(get_db),
) -> Access:
    """The single gate of every department area: listed people and administrators."""
    department = db.scalar(
        select(Department).where(
            Department.organization_id == principal.membership.organization_id,
            Department.slug == slug,
            Department.active.is_(True),
        )
    )
    role = "manager" if is_admin(principal) else None
    if department and role is None:
        member = db.get(DepartmentMember, (department.id, principal.membership.id))
        role = member.role if member else None
    # The same answer for a missing department and a closed one: names are not revealed.
    if not department or role is None:
        raise ApiError(403, "department_denied", "Você não tem acesso a este departamento.")
    return Access(principal, department, role)


def audit(db: Session, principal: Principal, event: str, **details: object) -> None:
    db.add(
        AuditEvent(
            organization_id=principal.membership.organization_id,
            actor_user_id=principal.profile.id,
            event_type=event,
            source="interface",
            metadata_json=details,
        )
    )


def slugify(name: str) -> str:
    plain = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", plain.lower()).strip("-")[:60] or "departamento"


def department_view(db: Session, department: Department, principal: Principal) -> dict[str, object]:
    rows = db.execute(
        select(UserProfile.id, UserProfile.full_name, DepartmentMember.role, Membership.id)
        .join(Membership, Membership.id == DepartmentMember.membership_id)
        .join(UserProfile, UserProfile.id == Membership.user_profile_id)
        .where(DepartmentMember.department_id == department.id)
        .order_by(UserProfile.full_name)
    ).all()
    mine = next((role for _, _, role, mid in rows if mid == principal.membership.id), None)
    role = "manager" if is_admin(principal) else mine
    view: dict[str, object] = {
        "id": str(department.id),
        "slug": department.slug,
        "name": department.name,
        "description": department.description,
        "active": department.active,
        "tabs": department.tabs,
        "revision": department.revision,
        "myRole": role,
    }
    if is_admin(principal):
        view["members"] = [
            {"profileId": str(profile), "name": name, "role": member_role}
            for profile, name, member_role, _ in rows
        ]
    return view


@router.get("")
def list_departments(
    principal: Principal = Depends(active_principal), db: Session = Depends(get_db)
) -> list[dict[str, object]]:
    query = select(Department).where(
        Department.organization_id == principal.membership.organization_id
    )
    if not is_admin(principal):
        query = query.join(DepartmentMember).where(
            DepartmentMember.membership_id == principal.membership.id,
            Department.active.is_(True),
        )
    return [
        department_view(db, item, principal) for item in db.scalars(query.order_by(Department.name))
    ]


@router.get("/people")
def people(
    principal: Principal = Depends(admin), db: Session = Depends(get_db)
) -> list[dict[str, str]]:
    rows = db.execute(
        select(UserProfile.id, UserProfile.full_name)
        .join(Membership, Membership.user_profile_id == UserProfile.id)
        .where(
            Membership.organization_id == principal.membership.organization_id,
            Membership.status == MembershipStatus.ACTIVE,
            Membership.removed_at.is_(None),
        )
        .order_by(UserProfile.full_name)
    )
    return [{"profileId": str(profile), "name": name} for profile, name in rows]


def save_members(db: Session, department: Department, members: list[MemberBody]) -> None:
    wanted = {member.profile_id: member.role for member in members}
    found = dict(
        db.execute(
            select(Membership.user_profile_id, Membership.id).where(
                Membership.organization_id == department.organization_id,
                Membership.user_profile_id.in_(wanted),
                Membership.removed_at.is_(None),
            )
        ).all()
    )
    if len(found) != len(wanted):
        raise ApiError(422, "member_not_found", "Uma das pessoas não faz mais parte da equipe.")
    db.execute(delete(DepartmentMember).where(DepartmentMember.department_id == department.id))
    db.add_all(
        DepartmentMember(department_id=department.id, membership_id=found[profile], role=role)
        for profile, role in wanted.items()
    )


@router.post("", status_code=201, dependencies=[Depends(require_csrf)])
def create_department(
    body: DepartmentBody,
    principal: Principal = Depends(admin),
    db: Session = Depends(get_db),
) -> dict[str, object]:
    organization_id = principal.membership.organization_id
    slug = slugify(body.name)
    exists = db.scalar(
        select(Department.id).where(
            Department.organization_id == organization_id,
            or_(Department.slug == slug, func.lower(Department.name) == body.name.lower()),
        )
    )
    if exists:
        raise ApiError(409, "department_exists", "Já existe um departamento com este nome.")
    department = Department(
        organization_id=organization_id,
        slug=slug,
        name=body.name,
        description=body.description or None,
        active=body.active,
        tabs=sorted(set(body.tabs)),
    )
    db.add(department)
    db.flush()
    save_members(db, department, body.members)
    audit(db, principal, "DEPARTMENT_CREATED", departmentId=str(department.id), name=body.name)
    db.commit()
    return department_view(db, department, principal)


@router.put("/{department_id}", dependencies=[Depends(require_csrf)])
def update_department(
    department_id: uuid.UUID,
    body: DepartmentUpdate,
    principal: Principal = Depends(admin),
    db: Session = Depends(get_db),
) -> dict[str, object]:
    department = db.get(Department, department_id, with_for_update=True, populate_existing=True)
    if not department or department.organization_id != principal.membership.organization_id:
        raise ApiError(404, "department_not_found", "Departamento não encontrado.")
    if department.revision != body.revision:
        raise ApiError(409, "revision_conflict", "O departamento foi alterado. Recarregue.")
    duplicate = db.scalar(
        select(Department.id).where(
            Department.organization_id == department.organization_id,
            Department.id != department.id,
            func.lower(Department.name) == body.name.lower(),
        )
    )
    if duplicate:
        raise ApiError(409, "department_exists", "Já existe um departamento com este nome.")
    department.name = body.name
    department.description = body.description or None
    department.active = body.active
    department.tabs = sorted(set(body.tabs))
    department.revision += 1
    save_members(db, department, body.members)
    audit(
        db,
        principal,
        "DEPARTMENT_UPDATED",
        departmentId=str(department.id),
        **body.model_dump(mode="json", by_alias=True, exclude={"revision"}),
    )
    db.commit()
    return department_view(db, department, principal)


def post_views(db: Session, access: Access, posts: list[ContentPost]) -> list[dict[str, object]]:
    """Resolve names and drop media or cards that were deleted after the post was saved."""
    demand_ids = {post.demand_id for post in posts if post.demand_id}
    company_ids = {post.company_id for post in posts if post.company_id}
    author_ids = {post.created_by for post in posts if post.created_by}
    demands = {
        item.id: item
        for item in db.scalars(
            select(Demand).where(Demand.id.in_(demand_ids), Demand.deleted_at.is_(None))
        )
    }
    companies = {
        item.id: item for item in db.scalars(select(Company).where(Company.id.in_(company_ids)))
    }
    authors = dict(
        db.execute(
            select(UserProfile.id, UserProfile.full_name).where(UserProfile.id.in_(author_ids))
        ).all()
    )
    files = {
        str(item.id): item
        for item in db.scalars(
            select(DemandFile).where(
                DemandFile.demand_id.in_(demands), DemandFile.deleted_at.is_(None)
            )
        )
    }
    result = []
    for post in posts:
        demand = demands.get(post.demand_id) if post.demand_id else None
        company = companies.get(post.company_id) if post.company_id else None
        media = [files[key] for key in post.media_file_ids if demand and key in files]
        result.append(
            {
                "id": str(post.id),
                "title": post.title,
                "companyId": str(company.id) if company else None,
                "companyName": company.name if company else None,
                "companyColor": company.color if company else None,
                "demandId": str(demand.id) if demand else None,
                "demandTitle": demand.title if demand else None,
                "channels": post.channels,
                "format": post.format,
                "caption": post.caption,
                "channelCaptions": post.channel_captions,
                "firstComment": post.first_comment,
                "labels": post.labels,
                "media": [
                    {
                        "id": str(item.id),
                        "name": item.original_name,
                        "contentType": item.content_type,
                        "sizeBytes": item.size_bytes,
                    }
                    for item in media
                ],
                "scheduledAt": post.scheduled_at.isoformat() if post.scheduled_at else None,
                "status": post.status,
                "revision": post.revision,
                "authorName": authors.get(post.created_by) if post.created_by else None,
                "canEdit": access.can_edit and post.status != "published",
                "actions": [
                    action
                    for action, (sources, _, roles) in TRANSITIONS.items()
                    if post.status in sources and access.writes and access.role in roles
                ],
            }
        )
    return result


def get_post(db: Session, access: Access, post_id: uuid.UUID, lock: bool = False) -> ContentPost:
    query = select(ContentPost).where(
        ContentPost.id == post_id,
        ContentPost.department_id == access.department.id,
        ContentPost.deleted_at.is_(None),
    )
    post = db.scalar(query.with_for_update() if lock else query)
    if not post:
        raise ApiError(404, "post_not_found", "Publicação não encontrada.")
    return post


def post_detail(db: Session, access: Access, post: ContentPost) -> dict[str, object]:
    events = db.execute(
        select(ContentPostEvent, UserProfile.full_name)
        .outerjoin(UserProfile, UserProfile.id == ContentPostEvent.actor_id)
        .where(ContentPostEvent.post_id == post.id)
        .order_by(ContentPostEvent.created_at)
    )
    return {
        **post_views(db, access, [post])[0],
        "history": [
            {
                "action": event.action,
                "note": event.note,
                "name": name,
                "at": event.created_at.isoformat(),
            }
            for event, name in events
        ],
    }


def record(db: Session, access: Access, post: ContentPost, action: str, note: str | None = None):
    db.add(
        ContentPostEvent(
            post_id=post.id, actor_id=access.principal.profile.id, action=action, note=note
        )
    )


def post_fields(db: Session, access: Access, body: PostBody) -> dict[str, object]:
    organization_id = access.principal.membership.organization_id
    if body.company_id:
        company = db.get(Company, body.company_id)
        if not company or company.organization_id != organization_id:
            raise ApiError(422, "company_not_found", "Empresa não encontrada.")
    if body.demand_id:
        demand = db.get(Demand, body.demand_id)
        if not demand or demand.organization_id != organization_id or demand.deleted_at:
            raise ApiError(422, "demand_not_found", "Card não encontrado.")
    media = list(dict.fromkeys(body.media_file_ids))
    if media:
        valid = db.scalar(
            select(func.count(DemandFile.id)).where(
                DemandFile.id.in_(media),
                DemandFile.demand_id == body.demand_id,
                DemandFile.deleted_at.is_(None),
                or_(
                    DemandFile.content_type.like("image/%"),
                    DemandFile.content_type.like("video/%"),
                ),
            )
        )
        if valid != len(media):
            raise ApiError(422, "invalid_media", "Escolha imagens ou vídeos anexados ao card.")
    channels = list(dict.fromkeys(body.channels))
    return {
        "title": body.title,
        "company_id": body.company_id,
        "demand_id": body.demand_id,
        "channels": channels,
        "format": body.format,
        "caption": body.caption,
        "channel_captions": {
            key: value for key, value in body.channel_captions.items() if key in channels and value
        },
        "first_comment": body.first_comment,
        "labels": list(dict.fromkeys(body.labels)),
        "media_file_ids": [str(item) for item in media],
        "scheduled_at": body.scheduled_at,
    }


def require_editor(access: Access) -> None:
    require_any_permission(access.principal, "demands:work", "demands:write")
    if not access.can_edit:
        raise ApiError(403, "editor_required", "Seu papel neste departamento não permite editar.")


def check_revision(post: ContentPost, revision: int) -> None:
    if post.revision != revision:
        raise ApiError(409, "revision_conflict", "A publicação foi alterada. Abra novamente.")


def touch(post: ContentPost) -> None:
    post.revision += 1
    post.updated_at = utc_now()


def brand_view(brand: ContentBrand) -> dict[str, object]:
    return {
        "companyId": str(brand.company_id),
        "channels": brand.channels,
        "signature": brand.signature,
        "labels": brand.labels,
        "revision": brand.revision,
    }


@router.get("/{slug}/brands")
def list_brands(
    access: Access = Depends(member_access), db: Session = Depends(get_db)
) -> list[dict[str, object]]:
    query = select(ContentBrand).where(ContentBrand.department_id == access.department.id)
    return [brand_view(item) for item in db.scalars(query)]


@router.put("/{slug}/brands/{company_id}", dependencies=[Depends(require_csrf)])
def save_brand(
    company_id: uuid.UUID,
    body: BrandBody,
    access: Access = Depends(member_access),
    db: Session = Depends(get_db),
) -> dict[str, object]:
    require_editor(access)
    # Locking the company serializes the first save as well as later ones.
    company = db.get(Company, company_id, with_for_update=True)
    if not company or company.organization_id != access.principal.membership.organization_id:
        raise ApiError(404, "company_not_found", "Empresa não encontrada.")
    brand = db.get(ContentBrand, (access.department.id, company_id), populate_existing=True)
    if (brand.revision if brand else 0) != body.revision:
        raise ApiError(409, "revision_conflict", "A marca foi alterada. Recarregue.")
    if brand is None:
        brand = ContentBrand(department_id=access.department.id, company_id=company_id, revision=0)
        db.add(brand)
    brand.channels = list(dict.fromkeys(body.channels))
    brand.signature = body.signature
    brand.labels = list(dict.fromkeys(body.labels))
    brand.revision += 1
    brand.updated_at = utc_now()
    audit(db, access.principal, "CONTENT_BRAND_SAVED", companyId=str(company_id))
    db.commit()
    return brand_view(brand)


@router.get("/{slug}/posts")
def list_posts(
    start: datetime | None = None,
    end: datetime | None = None,
    status: Status | None = None,
    company_id: uuid.UUID | None = Query(default=None, alias="companyId"),
    undated: bool = False,
    access: Access = Depends(member_access),
    db: Session = Depends(get_db),
) -> list[dict[str, object]]:
    query = select(ContentPost).where(
        ContentPost.department_id == access.department.id, ContentPost.deleted_at.is_(None)
    )
    if start and end:
        window = (ContentPost.scheduled_at >= start) & (ContentPost.scheduled_at < end)
        query = query.where(or_(window, ContentPost.scheduled_at.is_(None)) if undated else window)
    if status:
        query = query.where(ContentPost.status == status)
    if company_id:
        query = query.where(ContentPost.company_id == company_id)
    query = query.order_by(ContentPost.scheduled_at.asc().nulls_last(), ContentPost.created_at.desc())
    return post_views(db, access, list(db.scalars(query.limit(500))))


@router.get("/{slug}/posts/{post_id}")
def read_post(
    post_id: uuid.UUID,
    access: Access = Depends(member_access),
    db: Session = Depends(get_db),
) -> dict[str, object]:
    return post_detail(db, access, get_post(db, access, post_id))


@router.post("/{slug}/posts", status_code=201, dependencies=[Depends(require_csrf)])
def create_post(
    body: PostBody,
    access: Access = Depends(member_access),
    db: Session = Depends(get_db),
) -> dict[str, object]:
    require_editor(access)
    post = ContentPost(
        organization_id=access.principal.membership.organization_id,
        department_id=access.department.id,
        status="draft",
        created_by=access.principal.profile.id,
        **post_fields(db, access, body),
    )
    db.add(post)
    db.flush()
    record(db, access, post, "created")
    db.commit()
    return post_detail(db, access, post)


@router.put("/{slug}/posts/{post_id}", dependencies=[Depends(require_csrf)])
def update_post(
    post_id: uuid.UUID,
    body: PostUpdate,
    access: Access = Depends(member_access),
    db: Session = Depends(get_db),
) -> dict[str, object]:
    require_editor(access)
    post = get_post(db, access, post_id, lock=True)
    check_revision(post, body.revision)
    if post.status == "published":
        raise ApiError(409, "post_published", "Reabra a publicação antes de editar.")
    values = post_fields(db, access, body)
    content = [name for name in values if name != "scheduled_at"]
    changed = any(getattr(post, name) != values[name] for name in content)
    for name, value in values.items():
        setattr(post, name, value)
    # An approval covers exactly what was reviewed.
    if changed and post.status in {"in_review", "approved"}:
        post.status = "draft"
        record(db, access, post, "edited", "Conteúdo alterado; precisa de nova aprovação.")
    else:
        record(db, access, post, "edited")
    touch(post)
    db.commit()
    return post_detail(db, access, post)


@router.patch("/{slug}/posts/{post_id}/schedule", dependencies=[Depends(require_csrf)])
def reschedule_post(
    post_id: uuid.UUID,
    body: ScheduleBody,
    access: Access = Depends(member_access),
    db: Session = Depends(get_db),
) -> dict[str, object]:
    require_editor(access)
    post = get_post(db, access, post_id, lock=True)
    check_revision(post, body.revision)
    if post.status == "published":
        raise ApiError(409, "post_published", "Uma publicação já feita não muda de data.")
    post.scheduled_at = body.scheduled_at
    record(db, access, post, "rescheduled")
    touch(post)
    db.commit()
    return post_detail(db, access, post)


@router.post("/{slug}/posts/{post_id}/actions", dependencies=[Depends(require_csrf)])
def act_on_post(
    post_id: uuid.UUID,
    body: ActionBody,
    background: BackgroundTasks,
    access: Access = Depends(member_access),
    db: Session = Depends(get_db),
) -> dict[str, object]:
    require_any_permission(access.principal, "demands:work", "demands:write")
    sources, target, roles = TRANSITIONS[body.action]
    if access.role not in roles:
        raise ApiError(403, "role_required", "Seu papel neste departamento não permite esta ação.")
    post = get_post(db, access, post_id, lock=True)
    check_revision(post, body.revision)
    if post.status not in sources:
        raise ApiError(409, "invalid_transition", "A publicação não está nesta etapa.")
    if body.action == "submit" and not (post.channels and (post.caption or post.media_file_ids)):
        raise ApiError(
            422, "post_incomplete", "Escolha ao menos uma rede e informe a legenda ou a mídia."
        )
    if body.action == "request_changes" and not body.note:
        raise ApiError(422, "note_required", "Descreva o ajuste necessário.")
    post.status = target
    record(db, access, post, body.action, body.note or None)
    touch(post)
    db.commit()
    if body.action in {"submit", "approve", "request_changes"} and policy_for(
        db, post.organization_id
    ).approvals_on:
        messages = approval_messages(
            db, post, access.department, access.principal.profile, body.note
        )
        if messages:
            background.add_task(send_messages, messages)
    return post_detail(db, access, post)


@router.post(
    "/{slug}/posts/{post_id}/duplicate", status_code=201, dependencies=[Depends(require_csrf)]
)
def duplicate_post(
    post_id: uuid.UUID,
    access: Access = Depends(member_access),
    db: Session = Depends(get_db),
) -> dict[str, object]:
    require_editor(access)
    source = get_post(db, access, post_id)
    view = post_views(db, access, [source])[0]
    post = ContentPost(
        organization_id=source.organization_id,
        department_id=source.department_id,
        company_id=source.company_id,
        # Cards and files removed since the original was saved are not carried over.
        demand_id=source.demand_id if view["demandId"] else None,
        media_file_ids=[item["id"] for item in view["media"]],
        title=f"{source.title[:190]} (cópia)",
        channels=list(source.channels),
        format=source.format,
        caption=source.caption,
        channel_captions=dict(source.channel_captions),
        first_comment=source.first_comment,
        labels=list(source.labels),
        # No date, so the copy never lands on the calendar by accident.
        scheduled_at=None,
        status="draft",
        created_by=access.principal.profile.id,
    )
    db.add(post)
    db.flush()
    record(db, access, post, "created", f"Cópia de “{source.title}”.")
    db.commit()
    return post_detail(db, access, post)


@router.delete("/{slug}/posts/{post_id}", status_code=204, dependencies=[Depends(require_csrf)])
def delete_post(
    post_id: uuid.UUID,
    revision: int = Query(ge=1),
    access: Access = Depends(member_access),
    db: Session = Depends(get_db),
) -> Response:
    require_editor(access)
    post = get_post(db, access, post_id, lock=True)
    check_revision(post, revision)
    if access.role != "manager" and post.created_by != access.principal.profile.id:
        raise ApiError(403, "author_required", "Só quem criou ou o responsável pode excluir.")
    post.deleted_at = utc_now()
    record(db, access, post, "deleted")
    audit(db, access.principal, "CONTENT_POST_DELETED", postId=str(post.id), title=post.title)
    db.commit()
    return Response(status_code=204)

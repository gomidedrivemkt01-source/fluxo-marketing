import uuid
from datetime import datetime, timedelta
from typing import Any

from fastapi import APIRouter, Depends, Query
from fastapi.encoders import jsonable_encoder
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field
from sqlalchemy import func, or_, select, text
from sqlalchemy.orm import Session, aliased

from app.api.access import require_any_permission, require_permission
from app.api.errors import ApiError
from app.auth.dependencies import get_principal, require_csrf
from app.auth.service import Principal
from app.database import get_db
from app.demand_lifecycle import set_demand_status
from app.models import (
    AuditEvent,
    ChecklistTemplateItem,
    Comment,
    Company,
    Demand,
    DemandCategory,
    DemandChecklistItem,
    DemandFile,
    DemandRevision,
    DemandStageInstance,
    DemandStageVisit,
    DemandUpdate,
    JobRole,
    MemberRoleAssignment,
    Membership,
    MembershipStatus,
    TimeEntry,
    UserProfile,
    Workflow,
    WorkflowStage,
    WorkflowVersion,
    utc_now,
)
from app.operation_warnings import WarningAcknowledgement, confirm_warnings

router = APIRouter(prefix="/demands", tags=["Demandas"])


class DemandCreate(BaseModel):
    title: str = Field(min_length=2, max_length=300)
    description: str | None = Field(default=None, max_length=5000)
    company_id: uuid.UUID | None = Field(default=None, alias="companyId")
    category_id: uuid.UUID | None = Field(default=None, alias="categoryId")
    priority: str = Field(default="NORMAL", pattern=r"^(LOW|NORMAL|HIGH|URGENT)$")
    deadline_at: AwareDatetime | None = Field(default=None, alias="deadlineAt")
    assignee_id: uuid.UUID | None = Field(default=None, alias="assigneeId")
    stage_id: uuid.UUID | None = Field(default=None, alias="stageId")
    workflow_id: uuid.UUID | None = Field(default=None, alias="workflowId")


class DemandOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    public_id: str = Field(alias="publicId")
    title: str
    description: str | None
    primary_company_id: uuid.UUID | None = Field(alias="primaryCompanyId")
    company_name: str | None = Field(alias="companyName")
    company_color: str | None = Field(alias="companyColor")
    category_id: uuid.UUID | None = Field(alias="categoryId")
    category_name: str | None = Field(alias="categoryName")
    category_color: str | None = Field(alias="categoryColor")
    assignee_id: uuid.UUID | None = Field(alias="assigneeId")
    assignee_name: str | None = Field(alias="assigneeName")
    assignee_avatar_url: str | None = Field(alias="assigneeAvatarUrl")
    created_by_id: uuid.UUID = Field(alias="createdById")
    created_by_name: str = Field(alias="createdByName")
    stage_id: uuid.UUID | None = Field(alias="stageId")
    stage_name: str | None = Field(alias="stageName")
    stage_code: str | None = Field(alias="stageCode")
    stage_color: str | None = Field(alias="stageColor")
    stage_position: int | None = Field(alias="stagePosition")
    workflow_id: uuid.UUID | None = Field(alias="workflowId")
    workflow_name: str | None = Field(alias="workflowName")
    workflow_version: int | None = Field(alias="workflowVersion")
    status: str
    priority: str
    deadline_at: datetime | None = Field(alias="deadlineAt")
    forecast_at: datetime | None = Field(alias="forecastAt")
    expected_effort_minutes: int | None = Field(alias="expectedEffortMinutes")
    cover_image_url: str | None = Field(alias="coverImageUrl")
    revision: int
    created_at: datetime = Field(alias="createdAt")


class DemandEdit(WarningAcknowledgement):
    title: str = Field(min_length=2, max_length=300)
    description: str | None = Field(default=None, max_length=50000)
    company_id: uuid.UUID | None = Field(default=None, alias="companyId")
    category_id: uuid.UUID | None = Field(default=None, alias="categoryId")
    priority: str = Field(pattern=r"^(LOW|NORMAL|HIGH|URGENT)$")
    status: str = Field(
        pattern=r"^(WAITING_EXECUTION|IN_PROGRESS|WAITING_INFORMATION|WAITING_APPROVAL|BLOCKED|SCHEDULED|COMPLETED)$"
    )
    deadline_at: AwareDatetime | None = Field(default=None, alias="deadlineAt")
    expected_revision: int = Field(alias="expectedRevision", ge=1)
    assignee_id: uuid.UUID | None = Field(default=None, alias="assigneeId")
    stage_id: uuid.UUID | None = Field(default=None, alias="stageId")
    workflow_id: uuid.UUID | None = Field(default=None, alias="workflowId")


class DemandStageUpdate(WarningAcknowledgement):
    stage_id: uuid.UUID = Field(alias="stageId")
    expected_revision: int = Field(alias="expectedRevision", ge=1)


class DemandAssigneeUpdate(BaseModel):
    assignee_id: uuid.UUID | None = Field(default=None, alias="assigneeId")
    expected_revision: int = Field(alias="expectedRevision", ge=1)


class DemandWorkflowAction(WarningAcknowledgement):
    action: str = Field(pattern=r"^(advance|return|skip)$")
    expected_revision: int = Field(alias="expectedRevision", ge=1)
    target_stage_id: uuid.UUID | None = Field(default=None, alias="targetStageId")
    comment: str | None = Field(default=None, max_length=2000)


class DemandStageScheduleUpdate(WarningAcknowledgement):
    deadline_at: AwareDatetime | None = Field(default=None, alias="deadlineAt")
    forecast_at: AwareDatetime | None = Field(default=None, alias="forecastAt")
    expected_revision: int = Field(alias="expectedRevision", ge=1)


class DemandRemovalInput(BaseModel):
    expected_revision: int = Field(alias="expectedRevision", ge=1)


class DemandUpdateOut(BaseModel):
    id: uuid.UUID
    kind: str
    summary: str
    payload: dict[str, object]
    created_at: datetime = Field(alias="createdAt")


class DemandTimelineStageOut(BaseModel):
    id: uuid.UUID
    name: str
    code: str
    color: str
    position: int
    state: str
    entered_at: datetime | None = Field(alias="enteredAt")
    left_at: datetime | None = Field(alias="leftAt")
    deadline_at: datetime | None = Field(alias="deadlineAt")
    forecast_at: datetime | None = Field(alias="forecastAt")
    risk: str
    revision: int
    expected_duration_hours: int | None = Field(alias="expectedDurationHours")
    assignee_id: uuid.UUID | None = Field(alias="assigneeId")
    assignee_name: str | None = Field(alias="assigneeName")
    assignee_avatar_url: str | None = Field(alias="assigneeAvatarUrl")


class DemandTimelineOut(BaseModel):
    workflow_id: uuid.UUID = Field(alias="workflowId")
    workflow_name: str = Field(alias="workflowName")
    version: int
    stages: list[DemandTimelineStageOut]


def workflow_definition(
    stages: list[WorkflowStage],
    checklist_items: list[ChecklistTemplateItem] | None = None,
) -> dict[str, Any]:
    by_stage: dict[uuid.UUID, list[ChecklistTemplateItem]] = {}
    for item in checklist_items or []:
        by_stage.setdefault(item.workflow_stage_id, []).append(item)
    return {
        "stages": [
            {
                "id": str(stage.id),
                "name": stage.name,
                "code": stage.code,
                "color": stage.color,
                "position": stage.position,
                "defaultAssigneeId": (
                    str(stage.default_assignee_id) if stage.default_assignee_id else None
                ),
                "ownerRoleId": str(stage.owner_role_id) if stage.owner_role_id else None,
                "fallbackUserId": (str(stage.fallback_user_id) if stage.fallback_user_id else None),
                "expectedDurationHours": stage.expected_duration_hours,
                "slaHours": stage.sla_hours,
                "acceptanceRule": stage.acceptance_rule,
                "conditionRule": stage.condition_rule or {},
                "checklistItems": [
                    {
                        "id": str(item.id),
                        "title": item.title,
                        "description": item.description,
                        "position": item.position,
                        "required": item.required,
                    }
                    for item in sorted(
                        by_stage.get(stage.id, []),
                        key=lambda value: (value.position, value.title),
                    )
                    if item.active
                ],
            }
            for stage in sorted(stages, key=lambda item: (item.position, item.name))
            if stage.active
        ]
    }


def ensure_workflow_version(
    db: Session,
    organization_id: uuid.UUID,
    workflow_id: uuid.UUID,
    created_by: uuid.UUID,
) -> WorkflowVersion:
    db.scalar(
        select(Workflow.id)
        .where(Workflow.id == workflow_id, Workflow.organization_id == organization_id)
        .with_for_update()
    )
    stages = list(
        db.scalars(
            select(WorkflowStage).where(
                WorkflowStage.organization_id == organization_id,
                WorkflowStage.workflow_id == workflow_id,
            )
        )
    )
    stage_ids = [stage.id for stage in stages]
    checklist_items = (
        list(
            db.scalars(
                select(ChecklistTemplateItem).where(
                    ChecklistTemplateItem.organization_id == organization_id,
                    ChecklistTemplateItem.workflow_stage_id.in_(stage_ids),
                )
            )
        )
        if stage_ids
        else []
    )
    definition = workflow_definition(stages, checklist_items)
    latest = db.scalar(
        select(WorkflowVersion)
        .where(
            WorkflowVersion.organization_id == organization_id,
            WorkflowVersion.workflow_id == workflow_id,
        )
        .order_by(WorkflowVersion.version.desc())
        .limit(1)
    )
    if latest and latest.definition == definition:
        return latest
    version = WorkflowVersion(
        organization_id=organization_id,
        workflow_id=workflow_id,
        version=(latest.version + 1) if latest else 1,
        definition=definition,
        created_by=created_by,
    )
    db.add(version)
    db.flush()
    return version


def version_stage(
    version: WorkflowVersion | None, stage_id: uuid.UUID | None
) -> dict[str, Any] | None:
    if version is None or stage_id is None:
        return None
    stages = version.definition.get("stages", [])
    if not isinstance(stages, list):
        return None
    return next(
        (item for item in stages if isinstance(item, dict) and item.get("id") == str(stage_id)),
        None,
    )


def resolve_stage_assignee(
    db: Session | None,
    demand: Demand,
    *,
    default_assignee_id: object = None,
    owner_role_id: object = None,
    fallback_user_id: object = None,
) -> uuid.UUID | None:
    def available(identifier: object) -> bool:
        if not identifier:
            return False
        if db is None:
            return True
        return bool(
            db.scalar(
                select(Membership.id).where(
                    Membership.organization_id == demand.organization_id,
                    Membership.user_profile_id == uuid.UUID(str(identifier)),
                    Membership.status == MembershipStatus.ACTIVE,
                    Membership.removed_at.is_(None),
                )
            )
        )

    if default_assignee_id and available(default_assignee_id):
        return uuid.UUID(str(default_assignee_id))
    if owner_role_id and db is not None:
        role_id = uuid.UUID(str(owner_role_id))
        role = db.get(JobRole, role_id)
        if role and role.organization_id == demand.organization_id and role.active:
            if role.code == "TECHNICAL_SPECIALIST" and available(demand.technical_specialist_id):
                return demand.technical_specialist_id
            if role.code in {"DEFINED_OWNER", "DEFINED_REVIEWER"}:
                return demand.current_assignee_id if available(demand.current_assignee_id) else None
            reference = utc_now()
            membership_profile_id = db.scalar(
                select(Membership.user_profile_id)
                .join(
                    MemberRoleAssignment,
                    MemberRoleAssignment.membership_id == Membership.id,
                )
                .where(
                    MemberRoleAssignment.organization_id == demand.organization_id,
                    MemberRoleAssignment.job_role_id == role_id,
                    MemberRoleAssignment.active.is_(True),
                    or_(
                        MemberRoleAssignment.valid_from.is_(None),
                        MemberRoleAssignment.valid_from <= reference,
                    ),
                    or_(
                        MemberRoleAssignment.valid_until.is_(None),
                        MemberRoleAssignment.valid_until >= reference,
                    ),
                    Membership.status == MembershipStatus.ACTIVE,
                )
                .order_by(
                    MemberRoleAssignment.is_fallback,
                    MemberRoleAssignment.priority,
                    MemberRoleAssignment.created_at,
                )
                .limit(1)
            )
            if membership_profile_id:
                return membership_profile_id
    if fallback_user_id and available(fallback_user_id):
        return uuid.UUID(str(fallback_user_id))
    return None


def apply_stage_snapshot_defaults(
    demand: Demand,
    stage: dict[str, Any],
    *,
    db: Session | None = None,
    apply_assignee: bool = True,
    entered_at: datetime | None = None,
) -> None:
    instance = None
    if db is not None and stage.get("id") and demand.workflow_version_id:
        instance = db.scalar(
            select(DemandStageInstance).where(
                DemandStageInstance.demand_id == demand.id,
                DemandStageInstance.workflow_version_id == demand.workflow_version_id,
                DemandStageInstance.workflow_stage_id == uuid.UUID(str(stage["id"])),
            )
        )
        if instance and instance.assignment_defaults:
            stage = {**stage, **instance.assignment_defaults}
    assignee_id = resolve_stage_assignee(
        db,
        demand,
        default_assignee_id=stage.get("defaultAssigneeId"),
        owner_role_id=stage.get("ownerRoleId"),
        fallback_user_id=stage.get("fallbackUserId"),
    )
    if instance and instance.assignee_id and instance.assignee_id != assignee_id:
        # Uma exceção atribuída ao card prevalece sobre o padrão compartilhado.
        assignee_id = instance.assignee_id
    if apply_assignee and (
        assignee_id or stage.get("ownerRoleId") or (instance and instance.assignment_defaults)
    ):
        demand.current_assignee_id = assignee_id
    expected_duration = stage.get("expectedDurationHours")
    demand.forecast_at = (
        (entered_at or utc_now()) + timedelta(hours=int(expected_duration))
        if expected_duration
        else None
    )


def apply_stage_defaults(
    demand: Demand,
    stage: WorkflowStage,
    *,
    db: Session | None = None,
    apply_assignee: bool = True,
    entered_at: datetime | None = None,
) -> None:
    assignee_id = resolve_stage_assignee(
        db,
        demand,
        default_assignee_id=stage.default_assignee_id,
        owner_role_id=stage.owner_role_id,
        fallback_user_id=stage.fallback_user_id,
    )
    if apply_assignee and assignee_id:
        demand.current_assignee_id = assignee_id
    demand.forecast_at = (
        (entered_at or utc_now()) + timedelta(hours=stage.expected_duration_hours)
        if stage.expected_duration_hours
        else None
    )


def next_public_id(db: Session) -> str:
    year = utc_now().year
    number = db.execute(
        text(
            "INSERT INTO app.demand_counters (year, last_value) VALUES (:year, 1) "
            "ON CONFLICT (year) DO UPDATE "
            "SET last_value = demand_counters.last_value + 1 "
            "RETURNING last_value"
        ),
        {"year": year},
    ).scalar_one()
    return f"DMD-{year}-{number:06d}"


def create_demand_record(
    db: Session,
    principal: Principal,
    *,
    title: str,
    description: str | None = None,
    company_id: uuid.UUID | None = None,
    category_id: uuid.UUID | None = None,
    priority: str = "NORMAL",
    deadline_at: datetime | None = None,
    assignee_id: uuid.UUID | None = None,
    stage_id: uuid.UUID | None = None,
    workflow_id: uuid.UUID | None = None,
    source: str = "interface",
    inherit_assignee: bool = True,
) -> Demand:
    if workflow_id is None:
        workflow_id = db.scalar(
            select(Workflow.id).where(
                Workflow.organization_id == principal.membership.organization_id,
                Workflow.is_default.is_(True),
                Workflow.active.is_(True),
                Workflow.lifecycle_state == "PUBLISHED",
            )
        )
    if stage_id is None and workflow_id:
        stage_id = db.scalar(
            select(WorkflowStage.id)
            .where(
                WorkflowStage.organization_id == principal.membership.organization_id,
                WorkflowStage.workflow_id == workflow_id,
                WorkflowStage.active.is_(True),
            )
            .order_by(WorkflowStage.position)
            .limit(1)
        )
    if workflow_id is None:
        raise ApiError(422, "workflow_required", "Nenhum workflow ativo está disponível.")
    workflow_version = ensure_workflow_version(
        db,
        principal.membership.organization_id,
        workflow_id,
        principal.profile.id,
    )
    demand = Demand(
        organization_id=principal.membership.organization_id,
        public_id=next_public_id(db),
        title=" ".join(title.split()),
        description=description,
        primary_company_id=company_id,
        category_id=category_id,
        priority=priority,
        deadline_at=deadline_at,
        current_assignee_id=assignee_id,
        current_stage_id=stage_id,
        workflow_id=workflow_id,
        workflow_version_id=workflow_version.id,
        source=source,
        created_by=principal.profile.id,
    )
    stage_snapshot = version_stage(workflow_version, stage_id)
    if stage_snapshot:
        apply_stage_snapshot_defaults(
            demand,
            stage_snapshot,
            db=db,
            apply_assignee=assignee_id is None and inherit_assignee,
        )
    db.add(demand)
    db.flush()
    instances = ensure_demand_stage_instances(db, demand, workflow_version)
    rebalance_stage_deadlines(
        instances, workflow_version, demand.deadline_at, now=demand.created_at
    )
    if demand.current_stage_id:
        db.add(
            DemandStageVisit(
                organization_id=demand.organization_id,
                demand_id=demand.id,
                workflow_version_id=workflow_version.id,
                workflow_stage_id=demand.current_stage_id,
                visit_number=1,
                action="START",
                assignee_id=demand.current_assignee_id,
                entered_by=principal.profile.id,
                entered_at=demand.created_at,
                acceptance_snapshot={"initialPriority": demand.priority},
                source=source,
            )
        )
    return demand


def sorted_version_stages(version: WorkflowVersion) -> list[dict[str, Any]]:
    raw_stages = version.definition.get("stages", [])
    return sorted(
        (item for item in raw_stages if isinstance(item, dict)),
        key=lambda item: int(item.get("position", 0)),
    )


def ensure_demand_stage_instances(
    db: Session,
    demand: Demand,
    version: WorkflowVersion,
) -> list[DemandStageInstance]:
    instances = list(
        db.scalars(
            select(DemandStageInstance)
            .where(
                DemandStageInstance.demand_id == demand.id,
                DemandStageInstance.workflow_version_id == version.id,
            )
            .order_by(DemandStageInstance.position)
        )
    )
    if instances:
        return instances

    stages = sorted_version_stages(version)
    current_id = str(demand.current_stage_id) if demand.current_stage_id else None
    current_position = next(
        (int(item.get("position", 0)) for item in stages if item.get("id") == current_id),
        0,
    )
    now = demand.created_at or utc_now()
    forecast_cursor = demand.forecast_at or now
    created: list[DemandStageInstance] = []
    for item in stages:
        item_id = uuid.UUID(str(item["id"]))
        position = int(item.get("position", 0))
        is_current = str(item_id) == current_id
        if is_current:
            state = "current"
            entered_at = now
            forecast_at = demand.forecast_at
            if forecast_at is None and item.get("expectedDurationHours"):
                forecast_at = now + timedelta(hours=int(item["expectedDurationHours"]))
            forecast_cursor = forecast_at or forecast_cursor
        elif position < current_position:
            state = "completed"
            entered_at = None
            forecast_at = None
        else:
            state = "upcoming"
            entered_at = None
            expected_duration = item.get("expectedDurationHours")
            if expected_duration:
                forecast_cursor += timedelta(hours=int(expected_duration))
                forecast_at = forecast_cursor
            else:
                forecast_at = None
        resolved_assignee_id = resolve_stage_assignee(
            db,
            demand,
            default_assignee_id=item.get("defaultAssigneeId"),
            owner_role_id=item.get("ownerRoleId"),
            fallback_user_id=item.get("fallbackUserId"),
        )
        instance = DemandStageInstance(
            organization_id=demand.organization_id,
            demand_id=demand.id,
            workflow_version_id=version.id,
            workflow_stage_id=item_id,
            position=position,
            state=state,
            assignee_id=(
                demand.current_assignee_id
                if is_current and demand.current_assignee_id
                else resolved_assignee_id
            ),
            deadline_at=demand.deadline_at if is_current else None,
            forecast_at=forecast_at,
            entered_at=entered_at,
        )
        db.add(instance)
        created.append(instance)
    db.flush()
    return created


def rebalance_stage_deadlines(
    instances: list[DemandStageInstance],
    version: WorkflowVersion,
    demand_deadline: datetime | None,
    *,
    now: datetime | None = None,
) -> None:
    """Distribui o tempo restante proporcionalmente ao esforço padrão das etapas abertas."""
    if demand_deadline is None:
        return
    reference = now or utc_now()
    remaining = [item for item in instances if item.state in {"current", "upcoming"}]
    if not remaining:
        return
    snapshots = {str(item.get("id")): item for item in sorted_version_stages(version)}
    weights = [
        max(
            1, int(snapshots.get(str(item.workflow_stage_id), {}).get("expectedDurationHours") or 1)
        )
        for item in remaining
    ]
    total_weight = sum(weights)
    available_seconds = max(0.0, (demand_deadline - reference).total_seconds())
    elapsed_weight = 0
    changed_at = utc_now()
    for index, (instance, weight) in enumerate(zip(remaining, weights, strict=True)):
        elapsed_weight += weight
        stage_deadline = (
            demand_deadline
            if available_seconds <= 0 or index == len(remaining) - 1
            else reference + timedelta(seconds=available_seconds * elapsed_weight / total_weight)
        )
        if instance.deadline_at != stage_deadline or instance.forecast_at != stage_deadline:
            instance.deadline_at = stage_deadline
            instance.forecast_at = stage_deadline
            instance.revision += 1
            instance.updated_at = changed_at


def stage_risk(instance: DemandStageInstance, now: datetime | None = None) -> str:
    if instance.state in {"completed", "skipped"}:
        return "none"
    reference = now or utc_now()
    if instance.deadline_at and instance.deadline_at < reference:
        return "overdue"
    if (
        instance.deadline_at
        and instance.forecast_at
        and instance.forecast_at > instance.deadline_at
    ):
        return "at_risk"
    if instance.deadline_at or instance.forecast_at:
        return "on_track"
    return "unscheduled"


def move_stage_plan(
    instances: list[DemandStageInstance],
    from_stage_id: uuid.UUID | None,
    to_stage_id: uuid.UUID,
    *,
    action: str,
    moved_at: datetime,
) -> DemandStageInstance:
    target = next(
        (item for item in instances if item.workflow_stage_id == to_stage_id),
        None,
    )
    if target is None:
        raise ApiError(422, "stage_invalid", "A etapa selecionada não está no plano da demanda.")
    previous = next(
        (item for item in instances if item.workflow_stage_id == from_stage_id),
        None,
    )
    previous_position = previous.position if previous else target.position
    for item in instances:
        changed = False
        if item.id == target.id:
            item.state = "current"
            item.entered_at = moved_at
            item.left_at = None
            changed = True
        elif previous is None and item.position < target.position:
            item.state = "skipped"
            item.left_at = moved_at
            changed = True
        elif previous is None and item.position > target.position:
            item.state = "upcoming"
            item.left_at = None
            changed = True
        elif previous and item.id == previous.id:
            item.state = (
                "skipped"
                if action == "skip"
                else "completed"
                if target.position > previous.position
                else "upcoming"
            )
            item.left_at = moved_at
            changed = True
        elif (
            target.position > previous_position
            and previous_position < item.position < target.position
        ):
            item.state = "skipped"
            item.left_at = moved_at
            changed = True
        elif (
            target.position < previous_position
            and target.position < item.position <= previous_position
        ):
            item.state = "upcoming"
            item.left_at = None
            changed = True
        if changed:
            item.revision += 1
            item.updated_at = moved_at
    return target


def resolve_workflow_target(
    instances: list[DemandStageInstance],
    current_index: int,
    action: str,
    target_stage_id: uuid.UUID | None,
) -> tuple[str, int | None]:
    """Resolve uma movimentação sequencial ou direta sem perder a direção do fluxo."""
    if target_stage_id:
        target_index = next(
            (
                index
                for index, item in enumerate(instances)
                if item.workflow_stage_id == target_stage_id
            ),
            -1,
        )
        if target_index < 0:
            raise ApiError(
                422, "workflow_target_invalid", "A etapa escolhida não pertence ao fluxo."
            )
        if target_index == current_index:
            raise ApiError(422, "workflow_target_current", "A demanda já está nesta etapa.")
        expected_action = "return" if target_index < current_index else "advance"
        if action != expected_action:
            raise ApiError(
                422,
                "workflow_direction_invalid",
                "A direção da movimentação não corresponde à etapa escolhida.",
            )
        return expected_action, target_index
    if action == "return":
        target_index = current_index - 1
        if target_index < 0:
            raise ApiError(422, "workflow_start_reached", "A demanda já está na primeira etapa.")
        return action, target_index
    target_index = current_index + 1
    if target_index >= len(instances):
        if action == "advance":
            return action, None
        raise ApiError(422, "workflow_end_reached", "Não há próxima etapa neste workflow.")
    return action, target_index


def record_stage_visit_transition(
    db: Session,
    demand: Demand,
    *,
    actor_id: uuid.UUID,
    from_stage_id: uuid.UUID | None,
    to_stage_id: uuid.UUID | None,
    action: str,
    moved_at: datetime,
    reason: str | None = None,
    source: str = "workflow",
) -> None:
    """Fecha a visita atual e abre outra sem sobrescrever ciclos anteriores."""
    if not demand.workflow_version_id:
        return
    current = db.scalar(
        select(DemandStageVisit)
        .where(
            DemandStageVisit.demand_id == demand.id,
            DemandStageVisit.left_at.is_(None),
        )
        .order_by(DemandStageVisit.visit_number.desc())
        .limit(1)
    )
    if current:
        current.left_at = moved_at
        current.left_by = actor_id
        # Freeze the exit decision and its measured deadlines for future reports.
        # Old visits remain intact; legacy evidence is resolved at read time.
        stage = db.get(WorkflowStage, current.workflow_stage_id)
        version = db.get(WorkflowVersion, current.workflow_version_id)
        stage_snapshot = version_stage(version, current.workflow_stage_id) if version else None
        instance = db.scalar(
            select(DemandStageInstance).where(
                DemandStageInstance.demand_id == demand.id,
                DemandStageInstance.workflow_version_id == current.workflow_version_id,
                DemandStageInstance.workflow_stage_id == current.workflow_stage_id,
            )
        )
        current.acceptance_snapshot = {
            **(current.acceptance_snapshot or {}),
            "exitAction": action.upper(),
            "exitRecordedAt": moved_at.isoformat(),
            "exitStageId": str(to_stage_id) if to_stage_id else None,
            "ownerRoleId": (stage_snapshot or {}).get("ownerRoleId")
            or (str(stage.owner_role_id) if stage and stage.owner_role_id else None),
            "stageName": stage_snapshot.get("name")
            if stage_snapshot
            else stage.name
            if stage
            else None,
            "slaHours": stage_snapshot.get("slaHours")
            if stage_snapshot
            else stage.sla_hours
            if stage
            else None,
            "deadlineAt": instance.deadline_at.isoformat()
            if instance and instance.deadline_at
            else None,
            "demandDeadlineAt": demand.deadline_at.isoformat() if demand.deadline_at else None,
        }
        if reason and not current.reason:
            current.reason = reason
    if to_stage_id is None:
        return
    next_number = db.scalar(
        select(func.coalesce(func.max(DemandStageVisit.visit_number), 0) + 1).where(
            DemandStageVisit.demand_id == demand.id
        )
    )
    db.add(
        DemandStageVisit(
            organization_id=demand.organization_id,
            demand_id=demand.id,
            workflow_version_id=demand.workflow_version_id,
            workflow_stage_id=to_stage_id,
            visit_number=int(next_number or 1),
            action=action.upper(),
            assignee_id=demand.current_assignee_id,
            entered_by=actor_id,
            entered_at=moved_at,
            reason=reason,
            acceptance_snapshot={"fromStageId": str(from_stage_id) if from_stage_id else None},
            source=source,
        )
    )


def _demand_out_from_related(
    demand: Demand,
    *,
    company: Company | None,
    category: DemandCategory | None,
    assignee: UserProfile | None,
    creator: UserProfile | None,
    stage: WorkflowStage | None,
    workflow: Workflow | None,
    version: WorkflowVersion | None,
    cover_image_id: uuid.UUID | None,
) -> DemandOut:
    assert creator is not None
    stage_snapshot = version_stage(version, demand.current_stage_id)
    return DemandOut(
        id=demand.id,
        publicId=demand.public_id,
        title=demand.title,
        description=demand.description,
        primaryCompanyId=demand.primary_company_id,
        companyName=company.name if company else None,
        companyColor=company.color if company else None,
        categoryId=demand.category_id,
        categoryName=category.name if category else None,
        categoryColor=category.color if category else None,
        assigneeId=demand.current_assignee_id,
        assigneeName=assignee.full_name if assignee else None,
        assigneeAvatarUrl=(
            f"/api/v1/users/{assignee.id}/avatar?v={assignee.revision}"
            if assignee and assignee.avatar_path
            else None
        ),
        createdById=creator.id,
        createdByName=creator.full_name,
        stageId=demand.current_stage_id,
        stageName=str(stage_snapshot["name"]) if stage_snapshot else stage.name if stage else None,
        stageCode=str(stage_snapshot["code"]) if stage_snapshot else stage.code if stage else None,
        stageColor=str(stage_snapshot["color"])
        if stage_snapshot
        else stage.color
        if stage
        else None,
        stagePosition=(
            int(stage_snapshot["position"]) if stage_snapshot else stage.position if stage else None
        ),
        workflowId=demand.workflow_id,
        workflowName=workflow.name if workflow else None,
        workflowVersion=version.version if version else None,
        status=demand.status,
        priority=demand.priority,
        deadlineAt=demand.deadline_at,
        forecastAt=demand.forecast_at,
        expectedEffortMinutes=demand.expected_effort_minutes,
        coverImageUrl=(
            f"/api/v1/demands/{demand.id}/files/{cover_image_id}/preview"
            if cover_image_id
            else None
        ),
        revision=demand.revision,
        createdAt=demand.created_at,
    )


def demand_out(db: Session, demand: Demand) -> DemandOut:
    cover_image_id = cover_image_ids(db, {demand.id}).get(demand.id)
    return _demand_out_from_related(
        demand,
        company=db.get(Company, demand.primary_company_id) if demand.primary_company_id else None,
        category=db.get(DemandCategory, demand.category_id) if demand.category_id else None,
        assignee=(
            db.get(UserProfile, demand.current_assignee_id) if demand.current_assignee_id else None
        ),
        creator=db.get(UserProfile, demand.created_by),
        stage=db.get(WorkflowStage, demand.current_stage_id) if demand.current_stage_id else None,
        workflow=db.get(Workflow, demand.workflow_id) if demand.workflow_id else None,
        version=(
            db.get(WorkflowVersion, demand.workflow_version_id)
            if demand.workflow_version_id
            else None
        ),
        cover_image_id=cover_image_id,
    )


def cover_image_ids(db: Session, demand_ids: set[uuid.UUID]) -> dict[uuid.UUID, uuid.UUID]:
    """Retorna a capa escolhida ou, na ausência dela, a primeira imagem ativa."""
    if not demand_ids:
        return {}
    files = db.scalars(
        select(DemandFile)
        .where(
            DemandFile.demand_id.in_(demand_ids),
            DemandFile.deleted_at.is_(None),
            DemandFile.content_type.like("image/%"),
        )
        .order_by(DemandFile.is_cover.desc(), DemandFile.created_at.asc(), DemandFile.id.asc())
    )
    covers: dict[uuid.UUID, uuid.UUID] = {}
    for item in files:
        covers.setdefault(item.demand_id, item.id)
    return covers


def demands_out(db: Session, demands: list[Demand]) -> list[DemandOut]:
    """Serializa uma lista com buscas em lote, evitando consultas por card."""
    if not demands:
        return []

    company_ids = {item.primary_company_id for item in demands if item.primary_company_id}
    category_ids = {item.category_id for item in demands if item.category_id}
    user_ids = {
        value for item in demands for value in (item.current_assignee_id, item.created_by) if value
    }
    stage_ids = {item.current_stage_id for item in demands if item.current_stage_id}
    workflow_ids = {item.workflow_id for item in demands if item.workflow_id}
    version_ids = {item.workflow_version_id for item in demands if item.workflow_version_id}
    companies = {
        item.id: item for item in db.scalars(select(Company).where(Company.id.in_(company_ids)))
    }
    categories = {
        item.id: item
        for item in db.scalars(select(DemandCategory).where(DemandCategory.id.in_(category_ids)))
    }
    users = {
        item.id: item
        for item in db.scalars(select(UserProfile).where(UserProfile.id.in_(user_ids)))
    }
    stages = {
        item.id: item
        for item in db.scalars(select(WorkflowStage).where(WorkflowStage.id.in_(stage_ids)))
    }
    workflows = {
        item.id: item for item in db.scalars(select(Workflow).where(Workflow.id.in_(workflow_ids)))
    }
    versions = {
        item.id: item
        for item in db.scalars(select(WorkflowVersion).where(WorkflowVersion.id.in_(version_ids)))
    }
    covers = cover_image_ids(db, {item.id for item in demands})
    return [
        _demand_out_from_related(
            demand,
            company=(
                companies.get(demand.primary_company_id) if demand.primary_company_id else None
            ),
            category=categories.get(demand.category_id) if demand.category_id else None,
            assignee=(
                users.get(demand.current_assignee_id) if demand.current_assignee_id else None
            ),
            creator=users.get(demand.created_by),
            stage=stages.get(demand.current_stage_id) if demand.current_stage_id else None,
            workflow=workflows.get(demand.workflow_id) if demand.workflow_id else None,
            version=(
                versions.get(demand.workflow_version_id) if demand.workflow_version_id else None
            ),
            cover_image_id=covers.get(demand.id),
        )
        for demand in demands
    ]


def validate_references(
    db: Session,
    organization_id: uuid.UUID,
    *,
    company_id: uuid.UUID | None,
    category_id: uuid.UUID | None,
    assignee_id: uuid.UUID | None,
    stage_id: uuid.UUID | None,
    workflow_id: uuid.UUID | None,
) -> tuple[uuid.UUID, uuid.UUID | None]:
    if company_id and not db.scalar(
        select(Company.id).where(
            Company.id == company_id, Company.organization_id == organization_id, Company.active
        )
    ):
        raise ApiError(422, "company_invalid", "A empresa selecionada não está disponível.")
    if category_id and not db.scalar(
        select(DemandCategory.id).where(
            DemandCategory.id == category_id,
            DemandCategory.organization_id == organization_id,
            DemandCategory.active,
        )
    ):
        raise ApiError(422, "category_invalid", "A categoria selecionada não está disponível.")
    if assignee_id and not db.scalar(
        select(Membership.id).where(
            Membership.organization_id == organization_id,
            Membership.user_profile_id == assignee_id,
            Membership.status == MembershipStatus.ACTIVE,
        )
    ):
        raise ApiError(422, "assignee_invalid", "O responsável selecionado não está disponível.")
    resolved_workflow_id = workflow_id
    stage: WorkflowStage | None = None
    if stage_id:
        stage = db.scalar(
            select(WorkflowStage).where(
                WorkflowStage.id == stage_id,
                WorkflowStage.organization_id == organization_id,
                WorkflowStage.active.is_(True),
            )
        )
        if not stage:
            raise ApiError(422, "stage_invalid", "A etapa selecionada não está disponível.")
        if resolved_workflow_id and stage.workflow_id != resolved_workflow_id:
            raise ApiError(
                422, "stage_workflow_mismatch", "A etapa não pertence ao workflow selecionado."
            )
        resolved_workflow_id = stage.workflow_id
    if resolved_workflow_id and not db.scalar(
        select(Workflow.id).where(
            Workflow.id == resolved_workflow_id,
            Workflow.organization_id == organization_id,
            Workflow.active.is_(True),
            Workflow.lifecycle_state == "PUBLISHED",
        )
    ):
        raise ApiError(422, "workflow_invalid", "O workflow selecionado não está disponível.")
    if not resolved_workflow_id and category_id:
        resolved_workflow_id = db.scalar(
            select(DemandCategory.default_workflow_id).where(
                DemandCategory.id == category_id,
                DemandCategory.organization_id == organization_id,
            )
        )
    if not resolved_workflow_id:
        resolved_workflow_id = db.scalar(
            select(Workflow.id).where(
                Workflow.organization_id == organization_id,
                Workflow.is_default.is_(True),
                Workflow.active.is_(True),
                Workflow.lifecycle_state == "PUBLISHED",
            )
        )
    if not resolved_workflow_id:
        raise ApiError(422, "workflow_required", "Nenhum workflow ativo está disponível.")
    resolved_stage_id = stage.id if stage else None
    if not resolved_stage_id:
        resolved_stage_id = db.scalar(
            select(WorkflowStage.id)
            .where(
                WorkflowStage.organization_id == organization_id,
                WorkflowStage.workflow_id == resolved_workflow_id,
                WorkflowStage.active.is_(True),
            )
            .order_by(WorkflowStage.position)
            .limit(1)
        )
    return resolved_workflow_id, resolved_stage_id


@router.get("", response_model=list[DemandOut])
def list_demands(
    q: str | None = Query(default=None, max_length=300),
    principal: Principal = Depends(get_principal),
    db: Session = Depends(get_db),
) -> list[DemandOut]:
    require_permission(principal, "demands:read")
    assignee = aliased(UserProfile, name="demand_assignee")
    creator = aliased(UserProfile, name="demand_creator")
    cover_image_id = (
        select(DemandFile.id)
        .where(
            DemandFile.demand_id == Demand.id,
            DemandFile.deleted_at.is_(None),
            DemandFile.content_type.like("image/%"),
        )
        .order_by(
            DemandFile.is_cover.desc(),
            DemandFile.created_at.asc(),
            DemandFile.id.asc(),
        )
        .limit(1)
        .correlate(Demand)
        .scalar_subquery()
        .label("cover_image_id")
    )
    statement = (
        select(
            Demand,
            Company,
            DemandCategory,
            assignee,
            creator,
            WorkflowStage,
            Workflow,
            WorkflowVersion,
            cover_image_id,
        )
        .outerjoin(Company, Company.id == Demand.primary_company_id)
        .outerjoin(DemandCategory, DemandCategory.id == Demand.category_id)
        .outerjoin(assignee, assignee.id == Demand.current_assignee_id)
        .join(creator, creator.id == Demand.created_by)
        .outerjoin(WorkflowStage, WorkflowStage.id == Demand.current_stage_id)
        .outerjoin(Workflow, Workflow.id == Demand.workflow_id)
        .outerjoin(WorkflowVersion, WorkflowVersion.id == Demand.workflow_version_id)
        .where(
            Demand.organization_id == principal.membership.organization_id,
            Demand.deleted_at.is_(None),
            Demand.archived_at.is_(None),
            Demand.status != "COMPLETED",
        )
    )
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        statement = statement.where(
            or_(Demand.public_id.ilike(pattern), Demand.title.ilike(pattern))
        )
    # Todas as relações usadas pelos cards são resolvidas na mesma ida ao banco.
    # Isso é relevante em produção, onde cada round-trip ao PostgreSQL remoto
    # custa mais do que montar os objetos localmente.
    rows = db.execute(statement.order_by(Demand.updated_at.desc())).all()
    return [
        _demand_out_from_related(
            demand,
            company=company,
            category=category,
            assignee=assigned_profile,
            creator=created_profile,
            stage=stage,
            workflow=workflow,
            version=version,
            cover_image_id=cover_id,
        )
        for (
            demand,
            company,
            category,
            assigned_profile,
            created_profile,
            stage,
            workflow,
            version,
            cover_id,
        ) in rows
    ]


@router.post(
    "",
    response_model=DemandOut,
    status_code=201,
    dependencies=[Depends(require_csrf)],
)
def create_demand(
    payload: DemandCreate,
    principal: Principal = Depends(get_principal),
    db: Session = Depends(get_db),
) -> DemandOut:
    require_any_permission(principal, "demands:write", "demands:work")
    workflow_id, stage_id = validate_references(
        db,
        principal.membership.organization_id,
        company_id=payload.company_id,
        category_id=payload.category_id,
        assignee_id=payload.assignee_id,
        stage_id=payload.stage_id,
        workflow_id=payload.workflow_id,
    )
    stage = db.get(WorkflowStage, stage_id) if stage_id else None
    resolved_assignee_id = payload.assignee_id or (stage.default_assignee_id if stage else None)
    demand = create_demand_record(
        db,
        principal,
        title=payload.title,
        description=payload.description,
        company_id=payload.company_id,
        category_id=payload.category_id,
        priority=payload.priority,
        deadline_at=payload.deadline_at,
        assignee_id=resolved_assignee_id,
        stage_id=stage_id,
        workflow_id=workflow_id,
    )
    version = db.get(WorkflowVersion, demand.workflow_version_id)
    db.add(
        DemandUpdate(
            demand_id=demand.id,
            created_by=principal.profile.id,
            kind="DEMAND_CREATED",
            summary="Demanda criada.",
            payload={
                "publicId": demand.public_id,
                "source": demand.source,
                "workflowId": str(demand.workflow_id),
                "workflowVersion": version.version if version else None,
                "stageId": str(stage_id) if stage_id else None,
            },
        )
    )
    db.add(
        AuditEvent(
            organization_id=principal.membership.organization_id,
            actor_user_id=principal.profile.id,
            event_type="DEMAND_CREATED",
            metadata_json={"demandId": str(demand.id), "publicId": demand.public_id},
        )
    )
    db.commit()
    db.refresh(demand)
    return demand_out(db, demand)


def demand_revision_snapshot(demand: Demand) -> dict[str, Any]:
    fields = (
        "id",
        "organization_id",
        "public_id",
        "title",
        "description",
        "primary_company_id",
        "category_id",
        "current_assignee_id",
        "requester_id",
        "technical_specialist_id",
        "current_stage_id",
        "workflow_id",
        "workflow_version_id",
        "briefing_template_version_id",
        "category_template_binding_id",
        "status",
        "operational_state",
        "approval_risk",
        "priority",
        "deadline_at",
        "forecast_at",
        "expected_effort_minutes",
        "source",
        "revision",
        "archived_at",
        "deleted_at",
        "created_by",
        "created_at",
        "updated_at",
    )
    return {field: jsonable_encoder(getattr(demand, field)) for field in fields}


def _remove_demand(
    db: Session,
    principal: Principal,
    demand_id: uuid.UUID,
    payload: DemandRemovalInput,
    *,
    operation: str,
) -> dict[str, Any]:
    demand = db.scalar(
        select(Demand)
        .where(
            Demand.id == demand_id,
            Demand.organization_id == principal.membership.organization_id,
            Demand.deleted_at.is_(None),
        )
        .with_for_update()
    )
    if demand is None:
        raise ApiError(404, "demand_not_found", "Demanda não encontrada.")
    if demand.revision != payload.expected_revision:
        raise ApiError(409, "revision_conflict", "A demanda foi alterada. Atualize a tela.")
    if operation == "ARCHIVE" and demand.archived_at is not None:
        raise ApiError(409, "demand_already_archived", "Esta demanda já está arquivada.")
    active_timer = db.scalar(
        select(TimeEntry.id).where(
            TimeEntry.organization_id == demand.organization_id,
            TimeEntry.demand_id == demand.id,
            TimeEntry.state.in_(["RUNNING", "PAUSED"]),
            TimeEntry.deleted_at.is_(None),
        )
    )
    if active_timer:
        raise ApiError(
            409,
            "demand_timer_active",
            "Encerre o timer ativo antes de arquivar ou excluir esta demanda.",
        )
    previous_revision = demand.revision
    db.add(
        DemandRevision(
            organization_id=demand.organization_id,
            demand_id=demand.id,
            revision=previous_revision,
            operation=operation,
            snapshot=demand_revision_snapshot(demand),
        )
    )
    now = utc_now()
    demand.archived_at = now
    if operation == "DELETE":
        demand.deleted_at = now
    demand.revision += 1
    demand.updated_at = now
    summary = "Demanda arquivada." if operation == "ARCHIVE" else "Demanda enviada à lixeira."
    db.add(
        DemandUpdate(
            demand_id=demand.id,
            created_by=principal.profile.id,
            kind=f"DEMAND_{operation}D",
            summary=summary,
            payload={"previousRevision": previous_revision},
        )
    )
    db.add(
        AuditEvent(
            organization_id=demand.organization_id,
            actor_user_id=principal.profile.id,
            event_type=f"DEMAND_{operation}D",
            source="interface",
            metadata_json={"demandId": str(demand.id), "publicId": demand.public_id},
        )
    )
    db.commit()
    return {
        "id": str(demand.id),
        "archived": True,
        "deleted": operation == "DELETE",
        "revision": demand.revision,
    }


@router.post("/{demand_id}/archive", dependencies=[Depends(require_csrf)])
def archive_demand(
    demand_id: uuid.UUID,
    payload: DemandRemovalInput,
    principal: Principal = Depends(get_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    require_any_permission(principal, "demands:write", "demands:work")
    return _remove_demand(db, principal, demand_id, payload, operation="ARCHIVE")


@router.delete("/{demand_id}", dependencies=[Depends(require_csrf)])
def delete_demand(
    demand_id: uuid.UUID,
    expected_revision: int = Query(alias="expectedRevision", ge=1),
    principal: Principal = Depends(get_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    require_permission(principal, "demands:write")
    return _remove_demand(
        db,
        principal,
        demand_id,
        DemandRemovalInput(expectedRevision=expected_revision),
        operation="DELETE",
    )


@router.get("/{demand_id}", response_model=DemandOut)
def get_demand(
    demand_id: uuid.UUID,
    principal: Principal = Depends(get_principal),
    db: Session = Depends(get_db),
) -> DemandOut:
    require_permission(principal, "demands:read")
    demand = db.scalar(
        select(Demand).where(
            Demand.id == demand_id,
            Demand.organization_id == principal.membership.organization_id,
            Demand.deleted_at.is_(None),
        )
    )
    if not demand:
        raise ApiError(404, "demand_not_found", "Demanda não encontrada.")
    return demand_out(db, demand)


@router.put(
    "/{demand_id}",
    response_model=DemandOut,
    dependencies=[Depends(require_csrf)],
)
def update_demand(
    demand_id: uuid.UUID,
    payload: DemandEdit,
    principal: Principal = Depends(get_principal),
    db: Session = Depends(get_db),
) -> DemandOut:
    require_any_permission(principal, "demands:write", "demands:work")
    demand = db.scalar(
        select(Demand)
        .where(
            Demand.id == demand_id,
            Demand.organization_id == principal.membership.organization_id,
            Demand.deleted_at.is_(None),
        )
        .with_for_update()
    )
    if not demand:
        raise ApiError(404, "demand_not_found", "Demanda não encontrada.")
    if demand.revision != payload.expected_revision:
        raise ApiError(409, "revision_conflict", "A demanda foi alterada. Atualize a tela.")
    current_version = (
        db.get(WorkflowVersion, demand.workflow_version_id) if demand.workflow_version_id else None
    )
    keep_version = (
        payload.workflow_id == demand.workflow_id
        and version_stage(current_version, payload.stage_id) is not None
    )
    if keep_version:
        workflow_id, _ = validate_references(
            db,
            principal.membership.organization_id,
            company_id=payload.company_id,
            category_id=payload.category_id,
            assignee_id=payload.assignee_id,
            stage_id=None,
            workflow_id=demand.workflow_id,
        )
        stage_id = payload.stage_id
        target_version = current_version
    else:
        workflow_id, stage_id = validate_references(
            db,
            principal.membership.organization_id,
            company_id=payload.company_id,
            category_id=payload.category_id,
            assignee_id=payload.assignee_id,
            stage_id=payload.stage_id,
            workflow_id=payload.workflow_id,
        )
        target_version = ensure_workflow_version(
            db,
            principal.membership.organization_id,
            workflow_id,
            principal.profile.id,
        )
    before = {
        "title": demand.title,
        "status": demand.status,
        "priority": demand.priority,
        "stageId": str(demand.current_stage_id) if demand.current_stage_id else None,
        "workflowId": str(demand.workflow_id) if demand.workflow_id else None,
        "revision": demand.revision,
    }
    warnings = []
    if (
        payload.description
        and payload.description != demand.description
        and len(payload.description) > 5000
    ):
        warnings.append(
            {
                "code": "description_long",
                "field": "description",
                "message": "A descrição excede 5.000 caracteres. Resuma o conteúdo ou confirme a ciência de manter o texto extenso.",
            }
        )
    if (
        payload.deadline_at
        and payload.deadline_at != demand.deadline_at
        and payload.deadline_at < utc_now()
    ):
        warnings.append(
            {
                "code": "deadline_past",
                "field": "deadlineAt",
                "message": "O prazo escolhido já passou. Ajuste a data ou confirme que deseja manter a demanda em atraso.",
            }
        )
    confirm_warnings(
        db, principal, demand, warnings, payload.acknowledged_warnings, action="edit_demand"
    )
    previous_assignee_id = demand.current_assignee_id
    demand.title = " ".join(payload.title.split())
    demand.description = payload.description
    demand.primary_company_id = payload.company_id
    demand.category_id = payload.category_id
    demand.priority = payload.priority
    set_demand_status(db, demand, payload.status, actor_id=principal.profile.id, source="interface")
    demand.deadline_at = payload.deadline_at
    previous_stage_id = demand.current_stage_id
    target_stage = db.get(WorkflowStage, stage_id) if stage_id else None
    target_stage_snapshot = version_stage(target_version, stage_id)
    demand.current_assignee_id = payload.assignee_id
    demand.current_stage_id = stage_id
    demand.workflow_id = workflow_id
    if target_version:
        demand.workflow_version_id = target_version.id
    if target_stage_snapshot and previous_stage_id != stage_id:
        apply_stage_snapshot_defaults(
            demand,
            target_stage_snapshot,
            db=db,
            apply_assignee=payload.assignee_id is None,
        )
    elif target_stage and previous_stage_id != stage_id:
        apply_stage_defaults(
            demand,
            target_stage,
            db=db,
            apply_assignee=payload.assignee_id is None,
        )
    if target_version:
        stage_instances = ensure_demand_stage_instances(db, demand, target_version)
        if previous_stage_id != stage_id and stage_id:
            stage_moved_at = utc_now()
            target_instance = move_stage_plan(
                stage_instances,
                previous_stage_id
                if current_version and current_version.id == target_version.id
                else None,
                stage_id,
                action="manual",
                moved_at=stage_moved_at,
            )
            target_instance.assignee_id = demand.current_assignee_id
            target_instance.forecast_at = demand.forecast_at
            record_stage_visit_transition(
                db,
                demand,
                actor_id=principal.profile.id,
                from_stage_id=previous_stage_id,
                to_stage_id=stage_id,
                action="MANUAL",
                moved_at=stage_moved_at,
                source="demand_edit",
            )
        elif (
            stage_id
            and previous_assignee_id != demand.current_assignee_id
            and demand.status != "COMPLETED"
        ):
            current_instance = next(
                (i for i in stage_instances if i.workflow_stage_id == stage_id), None
            )
            if current_instance:
                current_instance.assignee_id = demand.current_assignee_id
                current_instance.revision += 1
            record_stage_visit_transition(
                db,
                demand,
                actor_id=principal.profile.id,
                from_stage_id=stage_id,
                to_stage_id=stage_id,
                action="REASSIGN",
                moved_at=utc_now(),
                source="demand_edit",
            )
        rebalance_stage_deadlines(stage_instances, target_version, demand.deadline_at)
    demand.revision += 1
    demand.updated_at = utc_now()
    db.add(
        DemandUpdate(
            demand_id=demand.id,
            created_by=principal.profile.id,
            kind="DEMAND_UPDATED",
            summary=(
                f"Dados atualizados e etapa alterada para {target_stage_snapshot['name']}."
                if target_stage_snapshot and previous_stage_id != stage_id
                else f"Dados atualizados e etapa alterada para {target_stage.name}."
                if target_stage and previous_stage_id != stage_id
                else "Dados gerais da demanda atualizados."
            ),
            payload={
                "before": before,
                "after": {
                    "title": demand.title,
                    "status": demand.status,
                    "priority": demand.priority,
                    "stageId": str(stage_id) if stage_id else None,
                    "workflowId": str(workflow_id),
                    "workflowVersion": target_version.version if target_version else None,
                    "revision": demand.revision,
                },
            },
        )
    )
    db.add(
        AuditEvent(
            organization_id=principal.membership.organization_id,
            actor_user_id=principal.profile.id,
            event_type="DEMAND_UPDATED",
            metadata_json={
                "demandId": str(demand.id),
                "before": before,
                "after": {
                    "title": demand.title,
                    "status": demand.status,
                    "priority": demand.priority,
                    "revision": demand.revision,
                },
            },
        )
    )
    db.commit()
    db.refresh(demand)
    return demand_out(db, demand)


@router.patch(
    "/{demand_id}/assignee",
    response_model=DemandOut,
    dependencies=[Depends(require_csrf)],
)
def update_demand_assignee(
    demand_id: uuid.UUID,
    payload: DemandAssigneeUpdate,
    principal: Principal = Depends(get_principal),
    db: Session = Depends(get_db),
) -> DemandOut:
    """Redistribui a etapa atual sem recalcular os prazos da demanda."""
    require_any_permission(principal, "demands:write", "demands:work")
    demand = db.scalar(
        select(Demand)
        .where(
            Demand.id == demand_id,
            Demand.organization_id == principal.membership.organization_id,
            Demand.deleted_at.is_(None),
        )
        .with_for_update()
    )
    if not demand:
        raise ApiError(404, "demand_not_found", "Demanda não encontrada.")
    if demand.revision != payload.expected_revision:
        raise ApiError(409, "revision_conflict", "A demanda foi alterada. Atualize a tela.")
    if payload.assignee_id and not db.scalar(
        select(Membership.id).where(
            Membership.organization_id == principal.membership.organization_id,
            Membership.user_profile_id == payload.assignee_id,
            Membership.status == MembershipStatus.ACTIVE,
        )
    ):
        raise ApiError(422, "assignee_invalid", "O responsável selecionado não está disponível.")

    previous_assignee_id = demand.current_assignee_id
    if previous_assignee_id == payload.assignee_id:
        return demand_out(db, demand)

    previous_assignee = db.get(UserProfile, previous_assignee_id) if previous_assignee_id else None
    next_assignee = db.get(UserProfile, payload.assignee_id) if payload.assignee_id else None
    changed_at = utc_now()
    demand.current_assignee_id = payload.assignee_id
    demand.revision += 1
    demand.updated_at = changed_at

    if demand.workflow_version_id and demand.current_stage_id:
        current_instance = db.scalar(
            select(DemandStageInstance)
            .where(
                DemandStageInstance.demand_id == demand.id,
                DemandStageInstance.workflow_version_id == demand.workflow_version_id,
                DemandStageInstance.workflow_stage_id == demand.current_stage_id,
            )
            .with_for_update()
        )
        if current_instance:
            current_instance.assignee_id = payload.assignee_id
            current_instance.revision += 1
            current_instance.updated_at = changed_at
        record_stage_visit_transition(
            db,
            demand,
            actor_id=principal.profile.id,
            from_stage_id=demand.current_stage_id,
            to_stage_id=demand.current_stage_id,
            action="REASSIGN",
            moved_at=changed_at,
            reason="Responsável da etapa atual redistribuído.",
            source="assignee_change",
        )

    deadline_preserved = demand.deadline_at.isoformat() if demand.deadline_at else None
    change_payload = {
        "stageId": str(demand.current_stage_id) if demand.current_stage_id else None,
        "previousAssigneeId": str(previous_assignee_id) if previous_assignee_id else None,
        "previousAssigneeName": previous_assignee.full_name if previous_assignee else None,
        "assigneeId": str(payload.assignee_id) if payload.assignee_id else None,
        "assigneeName": next_assignee.full_name if next_assignee else None,
        "deadlinePreserved": deadline_preserved,
    }
    db.add(
        DemandUpdate(
            demand_id=demand.id,
            created_by=principal.profile.id,
            kind="ASSIGNEE_CHANGED",
            summary=(
                f"Responsável da etapa alterado para {next_assignee.full_name}."
                if next_assignee
                else "Responsável da etapa removido."
            ),
            payload=change_payload,
        )
    )
    db.add(
        AuditEvent(
            organization_id=principal.membership.organization_id,
            actor_user_id=principal.profile.id,
            event_type="DEMAND_ASSIGNEE_CHANGED",
            source="interface",
            metadata_json={"demandId": str(demand.id), **change_payload},
        )
    )
    db.commit()
    db.refresh(demand)
    return demand_out(db, demand)


@router.patch(
    "/{demand_id}/stage",
    response_model=DemandOut,
    dependencies=[Depends(require_csrf)],
)
def move_demand_stage(
    demand_id: uuid.UUID,
    payload: DemandStageUpdate,
    principal: Principal = Depends(get_principal),
    db: Session = Depends(get_db),
) -> DemandOut:
    require_any_permission(principal, "demands:write", "demands:work")
    demand = db.scalar(
        select(Demand)
        .where(
            Demand.id == demand_id,
            Demand.organization_id == principal.membership.organization_id,
            Demand.deleted_at.is_(None),
        )
        .with_for_update()
    )
    if not demand:
        raise ApiError(404, "demand_not_found", "Demanda não encontrada.")
    if demand.revision != payload.expected_revision:
        raise ApiError(409, "revision_conflict", "A demanda foi alterada. Atualize a tela.")
    version = (
        db.get(WorkflowVersion, demand.workflow_version_id) if demand.workflow_version_id else None
    )
    stage_snapshot = version_stage(version, payload.stage_id)
    stage = db.get(WorkflowStage, payload.stage_id)
    if (
        not stage_snapshot
        or not stage
        or stage.organization_id != principal.membership.organization_id
        or stage.workflow_id != demand.workflow_id
    ):
        raise ApiError(422, "stage_invalid", "A etapa selecionada não está disponível.")
    assert version is not None
    stage_instances = ensure_demand_stage_instances(db, demand, version)
    current_instance = next(
        (item for item in stage_instances if item.workflow_stage_id == demand.current_stage_id),
        None,
    )
    target_instance = next(
        (item for item in stage_instances if item.workflow_stage_id == stage.id),
        None,
    )
    if target_instance is None:
        raise ApiError(422, "stage_invalid", "A etapa selecionada não está no plano da demanda.")
    validate_stage_handoff(
        db,
        demand,
        require_checklist=bool(
            current_instance and target_instance.position > current_instance.position
        ),
        principal=principal,
        acknowledged=payload.acknowledged_warnings,
    )
    previous_stage_id = demand.current_stage_id
    moved_at = utc_now()
    demand.current_stage_id = stage.id
    apply_stage_snapshot_defaults(demand, stage_snapshot, db=db)
    target_instance = move_stage_plan(
        stage_instances,
        previous_stage_id,
        stage.id,
        action="manual",
        moved_at=moved_at,
    )
    target_instance.assignee_id = demand.current_assignee_id
    target_instance.forecast_at = demand.forecast_at
    record_stage_visit_transition(
        db,
        demand,
        actor_id=principal.profile.id,
        from_stage_id=previous_stage_id,
        to_stage_id=stage.id,
        action="MANUAL",
        moved_at=moved_at,
        source="stage_patch",
    )
    demand.revision += 1
    demand.updated_at = utc_now()
    db.add(
        DemandUpdate(
            demand_id=demand.id,
            created_by=principal.profile.id,
            kind="STAGE_CHANGED",
            summary=f"Etapa alterada para {stage_snapshot['name']}.",
            payload={
                "fromStageId": str(previous_stage_id) if previous_stage_id else None,
                "toStageId": str(stage.id),
                "toStageName": str(stage_snapshot["name"]),
                "assigneeId": (
                    str(demand.current_assignee_id) if demand.current_assignee_id else None
                ),
                "forecastAt": demand.forecast_at.isoformat() if demand.forecast_at else None,
            },
        )
    )
    db.add(
        AuditEvent(
            organization_id=principal.membership.organization_id,
            actor_user_id=principal.profile.id,
            event_type="DEMAND_STAGE_CHANGED",
            metadata_json={
                "demandId": str(demand.id),
                "fromStageId": str(previous_stage_id) if previous_stage_id else None,
                "toStageId": str(stage.id),
                "assigneeId": (
                    str(demand.current_assignee_id) if demand.current_assignee_id else None
                ),
                "forecastAt": demand.forecast_at.isoformat() if demand.forecast_at else None,
            },
        )
    )
    db.commit()
    db.refresh(demand)
    return demand_out(db, demand)


def validate_stage_handoff(
    db: Session,
    demand: Demand,
    *,
    require_checklist: bool,
    principal: Principal | None = None,
    acknowledged: list[str] | None = None,
) -> None:
    active_timer = db.scalar(
        select(TimeEntry.id).where(
            TimeEntry.demand_id == demand.id,
            TimeEntry.deleted_at.is_(None),
            TimeEntry.state.in_(("RUNNING", "PAUSED")),
        )
    )
    if active_timer:
        raise ApiError(
            409,
            "active_timer_requires_closure",
            "Finalize o timer aberto nesta demanda antes de mudar de etapa.",
        )
    if not require_checklist or not demand.current_stage_id:
        return
    required_ids = list(
        db.scalars(
            select(ChecklistTemplateItem.id).where(
                ChecklistTemplateItem.workflow_stage_id == demand.current_stage_id,
                ChecklistTemplateItem.active.is_(True),
                ChecklistTemplateItem.required.is_(True),
            )
        )
    )
    if not required_ids:
        return
    completed_ids = set(
        db.scalars(
            select(DemandChecklistItem.template_item_id).where(
                DemandChecklistItem.demand_id == demand.id,
                DemandChecklistItem.template_item_id.in_(required_ids),
                DemandChecklistItem.completed.is_(True),
            )
        )
    )
    missing = len(set(required_ids) - completed_ids)
    if missing:
        pending = set(required_ids) - completed_ids
        titles = (
            {
                identifier: title
                for identifier, title in db.execute(
                    select(ChecklistTemplateItem.id, ChecklistTemplateItem.title).where(
                        ChecklistTemplateItem.id.in_(pending)
                    )
                ).all()
            }
            if principal is not None
            else {}
        )
        warnings = [
            {
                "code": f"checklist:{item}",
                "field": "checklist",
                "message": f"Checklist pendente: {titles.get(item, 'item obrigatório')}. Conclua-o ou registre ciência para avançar.",
            }
            for item in sorted(pending)
        ]
        if principal is not None:
            confirm_warnings(
                db, principal, demand, warnings, acknowledged or [], action="stage_handoff"
            )
        else:
            raise ApiError(
                409,
                "required_checklist_incomplete",
                f"Conclua {missing} item(ns) obrigatório(s) do checklist antes de avançar.",
                {"fieldErrors": warnings},
            )


@router.post(
    "/{demand_id}/workflow-actions",
    response_model=DemandOut,
    dependencies=[Depends(require_csrf)],
)
def apply_workflow_action(
    demand_id: uuid.UUID,
    payload: DemandWorkflowAction,
    principal: Principal = Depends(get_principal),
    db: Session = Depends(get_db),
) -> DemandOut:
    require_any_permission(principal, "demands:write", "demands:work")
    demand = db.scalar(
        select(Demand)
        .where(
            Demand.id == demand_id,
            Demand.organization_id == principal.membership.organization_id,
            Demand.deleted_at.is_(None),
        )
        .with_for_update()
    )
    if not demand:
        raise ApiError(404, "demand_not_found", "Demanda não encontrada.")
    if demand.revision != payload.expected_revision:
        raise ApiError(409, "revision_conflict", "A demanda foi alterada. Atualize a tela.")
    version = (
        db.get(WorkflowVersion, demand.workflow_version_id) if demand.workflow_version_id else None
    )
    if not version:
        raise ApiError(
            409, "workflow_version_missing", "O fluxo desta demanda precisa ser revisado."
        )
    instances = ensure_demand_stage_instances(db, demand, version)
    current_index = next(
        (
            index
            for index, item in enumerate(instances)
            if item.workflow_stage_id == demand.current_stage_id
        ),
        -1,
    )
    if current_index < 0:
        raise ApiError(409, "current_stage_missing", "A etapa atual não está no plano da demanda.")
    effective_action, target_index = resolve_workflow_target(
        instances,
        current_index,
        payload.action,
        payload.target_stage_id,
    )
    return_comment = (payload.comment or "").strip()
    if effective_action == "return" and len(return_comment) < 3:
        confirm_warnings(
            db,
            principal,
            demand,
            [
                {
                    "code": "return_reason_missing",
                    "field": "comment",
                    "message": "Falta a justificativa do retorno. Explique o que precisa ser corrigido ou confirme a ciência de retornar sem detalhes.",
                }
            ],
            payload.acknowledged_warnings,
            action="return_without_reason",
        )
        return_comment = "Retorno sem justificativa detalhada, com ciência registrada pela pessoa que realizou a alteração."
    validate_stage_handoff(
        db,
        demand,
        require_checklist=effective_action == "advance",
        principal=principal,
        acknowledged=payload.acknowledged_warnings,
    )
    now = utc_now()
    current = instances[current_index]
    action_labels = {"advance": "avançada", "return": "retornada", "skip": "pulada"}
    if effective_action == "advance" and target_index is None:
        current.state = "completed"
        current.left_at = now
        current.revision += 1
        current.updated_at = now
        set_demand_status(db, demand, "COMPLETED", actor_id=principal.profile.id, source="workflow")
        event_kind = "DEMAND_COMPLETED"
        summary = "Demanda concluída após a última etapa do workflow."
        target: DemandStageInstance | None = None
    else:
        assert target_index is not None
        target = move_stage_plan(
            instances,
            current.workflow_stage_id,
            instances[target_index].workflow_stage_id,
            action=effective_action,
            moved_at=now,
        )
        demand.current_stage_id = target.workflow_stage_id
        demand.current_assignee_id = target.assignee_id
        demand.forecast_at = target.forecast_at
        if demand.status in {"WAITING_EXECUTION", "COMPLETED"}:
            set_demand_status(
                db, demand, "IN_PROGRESS", actor_id=principal.profile.id, source="workflow"
            )
        target_snapshot = version_stage(version, target.workflow_stage_id)
        target_name = (
            str(target_snapshot.get("name", "nova etapa")) if target_snapshot else "nova etapa"
        )
        event_kind = f"WORKFLOW_{effective_action.upper()}"
        summary = f"Demanda {action_labels[effective_action]} para {target_name}."
        if effective_action == "return":
            db.add(
                Comment(
                    demand_id=demand.id,
                    author_id=principal.profile.id,
                    content=f"↩ Retorno para {target_name}: {return_comment}",
                )
            )
    record_stage_visit_transition(
        db,
        demand,
        actor_id=principal.profile.id,
        from_stage_id=current.workflow_stage_id,
        to_stage_id=target.workflow_stage_id if target else None,
        action="COMPLETE" if target is None else effective_action,
        moved_at=now,
        reason=return_comment or None,
    )
    rebalance_stage_deadlines(instances, version, demand.deadline_at, now=now)
    demand.revision += 1
    demand.updated_at = now
    event_payload: dict[str, object] = {
        "action": effective_action,
        "fromStageId": str(current.workflow_stage_id),
        "toStageId": str(target.workflow_stage_id) if target else None,
        "workflowVersion": version.version,
        "comment": return_comment if effective_action == "return" else None,
    }
    db.add(
        DemandUpdate(
            demand_id=demand.id,
            created_by=principal.profile.id,
            kind=event_kind,
            summary=summary,
            payload=event_payload,
        )
    )
    db.add(
        AuditEvent(
            organization_id=demand.organization_id,
            actor_user_id=principal.profile.id,
            event_type=event_kind,
            metadata_json={"demandId": str(demand.id), **event_payload},
        )
    )
    db.commit()
    db.refresh(demand)
    return demand_out(db, demand)


@router.patch(
    "/{demand_id}/timeline/{stage_id}",
    response_model=DemandOut,
    dependencies=[Depends(require_csrf)],
)
def update_stage_schedule(
    demand_id: uuid.UUID,
    stage_id: uuid.UUID,
    payload: DemandStageScheduleUpdate,
    principal: Principal = Depends(get_principal),
    db: Session = Depends(get_db),
) -> DemandOut:
    require_any_permission(principal, "demands:write", "demands:work")
    demand = db.scalar(
        select(Demand)
        .where(
            Demand.id == demand_id,
            Demand.organization_id == principal.membership.organization_id,
            Demand.deleted_at.is_(None),
        )
        .with_for_update()
    )
    if not demand:
        raise ApiError(404, "demand_not_found", "Demanda não encontrada.")
    if demand.revision != payload.expected_revision:
        raise ApiError(409, "revision_conflict", "A demanda foi alterada. Atualize a tela.")
    instance = db.scalar(
        select(DemandStageInstance)
        .where(
            DemandStageInstance.demand_id == demand.id,
            DemandStageInstance.workflow_version_id == demand.workflow_version_id,
            DemandStageInstance.workflow_stage_id == stage_id,
        )
        .with_for_update()
    )
    if not instance:
        raise ApiError(404, "stage_plan_not_found", "A etapa não está no plano desta demanda.")
    previous_deadline = instance.deadline_at
    warnings = []
    if payload.deadline_at and demand.deadline_at and payload.deadline_at > demand.deadline_at:
        warnings.append(
            {
                "code": "stage_after_final",
                "field": "deadlineAt",
                "message": "A entrega desta etapa fica depois do prazo final da demanda. Ajuste as datas ou registre ciência.",
            }
        )
    confirm_warnings(
        db, principal, demand, warnings, payload.acknowledged_warnings, action="stage_schedule"
    )
    previous_forecast = instance.forecast_at
    now = utc_now()
    instance.deadline_at = payload.deadline_at
    instance.forecast_at = payload.forecast_at
    instance.revision += 1
    instance.updated_at = now
    if instance.state == "current":
        demand.forecast_at = payload.forecast_at
    demand.revision += 1
    demand.updated_at = now
    event_payload = {
        "stageId": str(stage_id),
        "deadlineAt": payload.deadline_at.isoformat() if payload.deadline_at else None,
        "forecastAt": payload.forecast_at.isoformat() if payload.forecast_at else None,
        "previousDeadlineAt": previous_deadline.isoformat() if previous_deadline else None,
        "previousForecastAt": previous_forecast.isoformat() if previous_forecast else None,
    }
    db.add(
        DemandUpdate(
            demand_id=demand.id,
            created_by=principal.profile.id,
            kind="STAGE_SCHEDULE_UPDATED",
            summary="Prazo e previsão da etapa atualizados.",
            payload=event_payload,
        )
    )
    db.add(
        AuditEvent(
            organization_id=demand.organization_id,
            actor_user_id=principal.profile.id,
            event_type="DEMAND_STAGE_SCHEDULE_UPDATED",
            metadata_json={"demandId": str(demand.id), **event_payload},
        )
    )
    db.commit()
    db.refresh(demand)
    return demand_out(db, demand)


@router.get("/{demand_id}/timeline", response_model=DemandTimelineOut)
def get_demand_timeline(
    demand_id: uuid.UUID,
    principal: Principal = Depends(get_principal),
    db: Session = Depends(get_db),
) -> DemandTimelineOut:
    require_permission(principal, "demands:read")
    demand = db.scalar(
        select(Demand).where(
            Demand.id == demand_id,
            Demand.organization_id == principal.membership.organization_id,
            Demand.deleted_at.is_(None),
        )
    )
    if not demand:
        raise ApiError(404, "demand_not_found", "Demanda não encontrada.")
    version = (
        db.get(WorkflowVersion, demand.workflow_version_id) if demand.workflow_version_id else None
    )
    workflow = db.get(Workflow, demand.workflow_id) if demand.workflow_id else None
    if not version or not workflow:
        raise ApiError(
            409, "workflow_version_missing", "O fluxo desta demanda precisa ser revisado."
        )

    stages = sorted_version_stages(version)
    stage_instances = list(
        db.execute(
            select(DemandStageInstance)
            .where(
                DemandStageInstance.demand_id == demand.id,
                DemandStageInstance.workflow_version_id == version.id,
            )
            .order_by(DemandStageInstance.position)
        ).scalars()
    )
    if (
        stage_instances
        and demand.deadline_at
        and any(
            item.deadline_at is None or item.deadline_at > demand.deadline_at
            for item in stage_instances
            if item.state in {"current", "upcoming"}
        )
    ):
        rebalance_stage_deadlines(stage_instances, version, demand.deadline_at)
        db.commit()
    if stage_instances:
        snapshots = {str(item.get("id")): item for item in stages}
        persisted_timeline: list[DemandTimelineStageOut] = []
        for instance in stage_instances:
            snapshot = snapshots.get(str(instance.workflow_stage_id), {})
            assignee = db.get(UserProfile, instance.assignee_id) if instance.assignee_id else None
            persisted_timeline.append(
                DemandTimelineStageOut(
                    id=instance.workflow_stage_id,
                    name=str(snapshot.get("name", "Etapa")),
                    code=str(snapshot.get("code", "ETAPA")),
                    color=str(snapshot.get("color", "#94A3B8")),
                    position=instance.position,
                    state=instance.state,
                    enteredAt=instance.entered_at,
                    leftAt=instance.left_at,
                    deadlineAt=instance.deadline_at,
                    forecastAt=instance.forecast_at,
                    risk=stage_risk(instance),
                    revision=instance.revision,
                    expectedDurationHours=(
                        int(snapshot["expectedDurationHours"])
                        if snapshot.get("expectedDurationHours")
                        else None
                    ),
                    assigneeId=instance.assignee_id,
                    assigneeName=assignee.full_name if assignee else None,
                    assigneeAvatarUrl=(
                        f"/api/v1/users/{assignee.id}/avatar?v={assignee.revision}"
                        if assignee and assignee.avatar_path
                        else None
                    ),
                )
            )
        return DemandTimelineOut(
            workflowId=workflow.id,
            workflowName=workflow.name,
            version=version.version,
            stages=persisted_timeline,
        )

    updates = list(
        db.scalars(
            select(DemandUpdate)
            .where(DemandUpdate.demand_id == demand.id)
            .order_by(DemandUpdate.created_at)
        )
    )
    entered_at: dict[str, datetime] = {}
    left_at: dict[str, datetime] = {}
    visited: set[str] = set()
    for update in updates:
        from_stage_id: object | None = None
        to_stage_id: object | None = None
        if update.kind == "DEMAND_CREATED":
            to_stage_id = update.payload.get("stageId")
        elif update.kind == "STAGE_CHANGED":
            from_stage_id = update.payload.get("fromStageId")
            to_stage_id = update.payload.get("toStageId")
        elif update.kind == "DEMAND_UPDATED":
            before = update.payload.get("before", {})
            after = update.payload.get("after", {})
            if isinstance(before, dict) and isinstance(after, dict):
                previous = before.get("stageId")
                current = after.get("stageId")
                if previous != current:
                    from_stage_id = previous
                    to_stage_id = current
        if from_stage_id:
            left_at[str(from_stage_id)] = update.created_at
            visited.add(str(from_stage_id))
        if to_stage_id:
            entered_at[str(to_stage_id)] = update.created_at
            visited.add(str(to_stage_id))

    current_stage_id = str(demand.current_stage_id) if demand.current_stage_id else None
    if current_stage_id:
        visited.add(current_stage_id)
        entered_at.setdefault(current_stage_id, demand.created_at)
    current_position = next(
        (int(item.get("position", 0)) for item in stages if item.get("id") == current_stage_id),
        0,
    )
    forecast_cursor = demand.forecast_at or utc_now()
    timeline: list[DemandTimelineStageOut] = []
    for item in sorted(stages, key=lambda value: int(value.get("position", 0))):
        item_id = str(item.get("id"))
        position = int(item.get("position", 0))
        if item_id == current_stage_id:
            state = "current"
            stage_forecast = demand.forecast_at
        elif item_id in left_at:
            state = "completed"
            stage_forecast = None
        elif position < current_position:
            state = "skipped"
            stage_forecast = None
        else:
            state = "upcoming"
            expected_duration = item.get("expectedDurationHours")
            if expected_duration:
                forecast_cursor += timedelta(hours=int(expected_duration))
                stage_forecast = forecast_cursor
            else:
                stage_forecast = None
        assignee_id = resolve_stage_assignee(
            db,
            demand,
            default_assignee_id=item.get("defaultAssigneeId"),
            owner_role_id=item.get("ownerRoleId"),
            fallback_user_id=item.get("fallbackUserId"),
        )
        if item_id == current_stage_id and demand.current_assignee_id:
            assignee_id = demand.current_assignee_id
        assignee = db.get(UserProfile, assignee_id) if assignee_id else None
        fallback_deadline = demand.deadline_at if item_id == current_stage_id else None
        fallback_risk = "unscheduled"
        if state not in {"completed", "skipped"}:
            if fallback_deadline and fallback_deadline < utc_now():
                fallback_risk = "overdue"
            elif fallback_deadline and stage_forecast and stage_forecast > fallback_deadline:
                fallback_risk = "at_risk"
            elif fallback_deadline or stage_forecast:
                fallback_risk = "on_track"
        else:
            fallback_risk = "none"
        timeline.append(
            DemandTimelineStageOut(
                id=uuid.UUID(item_id),
                name=str(item.get("name", "Etapa")),
                code=str(item.get("code", "ETAPA")),
                color=str(item.get("color", "#94A3B8")),
                position=position,
                state=state,
                enteredAt=entered_at.get(item_id),
                leftAt=left_at.get(item_id),
                deadlineAt=fallback_deadline,
                forecastAt=stage_forecast,
                risk=fallback_risk,
                revision=1,
                expectedDurationHours=(
                    int(item["expectedDurationHours"])
                    if item.get("expectedDurationHours")
                    else None
                ),
                assigneeId=assignee_id,
                assigneeName=assignee.full_name if assignee else None,
                assigneeAvatarUrl=(
                    f"/api/v1/users/{assignee.id}/avatar?v={assignee.revision}"
                    if assignee and assignee.avatar_path
                    else None
                ),
            )
        )
    return DemandTimelineOut(
        workflowId=workflow.id,
        workflowName=workflow.name,
        version=version.version,
        stages=timeline,
    )


@router.get("/{demand_id}/updates", response_model=list[DemandUpdateOut])
def list_demand_updates(
    demand_id: uuid.UUID,
    principal: Principal = Depends(get_principal),
    db: Session = Depends(get_db),
) -> list[DemandUpdateOut]:
    require_permission(principal, "demands:read")
    demand = db.scalar(
        select(Demand).where(
            Demand.id == demand_id,
            Demand.organization_id == principal.membership.organization_id,
            Demand.deleted_at.is_(None),
        )
    )
    if not demand:
        raise ApiError(404, "demand_not_found", "Demanda não encontrada.")
    updates = db.scalars(
        select(DemandUpdate)
        .where(DemandUpdate.demand_id == demand.id)
        .order_by(DemandUpdate.created_at.desc())
    )
    return [
        DemandUpdateOut(
            id=update.id,
            kind=update.kind,
            summary=update.summary,
            payload=update.payload,
            createdAt=update.created_at,
        )
        for update in updates
    ]

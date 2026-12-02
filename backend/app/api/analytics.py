"""Analytics with historical participant attribution and report privacy."""

import uuid
from datetime import date, datetime, time, timedelta
from typing import Annotated, Any, Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, Depends, Query
from sqlalchemy import or_, select
from sqlalchemy.orm import Session, load_only

from app.analytics import build_analytics
from app.api.access import require_permission
from app.api.errors import ApiError
from app.api.notifications import policy_for
from app.api.reports import resolve_report_period, resolve_report_scope
from app.auth.dependencies import get_principal
from app.auth.service import Principal
from app.database import get_db
from app.models import (
    Company,
    Demand,
    DemandCategory,
    DemandStageInstance,
    DemandStageVisit,
    DemandUpdate,
    JobRole,
    Membership,
    TimeEntry,
    UserProfile,
    Workflow,
    WorkflowStage,
    WorkflowVersion,
    utc_now,
)
from app.report_selection import ReportSelection

router = APIRouter(prefix="/reports", tags=["Análises de entregas"])


@router.get("/analytics")
def analytics_report(
    days: int = Query(default=30, ge=7, le=365),
    start_date: date | None = Query(default=None, alias="startDate"),
    end_date: date | None = Query(default=None, alias="endDate"),
    assignee_id: uuid.UUID | None = Query(default=None, alias="assigneeId"),
    principal: Principal = Depends(get_principal),
    db: Session = Depends(get_db),
    category: Annotated[str | None, Query(max_length=50)] = None,
    function: Annotated[str | None, Query(max_length=50)] = None,
    risk: Literal["overdue", "dueSoon", "later", "undated"] | None = None,
    cohort: Literal[
        "active",
        "advanced",
        "confirmed",
        "awaiting",
        "completed",
        "timed",
        "onTime",
        "stalled",
        "noSlack",
    ]
    | None = None,
    priority: Literal["newHigh", "raised", "overtook"] | None = None,
    pace: Literal["above", "typical", "below", "inProgress", "noBase"] | None = None,
    day: date | None = None,
    unassigned: bool = False,
    closer: Annotated[str | None, Query(max_length=50)] = None,
) -> dict[str, Any]:
    require_permission(principal, "demands:read")
    can_view_team, scope_id = resolve_report_scope(
        role_code=principal.role.code if principal.role else None,
        own_profile_id=principal.profile.id,
        requested_profile_id=assignee_id,
    )
    organization_id = principal.membership.organization_id
    if closer and not can_view_team and closer != str(principal.profile.id):
        raise ApiError(
            403, "report_scope_forbidden", "Você pode consultar apenas o próprio relatório."
        )
    scope_profile = principal.profile if scope_id == principal.profile.id else None
    if scope_id and not scope_profile:
        scope_profile = db.scalar(
            select(UserProfile)
            .join(Membership, Membership.user_profile_id == UserProfile.id)
            .where(UserProfile.id == scope_id, Membership.organization_id == organization_id)
        )
        if not scope_profile:
            raise ApiError(
                404,
                "report_profile_not_found",
                "A pessoa selecionada não pertence a esta organização.",
            )
    now = utc_now()
    period_days, started, ended = resolve_report_period(
        days=days,
        start_date=start_date,
        end_date=end_date,
        timezone_name=principal.profile.timezone,
        now=now,
    )
    if not start_date:
        try:
            zone = ZoneInfo(principal.profile.timezone)
        except ZoneInfoNotFoundError:
            zone = ZoneInfo("America/Sao_Paulo")
        started = datetime.combine(
            now.astimezone(zone).date() - timedelta(days=days - 1), time.min, zone
        )
    statement = (
        select(Demand)
        .options(
            load_only(
                Demand.id,
                Demand.public_id,
                Demand.title,
                Demand.category_id,
                Demand.current_assignee_id,
                Demand.current_stage_id,
                Demand.workflow_version_id,
                Demand.workflow_id,
                Demand.priority,
                Demand.status,
                Demand.deadline_at,
                Demand.created_at,
                Demand.archived_at,
                Demand.deleted_at,
                Demand.primary_company_id,
                Demand.source,
            )
        )
        .where(Demand.organization_id == organization_id)
    )
    if scope_id:
        participation = select(DemandStageVisit.demand_id).where(
            DemandStageVisit.organization_id == organization_id,
            DemandStageVisit.assignee_id == scope_id,
            or_(
                DemandStageVisit.inferred.is_(False),
                DemandStageVisit.acceptance_snapshot["exitRecordedAt"].astext.is_not(None),
            ),
        )
        recorded_time = select(TimeEntry.demand_id).where(
            TimeEntry.organization_id == organization_id,
            TimeEntry.user_profile_id == scope_id,
            TimeEntry.deleted_at.is_(None),
        )
        statement = statement.where(
            or_(
                Demand.current_assignee_id == scope_id,
                Demand.id.in_(participation),
                Demand.id.in_(recorded_time),
            )
        )
    cards = list(db.scalars(statement))
    card_ids = [card.id for card in cards]
    visits = (
        list(
            db.scalars(
                select(DemandStageVisit).where(
                    DemandStageVisit.organization_id == organization_id,
                    DemandStageVisit.demand_id.in_(card_ids),
                )
            )
        )
        if card_ids
        else []
    )
    events = (
        list(
            db.scalars(
                select(DemandUpdate)
                .options(
                    load_only(
                        DemandUpdate.demand_id,
                        DemandUpdate.kind,
                        DemandUpdate.created_at,
                        DemandUpdate.payload,
                    )
                )
                .where(
                    DemandUpdate.demand_id.in_(card_ids),
                    DemandUpdate.kind.in_(("DEMAND_COMPLETED", "DEMAND_UPDATED")),
                )
            )
        )
        if card_ids
        else []
    )
    entries_statement = (
        select(TimeEntry)
        .options(
            load_only(
                TimeEntry.id,
                TimeEntry.demand_id,
                TimeEntry.user_profile_id,
                TimeEntry.state,
                TimeEntry.deleted_at,
                TimeEntry.started_at,
                TimeEntry.ended_at,
                TimeEntry.created_at,
                TimeEntry.source,
                TimeEntry.duration_minutes,
            )
        )
        .where(
            TimeEntry.organization_id == organization_id,
            TimeEntry.demand_id.in_(card_ids),
            TimeEntry.deleted_at.is_(None),
            TimeEntry.state.in_(("COMPLETED", "RUNNING", "PAUSED")),
        )
    )
    if scope_id:
        entries_statement = entries_statement.where(TimeEntry.user_profile_id == scope_id)
    entries = list(db.scalars(entries_statement)) if card_ids else []
    version_ids = {visit.workflow_version_id for visit in visits} | {
        card.workflow_version_id for card in cards if card.workflow_version_id
    }
    versions = (
        {
            item.id: item
            for item in db.scalars(
                select(WorkflowVersion).where(
                    WorkflowVersion.organization_id == organization_id,
                    WorkflowVersion.id.in_(version_ids),
                )
            )
        }
        if version_ids
        else {}
    )
    profile_ids = (
        {visit.assignee_id for visit in visits if visit.assignee_id}
        | {card.current_assignee_id for card in cards if card.current_assignee_id}
        | {entry.user_profile_id for entry in entries}
    )
    profiles = (
        {
            item.id: item
            for item in db.scalars(select(UserProfile).where(UserProfile.id.in_(profile_ids)))
        }
        if profile_ids
        else {}
    )
    stages = {
        item.id: item
        for item in db.scalars(
            select(WorkflowStage).where(WorkflowStage.organization_id == organization_id)
        )
    }
    workflows = {
        item.id: item
        for item in db.scalars(select(Workflow).where(Workflow.organization_id == organization_id))
    }
    companies = {
        item.id: item
        for item in db.scalars(select(Company).where(Company.organization_id == organization_id))
    }
    categories = {
        item.id: item
        for item in db.scalars(
            select(DemandCategory).where(DemandCategory.organization_id == organization_id)
        )
    }
    role_names = {
        str(identifier): name
        for identifier, name in db.execute(
            select(JobRole.id, JobRole.name).where(JobRole.organization_id == organization_id)
        )
    }
    stage_deadlines = (
        {
            (card_id, version_id, stage_id): at
            for card_id, version_id, stage_id, at in db.execute(
                select(
                    DemandStageInstance.demand_id,
                    DemandStageInstance.workflow_version_id,
                    DemandStageInstance.workflow_stage_id,
                    DemandStageInstance.deadline_at,
                ).where(
                    DemandStageInstance.organization_id == organization_id,
                    DemandStageInstance.demand_id.in_(card_ids),
                    DemandStageInstance.state == "current",
                    DemandStageInstance.deadline_at.is_not(None),
                )
            )
        }
        if card_ids
        else {}
    )
    policy = policy_for(db, organization_id)
    result = build_analytics(
        demands=cards,
        visits=visits,
        events=events,
        entries=entries,
        versions=versions,
        profiles=profiles,
        stages=stages,
        workflows=workflows,
        companies=companies,
        categories=categories,
        scope_profile_id=scope_id,
        started_at=started,
        ended_at=ended,
        now=now,
        timezone_name=principal.profile.timezone,
        warning_days=policy.warning_days,
        role_names=role_names,
        stage_deadlines=stage_deadlines,
        selection=ReportSelection(
            category=category,
            function=function,
            risk=risk,
            cohort=cohort,
            priority=priority,
            pace=pace,
            day=day,
            unassigned=unassigned,
            closer=closer,
        ),
    )
    return {
        "periodStartedAt": started,
        "periodEndedAt": ended,
        "periodDays": period_days,
        "generatedAt": now,
        "scope": "person" if scope_id else "team",
        "scopeProfileId": str(scope_id) if scope_id else None,
        "scopeProfileName": scope_profile.full_name if scope_profile else None,
        "canViewTeam": can_view_team,
        "warningDays": policy.warning_days,
        **result,
    }

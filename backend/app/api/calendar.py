"""Calendar projection for the displayed days and cards awaiting a deadline."""

from datetime import date, datetime, time
from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel
from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session, load_only

from app.api.access import require_permission
from app.api.demands import version_stage
from app.api.errors import ApiError
from app.auth.dependencies import get_principal
from app.auth.service import Principal
from app.database import get_db
from app.models import (
    Company,
    Demand,
    DemandCategory,
    DemandStageVisit,
    DemandUpdate,
    TimeEntry,
    UserProfile,
    WorkflowStage,
    WorkflowVersion,
)

router = APIRouter(prefix="/calendar", tags=["Calendário"])


class CalendarCardOut(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)

    id: UUID
    public_id: str
    title: str
    primary_company_id: UUID | None
    company_name: str | None
    category_id: UUID | None
    category_name: str | None
    assignee_id: UUID | None
    assignee_name: str | None
    stage_name: str | None
    status: str
    priority: str
    deadline_at: datetime | None
    created_at: datetime
    has_started: bool


@router.get("/cards", response_model=list[CalendarCardOut])
def calendar_cards(
    start: date,
    end: date,
    principal: Principal = Depends(get_principal),
    db: Session = Depends(get_db),
) -> list[CalendarCardOut]:
    require_permission(principal, "demands:read")
    if not 1 <= (end - start).days <= 42:
        raise ApiError(422, "invalid_calendar_range", "Selecione um intervalo de até seis semanas.")
    try:
        zone = ZoneInfo(principal.profile.timezone)
    except (ZoneInfoNotFoundError, ValueError):
        zone = ZoneInfo("America/Sao_Paulo")
    org = principal.membership.organization_id
    started_statuses = ("IN_PROGRESS", "WAITING_APPROVAL", "SCHEDULED")
    recorded_time = (
        select(TimeEntry.id)
        .where(
            TimeEntry.organization_id == org,
            TimeEntry.demand_id == Demand.id,
            TimeEntry.deleted_at.is_(None),
        )
        .exists()
    )
    stage_moved = (
        select(DemandStageVisit.id)
        .where(
            DemandStageVisit.organization_id == org,
            DemandStageVisit.demand_id == Demand.id,
            DemandStageVisit.inferred.is_(False),
            DemandStageVisit.action.in_(("ADVANCE", "SKIP", "RETURN")),
        )
        .exists()
    )
    prior_work = (
        select(DemandUpdate.id)
        .where(
            DemandUpdate.demand_id == Demand.id,
            or_(
                DemandUpdate.kind == "DEMAND_COMPLETED",
                and_(
                    DemandUpdate.kind == "DEMAND_UPDATED",
                    or_(
                        DemandUpdate.payload["before"]["status"].astext.in_(started_statuses),
                        DemandUpdate.payload["after"]["status"].astext.in_(started_statuses),
                    ),
                ),
            ),
        )
        .exists()
    )
    rows = (
        db.execute(
            select(
                Demand.id,
                Demand.public_id,
                Demand.title,
                Demand.primary_company_id,
                Company.name.label("company_name"),
                Demand.category_id,
                DemandCategory.name.label("category_name"),
                Demand.current_assignee_id.label("assignee_id"),
                UserProfile.full_name.label("assignee_name"),
                Demand.workflow_version_id,
                Demand.current_stage_id,
                WorkflowStage.name.label("stage_name"),
                Demand.status,
                Demand.priority,
                Demand.deadline_at,
                Demand.created_at,
                or_(
                    Demand.status.in_(started_statuses),
                    recorded_time,
                    stage_moved,
                    prior_work,
                ).label("has_started"),
            )
            .outerjoin(Company, Company.id == Demand.primary_company_id)
            .outerjoin(DemandCategory, DemandCategory.id == Demand.category_id)
            .outerjoin(UserProfile, UserProfile.id == Demand.current_assignee_id)
            .outerjoin(WorkflowStage, WorkflowStage.id == Demand.current_stage_id)
            .where(
                Demand.organization_id == org,
                Demand.deleted_at.is_(None),
                or_(Demand.archived_at.is_(None), Demand.status == "COMPLETED"),
                or_(
                    Demand.deadline_at.is_(None),
                    and_(
                        Demand.deadline_at >= datetime.combine(start, time.min, zone),
                        Demand.deadline_at < datetime.combine(end, time.min, zone),
                    ),
                ),
            )
            .order_by(Demand.deadline_at.asc().nulls_last(), Demand.public_id)
        )
        .mappings()
        .all()
    )
    # Historical cards keep the name of the stage from their published workflow version.
    version_ids = {r["workflow_version_id"] for r in rows if r["workflow_version_id"]}
    versions = (
        {
            v.id: v
            for v in db.scalars(
                select(WorkflowVersion)
                .options(load_only(WorkflowVersion.id, WorkflowVersion.definition))
                .where(WorkflowVersion.organization_id == org, WorkflowVersion.id.in_(version_ids))
            )
        }
        if version_ids
        else {}
    )
    cards = []
    for row in rows:
        stage = version_stage(versions.get(row["workflow_version_id"]), row["current_stage_id"])
        name = stage.get("name") if stage else None
        cards.append(
            CalendarCardOut.model_validate({**row, "stage_name": name or row["stage_name"]})
        )
    return cards

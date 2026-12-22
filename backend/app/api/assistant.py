"""The person's own conversations with the internal assistant."""

import json
import uuid
from collections.abc import Iterator

from fastapi import APIRouter, Depends, Response
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.access import require_permission
from app.api.errors import ApiError
from app.assistant import chat
from app.auth.dependencies import get_principal, require_csrf
from app.auth.service import Principal
from app.core.config import get_settings
from app.database import get_db
from app.models import AssistantConversation, AssistantMessage

router = APIRouter(prefix="/assistant", tags=["Chat interno"])


class MessageIn(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="forbid")

    conversation_id: uuid.UUID | None = None
    text: str = Field(min_length=1, max_length=4000)


def asker_of(principal: Principal) -> chat.Asker:
    require_permission(principal, "demands:read")
    assert principal.role is not None
    return chat.Asker(
        organization=principal.membership.organization_id,
        profile=principal.profile.id,
        membership=principal.membership.id,
        name=principal.profile.full_name,
        role=principal.role.name,
        timezone=principal.profile.timezone,
    )


def own_conversation(
    db: Session, principal: Principal, conversation_id: uuid.UUID
) -> AssistantConversation:
    conversation = db.get(AssistantConversation, conversation_id)
    if not conversation or conversation.membership_id != principal.membership.id:
        raise ApiError(404, "conversation_not_found", "Conversa não encontrada.")
    return conversation


@router.get("/status")
def status(principal: Principal = Depends(get_principal)) -> dict[str, object]:
    asker = asker_of(principal)
    limit = get_settings().assistant_daily_limit
    used = chat.questions_today(asker) if chat.enabled() else 0
    return {"enabled": chat.enabled(), "dailyLimit": limit, "remaining": max(limit - used, 0)}


@router.get("/conversations")
def conversations(
    principal: Principal = Depends(get_principal), db: Session = Depends(get_db)
) -> list[dict[str, object]]:
    asker_of(principal)
    rows = db.scalars(
        select(AssistantConversation)
        .where(AssistantConversation.membership_id == principal.membership.id)
        .order_by(AssistantConversation.updated_at.desc())
        .limit(30)
    )
    return [{"id": str(c.id), "title": c.title, "updatedAt": c.updated_at} for c in rows]


@router.get("/conversations/{conversation_id}")
def conversation(
    conversation_id: uuid.UUID,
    principal: Principal = Depends(get_principal),
    db: Session = Depends(get_db),
) -> dict[str, object]:
    asker_of(principal)
    found = own_conversation(db, principal, conversation_id)
    messages = list(
        db.scalars(
            select(AssistantMessage)
            .where(AssistantMessage.conversation_id == found.id)
            .order_by(AssistantMessage.position)
        )
    )
    return {"id": str(found.id), "title": found.title, "messages": chat.transcript(messages)}


@router.delete(
    "/conversations/{conversation_id}", status_code=204, dependencies=[Depends(require_csrf)]
)
def delete_conversation(
    conversation_id: uuid.UUID,
    principal: Principal = Depends(get_principal),
    db: Session = Depends(get_db),
) -> Response:
    asker_of(principal)
    db.delete(own_conversation(db, principal, conversation_id))
    db.commit()
    return Response(status_code=204)


@router.post("/messages", dependencies=[Depends(require_csrf)])
def send(payload: MessageIn, principal: Principal = Depends(get_principal)) -> StreamingResponse:
    text = payload.text.strip()
    if not text:
        raise ApiError(422, "empty_question", "Escreva uma pergunta.")
    try:
        turn = chat.prepare(asker_of(principal), payload.conversation_id, text)
    except chat.ChatError as error:
        raise ApiError(409, "assistant_unavailable", str(error)) from error

    def events() -> Iterator[str]:
        for event in turn.stream():
            yield f"data: {json.dumps(event, ensure_ascii=False)}\n\n"

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
    )

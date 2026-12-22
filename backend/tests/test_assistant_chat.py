import json
from contextlib import nullcontext
from types import SimpleNamespace

import pytest
from anthropic.types.beta import BetaMessage
from pydantic import SecretStr
from sqlalchemy import select
from starlette.testclient import TestClient
from test_management_postgres import setup as setup  # noqa: F401

from app.assistant import chat
from app.auth.dependencies import get_principal
from app.auth.service import Principal
from app.database import get_db
from app.main import app
from app.models import AssistantMessage, AuditEvent

CSRF = {"X-CSRF-Token": "chat-test"}
BASE = "/api/v1/assistant"


def reply(*blocks, stop="end_turn"):
    return BetaMessage.model_validate(
        {
            "id": "msg_test",
            "type": "message",
            "role": "assistant",
            "model": "claude-opus-5-6",
            "content": list(blocks),
            "stop_reason": stop,
            "stop_sequence": None,
            "usage": {"input_tokens": 100, "output_tokens": 20},
        }
    )


def text(value):
    return {"type": "text", "text": value}


def tool(name, arguments, key="toolu_1"):
    return {"type": "tool_use", "id": key, "name": name, "input": arguments}


class FakeStream:
    def __init__(self, message):
        self.message = message

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def __iter__(self):
        for block in self.message.content:
            if block.type == "text":
                yield SimpleNamespace(type="text", text=block.text)

    def get_final_message(self):
        return self.message


class FakeClaude:
    def __init__(self):
        self.replies = []
        self.requests = []
        self.beta = SimpleNamespace(messages=SimpleNamespace(stream=self.stream))

    def stream(self, **kwargs):
        self.requests.append({**kwargs, "messages": list(kwargs["messages"])})
        answer = self.replies.pop(0)
        if isinstance(answer, Exception):
            raise answer
        return FakeStream(answer)


@pytest.fixture
def web(monkeypatch, setup):
    claude = FakeClaude()
    settings = chat.get_settings()
    monkeypatch.setattr(settings, "anthropic_api_key", SecretStr("test-only-key"))
    monkeypatch.setattr(settings, "assistant_daily_limit", 60)
    monkeypatch.setattr(chat, "SessionLocal", lambda: nullcontext(setup.db))
    monkeypatch.setattr(chat, "make_client", lambda: claude)
    person = setup.principal
    current = {"principal": person}
    monkeypatch.setitem(app.dependency_overrides, get_db, lambda: setup.db)
    monkeypatch.setitem(app.dependency_overrides, get_principal, lambda: current["principal"])
    with TestClient(app) as client:
        client.cookies.set("fm_csrf", "chat-test")
        yield SimpleNamespace(client=client, claude=claude, current=current, s=setup)


def ask(web, question, conversation=None):
    body = {"text": question, "conversationId": conversation}
    response = web.client.post(f"{BASE}/messages", json=body, headers=CSRF)
    assert response.status_code == 200, response.text
    assert response.headers["content-type"].startswith("text/event-stream")
    return [json.loads(line[6:]) for line in response.text.split("\n") if line.startswith("data: ")]


def test_tool_round_is_answered_saved_and_replayed_unchanged(web):
    card = web.s.cards[0]
    web.claude.replies = [
        reply(
            {"type": "thinking", "thinking": "", "signature": "sig-1"},
            tool("fetch", {"id": card.public_id}),
            stop="tool_use",
        ),
        reply(text("A demanda está em andamento.")),
        reply(text("Sim.")),
    ]
    events = ask(web, "Como está o card?")
    assert [e["type"] for e in events] == ["tool", "text", "done"]
    assert events[0]["label"] == "Consultar um card"
    first, second = web.claude.requests
    assert first["model"] == "claude-opus-5-6" and first["fallbacks"] == "default"
    assert first["output_config"] == {"effort": "medium"} and "thinking" not in first
    assert all(t["eager_input_streaming"] for t in first["tools"])
    assert first["messages"][0]["content"][0]["text"].startswith("<contexto>")
    result = second["messages"][-1]["content"][0]
    assert result["tool_use_id"] == "toolu_1" and card.title in result["content"]
    assert second["messages"][-2]["content"][0]["signature"] == "sig-1"

    conversation = events[-1]["conversationId"]
    ask(web, "E o prazo?", conversation)
    third = web.claude.requests[2]["messages"]
    assert third[: len(second["messages"])] == second["messages"]
    assert web.claude.requests[2]["system"] == first["system"]

    shown = web.client.get(f"{BASE}/conversations/{conversation}").json()
    assert [m["role"] for m in shown["messages"]] == ["user", "assistant", "user", "assistant"]
    assert shown["messages"][0]["text"] == "Como está o card?"
    assert shown["messages"][1]["tools"] == ["Consultar um card"]
    assert web.client.get(f"{BASE}/conversations").json()[0]["title"] == "Como está o card?"
    usage = web.s.db.scalar(
        select(AuditEvent)
        .where(AuditEvent.event_type == chat.QUESTION_EVENT)
        .order_by(AuditEvent.created_at)
    ).metadata_json
    assert usage["rounds"] == 2 and usage["output"] == 40


def test_bad_tool_calls_return_errors_to_the_model(web):
    web.claude.replies = [
        reply(tool("consultar_fila", {"pagina": -1}), stop="tool_use"),
        reply(text("Ajustei.")),
    ]
    assert ask(web, "Fila")[-1]["type"] == "done"
    result = web.claude.requests[1]["messages"][-1]["content"][0]
    assert result["is_error"] and "Parâmetros inválidos" in result["content"]


def test_failures_save_nothing_and_truncated_tools_do_not_run(web):
    for answer in (
        reply(tool("fetch", {"id": "x"}), stop="max_tokens"),
        reply(stop="refusal"),
        RuntimeError("boom"),
    ):
        web.claude.replies = [answer]
        events = ask(web, "Pergunta")
        assert [e["type"] for e in events] == ["error"]
    assert web.s.db.scalar(select(AssistantMessage)) is None
    assert web.client.get(f"{BASE}/conversations").json() == []


def test_limits_configuration_and_ownership(web, monkeypatch):
    web.claude.replies = [reply(text("Oi."))]
    conversation = ask(web, "Olá")[-1]["conversationId"]
    owner = web.current["principal"]
    other, member = web.s.people[1]
    web.current["principal"] = Principal(owner.session, other, member, owner.role)
    assert web.client.get(f"{BASE}/conversations/{conversation}").status_code == 404
    assert (
        web.client.delete(f"{BASE}/conversations/{conversation}", headers=CSRF).status_code == 404
    )
    stolen = web.client.post(
        f"{BASE}/messages", json={"text": "?", "conversationId": conversation}, headers=CSRF
    )
    assert stolen.status_code == 409
    web.current["principal"] = owner

    assert web.client.post(f"{BASE}/messages", json={"text": "?"}).status_code == 403
    monkeypatch.setattr(chat.get_settings(), "assistant_daily_limit", 1)
    limited = web.client.post(f"{BASE}/messages", json={"text": "?"}, headers=CSRF)
    assert limited.status_code == 409 and "limite" in limited.json()["message"]
    assert web.client.get(f"{BASE}/status").json()["remaining"] == 0

    assert (
        web.client.delete(f"{BASE}/conversations/{conversation}", headers=CSRF).status_code == 204
    )
    assert web.s.db.scalar(select(AssistantMessage)) is None

    monkeypatch.setattr(chat.get_settings(), "anthropic_api_key", None)
    assert web.client.get(f"{BASE}/status").json()["enabled"] is False
    off = web.client.post(f"{BASE}/messages", json={"text": "?"}, headers=CSRF)
    assert off.status_code == 409 and "configurado" in off.json()["message"]

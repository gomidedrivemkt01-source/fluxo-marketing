import smtplib
from typing import Any

import pytest
from pydantic import SecretStr

from app import mailer
from app.core.config import get_settings


class FakeSMTP:
    calls: list[Any] = []
    reject = False

    def __init__(self, host: str, port: int, timeout: int) -> None:
        self.calls.append(("connect", host, port))

    def __enter__(self) -> "FakeSMTP":
        return self

    def __exit__(self, *_: object) -> None:
        return None

    def starttls(self, context: object) -> None:
        self.calls.append(("starttls",))

    def login(self, user: str, password: str) -> None:
        if self.reject:
            raise smtplib.SMTPAuthenticationError(535, b"no")
        self.calls.append(("login", user))

    def send_message(self, message: Any) -> None:
        self.calls.append(("send", message))


@pytest.fixture
def smtp(monkeypatch: pytest.MonkeyPatch) -> type[FakeSMTP]:
    FakeSMTP.calls, FakeSMTP.reject = [], False
    monkeypatch.setattr(mailer.smtplib, "SMTP", FakeSMTP)
    settings = get_settings()
    monkeypatch.setattr(settings, "smtp_username", "aviso@example.com")
    monkeypatch.setattr(settings, "smtp_password", SecretStr("senha-de-teste"))
    return FakeSMTP


def test_sends_after_starting_tls(smtp: type[FakeSMTP]) -> None:
    mailer.send_mail("pessoa@example.com", "Assunto", "Texto")
    assert [call[0] for call in smtp.calls] == ["connect", "starttls", "login", "send"]
    message = smtp.calls[-1][1]
    assert message["To"] == "pessoa@example.com"
    assert message["Auto-Submitted"] == "auto-generated"


def test_reports_rejected_password_without_leaking_it(smtp: type[FakeSMTP]) -> None:
    smtp.reject = True
    with pytest.raises(mailer.MailError) as error:
        mailer.send_mail("pessoa@example.com", "Assunto", "Texto")
    assert "senha-de-teste" not in str(error.value)


def test_does_nothing_without_credentials(
    smtp: type[FakeSMTP], monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(get_settings(), "smtp_password", None)
    assert not mailer.configured()
    with pytest.raises(mailer.MailError):
        mailer.send_mail("pessoa@example.com", "Assunto", "Texto")
    assert smtp.calls == []

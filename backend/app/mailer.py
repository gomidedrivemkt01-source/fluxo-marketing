"""Outgoing notification e-mail over SMTP with STARTTLS."""

import smtplib
import ssl
from email.message import EmailMessage
from email.utils import formataddr

from app.core.config import get_settings


class MailError(Exception):
    """A message that could not be sent; the text is safe to show to an operator."""


def configured() -> bool:
    settings = get_settings()
    return bool(settings.smtp_username and settings.smtp_password)


def send_mail(to: str, subject: str, text: str) -> None:
    settings = get_settings()
    if not settings.smtp_username or not settings.smtp_password:
        raise MailError("Preencha APP_SMTP_USERNAME e APP_SMTP_PASSWORD no .env.")
    message = EmailMessage()
    message["From"] = formataddr((settings.smtp_from_name, settings.smtp_username))
    message["To"] = to
    message["Subject"] = subject
    # Keeps vacation replies from answering a notification.
    message["Auto-Submitted"] = "auto-generated"
    message.set_content(text)
    try:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=30) as server:
            server.starttls(context=ssl.create_default_context())
            server.login(settings.smtp_username, settings.smtp_password.get_secret_value())
            server.send_message(message)
    except smtplib.SMTPAuthenticationError as error:
        raise MailError("O servidor recusou o usuário ou a senha de app.") from error
    except (smtplib.SMTPException, OSError) as error:
        raise MailError(f"Não foi possível enviar: {type(error).__name__}.") from error

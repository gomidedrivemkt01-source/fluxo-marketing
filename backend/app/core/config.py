from functools import lru_cache
from pathlib import Path
from typing import Literal
from urllib.parse import quote

from pydantic import AnyHttpUrl, EmailStr, Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_prefix="APP_",
        extra="ignore",
    )

    env: Literal["development", "test", "production"] = "development"
    name: str = "Fluxo Marketing"
    public_url: AnyHttpUrl = AnyHttpUrl("http://localhost:8000")
    database_url: SecretStr | None = None
    database_host: str | None = None
    database_port: int = Field(default=5432, ge=1, le=65535)
    database_name: str = "postgres"
    database_user: str | None = None
    database_password: SecretStr | None = None
    database_sslmode: Literal[
        "disable", "allow", "prefer", "require", "verify-ca", "verify-full"
    ] = "require"
    session_secret: SecretStr = Field(min_length=32)
    token_encryption_key: SecretStr = Field(min_length=32)
    storage_dir: Path = Path("/app/storage")
    storage_bucket: str = "demand-files"
    storage_max_file_size: int = Field(default=25 * 1024 * 1024, ge=1, le=50 * 1024 * 1024)
    storage_signed_url_ttl: int = Field(default=120, ge=30, le=900)
    bootstrap_organization_name: str = "Marketing"
    bootstrap_admin_email: EmailStr | None = None
    cookie_secure: bool = False
    # Rede interna sem TLS: permite produção em HTTP de forma explícita.
    allow_insecure_http: bool = False
    allowed_origins: list[str] = ["http://localhost:5173"]
    retention_scheduler_enabled: bool = True
    email_scheduler_enabled: bool = True
    # Chat interno. Sem chave, o chat fica desligado e o restante da plataforma não muda.
    anthropic_api_key: SecretStr | None = None
    assistant_model: str = "claude-opus-5-6"
    assistant_effort: Literal["low", "medium", "high", "xhigh", "max"] = "medium"
    assistant_daily_limit: int = Field(default=60, ge=1, le=10000)
    # Envio de e-mails. Sem usuário e senha, nada é enviado.
    smtp_host: str = "smtp.gmail.com"
    smtp_port: int = Field(default=587, ge=1, le=65535)
    smtp_username: str | None = None
    smtp_password: SecretStr | None = None
    smtp_from_name: str = "Fluxo Marketing (não responda)"

    @field_validator("allowed_origins")
    @classmethod
    def reject_wildcard_origins(cls, value: list[str]) -> list[str]:
        if "*" in value:
            raise ValueError("CORS wildcard is not allowed")
        return value

    @model_validator(mode="after")
    def require_secure_production_settings(self) -> "Settings":
        if not self.database_url and not all(
            [self.database_host, self.database_user, self.database_password]
        ):
            raise ValueError(
                "Configure APP_DATABASE_URL ou host, usuário e senha separados para o banco."
            )
        if self.env == "production" and not self.allow_insecure_http:
            if not self.cookie_secure:
                raise ValueError("APP_COOKIE_SECURE must be true in production")
            if str(self.public_url).startswith("http://"):
                raise ValueError("APP_PUBLIC_URL must use HTTPS in production")
        return self

    def database_dsn(self) -> str:
        if self.database_url:
            return self.database_url.get_secret_value()
        assert self.database_host is not None
        assert self.database_user is not None
        assert self.database_password is not None
        user = quote(self.database_user, safe="")
        password = quote(self.database_password.get_secret_value(), safe="")
        name = quote(self.database_name, safe="")
        return (
            f"postgresql+psycopg://{user}:{password}@{self.database_host}:"
            f"{self.database_port}/{name}?sslmode={self.database_sslmode}"
        )


@lru_cache
def get_settings() -> Settings:
    return Settings()

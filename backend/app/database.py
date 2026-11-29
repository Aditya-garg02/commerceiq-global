from pathlib import Path
from typing import Literal

import certifi
from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import create_engine, text
from sqlalchemy.engine import URL, make_url
from sqlalchemy.exc import ArgumentError

ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ROOT / ".env", extra="ignore")

    postgres_user: str = "commerceiq"
    postgres_db: str = "commerceiq"
    postgres_password: SecretStr = SecretStr("")
    postgres_host: str = "127.0.0.1"
    postgres_port: int = Field(55432, ge=1, le=65535)
    managed_database_url: SecretStr | None = Field(default=None, validation_alias="DATABASE_URL")
    commerceiq_schema: str = Field("public", pattern=r"^[a-z_][a-z0-9_]{0,62}$")
    commerceiq_cookie_secure: bool = False
    commerceiq_public_demo: bool = False
    commerceiq_frontend_dist: Path | None = None
    render_external_url: str = ""
    commerceiq_assistant_provider: Literal["templates", "ollama", "openai"] = "templates"
    commerceiq_assistant_model: str = ""
    commerceiq_assistant_openai_key: SecretStr = SecretStr("")
    commerceiq_assistant_ollama_url: str = "http://127.0.0.1:11434"
    commerceiq_allowed_origins: str = (
        "http://127.0.0.1:5173,http://localhost:5173,http://127.0.0.1:4173,http://localhost:4173,"
        "http://127.0.0.1:8000,http://localhost:8000"
    )

    @property
    def allowed_origins(self) -> set[str]:
        origins = {
            value.strip() for value in self.commerceiq_allowed_origins.split(",") if value.strip()
        }
        if self.commerceiq_frontend_dist and self.render_external_url:
            origins.add(self.render_external_url.strip().rstrip("/"))
        return origins

    @property
    def database_url(self) -> URL:
        if self.managed_database_url:
            try:
                url = make_url(self.managed_database_url.get_secret_value())
            except (ArgumentError, ValueError):
                raise ValueError("DATABASE_URL must be a valid PostgreSQL URL.") from None
            if (
                url.drivername not in {"postgres", "postgresql", "postgresql+psycopg"}
                or not url.host
                or not url.database
            ):
                raise ValueError("DATABASE_URL must include a PostgreSQL host and database.")
            # Neon direct endpoints work with the small application-side pool and
            # database startup options used by the dataset schemas.
            query = {name: value for name, value in url.query.items() if name == "channel_binding"}
            return url.set(
                drivername="postgresql+psycopg",
                query={**query, "sslmode": "verify-full", "sslrootcert": certifi.where()},
            )
        return URL.create(
            "postgresql+psycopg",
            username=self.postgres_user,
            password=self.postgres_password.get_secret_value(),
            host=self.postgres_host,
            port=self.postgres_port,
            database=self.postgres_db,
        )


settings = Settings()
engine = create_engine(
    settings.database_url,
    pool_pre_ping=True,
    pool_size=4 if settings.managed_database_url else 5,
    max_overflow=0 if settings.managed_database_url else 3,
    pool_recycle=300 if settings.managed_database_url else -1,
    connect_args={"connect_timeout": 5, "options": f"-c search_path={settings.commerceiq_schema}"},
)


def read_snapshot():
    with engine.begin() as connection:
        connection.execute(text("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY"))
        configure_queries(connection)
        yield connection


def configure_queries(connection):
    if settings.commerceiq_public_demo:
        connection.execute(text("SET LOCAL statement_timeout = '20s'"))
        connection.execute(text("SET LOCAL work_mem = '8MB'"))
        connection.execute(text("SET LOCAL max_parallel_workers_per_gather = 0"))
    else:
        connection.execute(text("SET LOCAL statement_timeout = '45s'"))
        connection.execute(text("SET LOCAL work_mem = '24MB'"))
    connection.execute(text("SET LOCAL jit = off"))


def write_workspace():
    with engine.begin() as connection:
        configure_queries(connection)
        yield connection

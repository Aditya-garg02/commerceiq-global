from pathlib import Path
from typing import Literal

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import create_engine, text
from sqlalchemy.engine import URL

ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ROOT / ".env", extra="ignore")

    postgres_user: str = "commerceiq"
    postgres_db: str = "commerceiq"
    postgres_password: SecretStr = SecretStr("")
    postgres_host: str = "127.0.0.1"
    postgres_port: int = Field(55432, ge=1, le=65535)
    commerceiq_schema: str = Field("public", pattern=r"^[a-z_][a-z0-9_]{0,62}$")
    commerceiq_cookie_secure: bool = False
    commerceiq_assistant_provider: Literal["templates", "ollama", "openai"] = "templates"
    commerceiq_assistant_model: str = ""
    commerceiq_assistant_openai_key: SecretStr = SecretStr("")
    commerceiq_assistant_ollama_url: str = "http://127.0.0.1:11434"
    commerceiq_allowed_origins: str = (
        "http://127.0.0.1:5173,http://localhost:5173,http://127.0.0.1:4173,http://localhost:4173,"
        "http://127.0.0.1:8000,http://localhost:8000"
    )

    @property
    def database_url(self) -> URL:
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
    pool_size=5,
    max_overflow=3,
    connect_args={"connect_timeout": 5, "options": f"-c search_path={settings.commerceiq_schema}"},
)


def read_snapshot():
    with engine.begin() as connection:
        connection.execute(text("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY"))
        configure_queries(connection)
        yield connection


def configure_queries(connection):
    connection.execute(text("SET LOCAL statement_timeout = '45s'"))
    connection.execute(text("SET LOCAL work_mem = '24MB'"))
    connection.execute(text("SET LOCAL jit = off"))


def write_workspace():
    with engine.begin() as connection:
        configure_queries(connection)
        yield connection

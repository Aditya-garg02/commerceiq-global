import os

import certifi
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import text
from test_dashboard import database as migrated_database  # noqa: F401

from app import access
from app import database as db
from app.database import Settings
from app.main import app
from app.portfolio import PortfolioFiles


def test_managed_url_uses_verified_tls():
    value = "postgres://ci:fake%40password@example.neon.tech/demo?sslmode=disable&options=ignored"
    config = Settings(_env_file=None, DATABASE_URL=value)
    url = config.database_url
    assert url.drivername == "postgresql+psycopg"
    assert url.password == "fake@password"
    assert url.query == {"sslmode": "verify-full", "sslrootcert": certifi.where()}
    assert "fake" not in repr(config)


def test_portfolio_files_preserve_api_routes_and_support_spa_refresh(tmp_path):
    (tmp_path / "index.html").write_text("<title>CommerceIQ</title>", encoding="utf-8")
    (tmp_path / "world.geojson").write_text("{}", encoding="utf-8")
    sample = FastAPI()

    @sample.get("/api/health")
    def health():
        return {"status": "ok"}

    sample.mount("/", PortfolioFiles(directory=tmp_path, html=True))
    client = TestClient(sample)
    assert client.get("/api/health").json() == {"status": "ok"}
    assert client.get("/api/unknown").json() == {"detail": "Not Found"}
    assert client.get("/world.geojson").text == "{}"
    assert client.get("/missing.js").status_code == 404
    assert client.get("/lineage?dataset=modern").text == "<title>CommerceIQ</title>"


@pytest.mark.skipif(os.getenv("COMMERCEIQ_INTEGRATION") != "1", reason="requires PostgreSQL")
def test_public_guest_sessions_are_isolated_and_restricted(migrated_database, monkeypatch):  # noqa: F811
    monkeypatch.setattr(db, "engine", migrated_database)
    monkeypatch.setattr(db.settings, "commerceiq_public_demo", True)
    monkeypatch.setattr(access.AUTH_SETTINGS, "commerceiq_public_demo", True)
    monkeypatch.setattr(access.AUTH_SETTINGS, "commerceiq_cookie_secure", True)
    first = TestClient(app, base_url="https://testserver")
    second = TestClient(app, base_url="https://testserver")
    assert first.get("/api/auth/session").json() == {
        "user": None,
        "needs_setup": False,
        "demo_available": True,
    }
    opened = first.post("/api/auth/demo")
    assert opened.status_code == 200
    assert {"HttpOnly", "Secure", "Max-Age=7200"} <= {
        part.strip() for part in opened.headers["set-cookie"].split(";")
    }
    user = opened.json()["user"]
    assert user["role"] == "guest"
    assert first.post("/api/auth/demo").json()["user"] == user
    assert second.post("/api/auth/demo").json()["user"]["id"] != user["id"]
    payload = {"name": "New", "email": "admin@example.invalid", "password": "placeholder-password"}
    assert first.post("/api/auth/setup", json=payload).status_code == 404
    assert first.post("/api/auth/users", json=payload).status_code == 403
    assert first.post("/api/datasets/upload/preview", content=b"empty").status_code == 403
    assert first.post("/api/auth/demo", content=iter([b"x" * 32768, b"x"])).status_code == 413
    assert first.post("/api/auth/demo", headers={"Origin": "https://other.test"}).status_code == 403

    with migrated_database.begin() as connection:
        connection.execute(
            text(
                "UPDATE workspace_users SET created_at = now() - interval '3 hours' WHERE id = :id"
            ),
            {"id": user["id"]},
        )
        connection.execute(
            text(
                "UPDATE workspace_sessions SET expires_at = now() - interval '1 hour' WHERE user_id = :id"
            ),
            {"id": user["id"]},
        )
    assert first.get("/api/auth/session").json()["user"] is None
    assert first.post("/api/auth/demo").json()["user"]["id"] != user["id"]
    with migrated_database.connect() as connection:
        assert not connection.scalar(
            text("SELECT EXISTS (SELECT 1 FROM workspace_users WHERE id = :id)"), {"id": user["id"]}
        )

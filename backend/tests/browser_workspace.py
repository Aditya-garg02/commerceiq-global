"""Run Playwright against an isolated, real-data test workspace without creating a live account."""

import os
import secrets
import shutil
import socket
import subprocess
import sys
import time
from hashlib import sha256
from pathlib import Path
from uuid import uuid4

import httpx
from alembic import command
from alembic.config import Config
from psycopg import sql
from sqlalchemy import create_engine, text

from app import database
from app.datasets.global_load import NATIVE
from app.datasets.registry import SOURCE_TABLES
from app.datasets.simulate import publish_simulation

ROOT = Path(__file__).resolve().parents[2]
GLOBAL_TABLES = (
    "market_observations",
    *(f"ae_{table}" for table in NATIVE),
    "global_source_imports",
)
BACKEND = ROOT / "backend"
FRONTEND = ROOT / "frontend"


def seed_schema(schema: str):
    ident = sql.Identifier
    with (
        database.engine.begin() as connection,
        connection.connection.driver_connection.cursor() as cursor,
    ):
        cursor.execute(sql.SQL("CREATE SCHEMA {}").format(ident(schema)))

    isolated = create_engine(
        database.engine.url, connect_args={"options": f"-c search_path={schema}"}
    )
    normal = database.engine
    try:
        database.engine = isolated
        command.upgrade(Config(str(BACKEND / "alembic.ini")), "head")
    finally:
        database.engine = normal

    try:
        if os.getenv("COMMERCEIQ_E2E_FIXTURE") == "1":
            publish_simulation(200, 20261128, "modern", database=isolated, progress=lambda _: None)
            return
        with (
            isolated.begin() as connection,
            connection.connection.driver_connection.cursor() as cursor,
        ):
            for table in (*SOURCE_TABLES, *GLOBAL_TABLES):
                cursor.execute(
                    sql.SQL("INSERT INTO {} OVERRIDING SYSTEM VALUE SELECT * FROM {}").format(
                        ident(schema, table),
                        ident("public", table),
                    )
                )
            cursor.execute(
                sql.SQL("""
                INSERT INTO {} SELECT * FROM public.dataset_registry
                WHERE dataset_id = 'modern' AND kind = 'synthetic'
            """).format(ident(schema, "dataset_registry"))
            )
            for table in (*SOURCE_TABLES, *GLOBAL_TABLES):
                cursor.execute(sql.SQL("ANALYZE {}").format(ident(schema, table)))
            cursor.execute(
                sql.SQL("REFRESH MATERIALIZED VIEW {}").format(
                    ident(schema, "customer_first_purchases"),
                )
            )
            cursor.execute(sql.SQL("ANALYZE {}").format(ident(schema, "customer_first_purchases")))
    finally:
        isolated.dispose()


def port():
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        return listener.getsockname()[1]


def ready(url: str, worker: subprocess.Popen):
    expires = time.monotonic() + 60
    while time.monotonic() < expires:
        if worker.poll() is not None:
            raise RuntimeError(
                "The test server exited. Check the browser workspace logs in .runtime."
            )
        try:
            if httpx.get(url, timeout=1).is_success:
                return
        except httpx.RequestError:
            pass
        time.sleep(0.3)
    raise RuntimeError("Timed out waiting for a test server.")


def run() -> int:
    schema = "commerceiq_qa_" + uuid4().hex
    email, password = "playwright@example.invalid", secrets.token_urlsafe(28)
    artifact_folder = ROOT / ".runtime" / "browser-checks"
    artifact_folder.mkdir(parents=True, exist_ok=True)
    no_window = subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0
    node = shutil.which("node")
    if not node:
        raise RuntimeError("Node.js must be installed.")
    api_url, web_url = f"http://127.0.0.1:{port()}", f"http://127.0.0.1:{port()}"
    api_port, web_port = api_url.rsplit(":", 1)[1], web_url.rsplit(":", 1)[1]
    env = os.environ | {
        "COMMERCEIQ_SCHEMA": schema,
        "COMMERCEIQ_ALLOWED_ORIGINS": web_url,
        "COMMERCEIQ_COOKIE_SECURE": (
            "true" if os.getenv("COMMERCEIQ_PUBLIC_DEMO") == "true" else "false"
        ),
        "COMMERCEIQ_API_ORIGIN": api_url,
        "COMMERCEIQ_E2E_URL": web_url,
        "COMMERCEIQ_E2E_EMAIL": email,
        "COMMERCEIQ_E2E_PASSWORD": password,
        "COMMERCEIQ_BROWSER": os.getenv("COMMERCEIQ_BROWSER", "msedge"),
    }
    workers = []
    try:
        seed_schema(schema)
        with (
            (artifact_folder / "api.log").open("wb") as api_output,
            (artifact_folder / "web.log").open("wb") as web_output,
        ):
            api = subprocess.Popen(
                [sys.executable, "-m", "uvicorn", "app.main:app", "--port", api_port],
                cwd=BACKEND,
                env=env,
                stdout=api_output,
                stderr=subprocess.STDOUT,
                creationflags=no_window,
            )
            workers.append(api)
            ready(api_url + "/api/health", api)
            if os.getenv("COMMERCEIQ_PUBLIC_DEMO") != "true":
                setup = httpx.post(
                    api_url + "/api/auth/setup",
                    timeout=20,
                    json={"name": "Browser verification", "email": email, "password": password},
                )
                setup.raise_for_status()
            web = subprocess.Popen(
                [node, "node_modules/vite/bin/vite.js", "--port", web_port, "--strictPort"],
                cwd=FRONTEND,
                env=env,
                stdout=web_output,
                stderr=subprocess.STDOUT,
                creationflags=no_window,
            )
            workers.append(web)
            ready(web_url, web)
            return subprocess.call(
                [node, "node_modules/@playwright/test/cli.js", "test", *sys.argv[1:]],
                cwd=FRONTEND,
                env=env,
            )
    finally:
        for worker in reversed(workers):
            worker.terminate()
            try:
                worker.wait(timeout=8)
            except subprocess.TimeoutExpired:
                worker.kill()
                worker.wait()
        with database.engine.begin() as connection:
            if connection.execute(text("SELECT to_regnamespace(:name)"), {"name": schema}).scalar():
                with connection.connection.driver_connection.cursor() as cursor:
                    if connection.scalar(
                        text("SELECT to_regclass(:name)"), {"name": schema + ".dataset_registry"}
                    ):
                        cursor.execute(
                            sql.SQL("SELECT dataset_id, schema_name FROM {}").format(
                                sql.Identifier(schema, "dataset_registry")
                            )
                        )
                        for dataset_id, isolated in cursor.fetchall():
                            suffix = sha256(f"{schema}/{dataset_id}".encode()).hexdigest()[:24]
                            if isolated == f"commerceiq_ds_{suffix}":
                                cursor.execute(
                                    sql.SQL("DROP SCHEMA IF EXISTS {} CASCADE").format(
                                        sql.Identifier(isolated)
                                    )
                                )
                    cursor.execute(sql.SQL("DROP SCHEMA {} CASCADE").format(sql.Identifier(schema)))


if __name__ == "__main__":
    sys.exit(run())

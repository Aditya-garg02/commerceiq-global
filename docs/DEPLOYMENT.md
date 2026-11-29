# Local deployment

The [Windows setup](../README.md#start-on-windows-powershell) runs PostgreSQL 17 in Docker Compose and runs the API and Vite as local host processes. PostgreSQL defaults to `127.0.0.1:55432`, the API to `127.0.0.1:8000`, and the frontend to `127.0.0.1:5173`. Keep the Compose port and API database setting aligned through `POSTGRES_PORT`. If the API port changes, set `COMMERCEIQ_API_ORIGIN` before starting Vite.

Run `docker compose stop db` from the project root to stop the database while retaining the volume. The same database can be restarted with `docker compose up -d --wait db`. The first-run environment file provides the database initialization password. Keep it private. Editing that password after PostgreSQL initializes does not change the database user's existing password.

This release targets a trusted local machine with loopback-bound services. Apply the latest Alembic migration, then create the first administrator from the web interface. The administrator can add analyst accounts under **Settings**. Keep the app local until first-run setup is complete.

For an HTTPS deployment, set `COMMERCEIQ_COOKIE_SECURE=true` and set `COMMERCEIQ_ALLOWED_ORIGINS` to the comma-separated list of authorized browser origins, such as `https://commerce.example.com`. Route `/api` to FastAPI through the same HTTPS origin as the frontend. Public deployment also requires separate database roles, a configured reverse proxy, and backups for PostgreSQL, including accounts and report exports.

The lineage endpoints use the existing imports and session configuration. For built-in file previews, the backend needs read access to the same CSVs under `data/raw` that produced the stored snapshot. The graph and metadata remain available when these files are absent.

## macOS and Linux

From a fresh clone, with Python 3.12, Node.js 24 and Docker Compose installed, create the environment and database.

```bash
python3.12 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements.lock
.venv/bin/python - <<'PY'
from pathlib import Path
from secrets import token_hex

env = Path(".env")
if not env.exists():
    example = Path(".env.example").read_text()
    env.write_text(example.replace("POSTGRES_PASSWORD=", "POSTGRES_PASSWORD=" + token_hex(24)))
PY
docker compose up -d --wait db
npm --prefix frontend ci
(cd backend && ../.venv/bin/python -m alembic upgrade head)
(cd backend && ../.venv/bin/python -m app.datasets.simulate --orders 500000 --seed 20261128)
```

Run the API and frontend in separate terminals from the repository root.

```bash
cd backend
../.venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

```bash
npm --prefix frontend run dev
```

The download and import guide lists the source paths and importer modules for the remaining datasets. [Dataset import guide](DATASETS.md#download-and-import)

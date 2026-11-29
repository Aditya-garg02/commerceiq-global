# Deployment

## Cloud portfolio demo

The live portfolio demo serves the Vite frontend and the FastAPI API from the same Render Free web service in Ohio. It connects to a dedicated Neon Free PostgreSQL 17 project in Ohio using TLS with certificate and hostname verification and a four-connection application pool. [Live demo](https://commerceiq-global-api-aditya-garg02.onrender.com/) · [API health](https://commerceiq-global-api-aditya-garg02.onrender.com/api/health) · [API documentation](https://commerceiq-global-api-aditya-garg02.onrender.com/api/docs)

Choose **Enter demo** to open an isolated guest session. Use the top navigation's **Dataset** menu to switch sources. The bundled frontend and SPA routing preserve direct links and browser refreshes.

The repository also includes the Vercel Hobby configuration. It forwards `/api/*` to Render to keep the browser on one HTTPS origin. Vercel deployment is pending after the upload returned HTTP 502. The public demo uses the Render origin.

### Free-tier budget

- Use Vercel Hobby for the personal, non-commercial portfolio. [Vercel Hobby plan](https://vercel.com/docs/plans/hobby)
- Use a single Render Free web service with 512 MB RAM and 0.1 CPU. The workspace includes 750 free instance hours per month, and the service sleeps after 15 minutes without incoming traffic. Keep the workspace without a payment method or ensure that usage beyond the free allowance cannot trigger a charge. [Render Free limitations](https://render.com/docs/free) · [Compute plans](https://render.com/docs/compute-plans)
- Use a single Neon Free project. Its allowance is 1 GB of storage per project, 100 CU-hours per month per project, and 5 GB of monthly public network transfer. The compute can sleep after five minutes. [Neon plans](https://neon.com/docs/introduction/plans)

The local database measured 1,271,002,803 bytes. The seeded Neon database measured 547,340,288 bytes with full-history caches. The cloud seed loads 99,441 Olist orders, 100,000 Analytics Engineering synthetic orders, 102,726 official UNCTAD observations, and 75,000 separately labeled Modern synthetic orders at seed `20261128`. Modern retains its January 2019–November 2026 simulation window. The import preserves the public sources' original dates and source classifications. [Dataset coverage and provenance](DATASETS.md) · [Publisher terms](ATTRIBUTION.md)

### First deployment

1. In Neon, select **Create project**, choose **Free**, select PostgreSQL 17, and create a project dedicated to CommerceIQ. Choose a region close to Render. Open **Connect** and disable connection pooling to copy the **direct** connection string for the database owner. The application maintains its own small pool. The owner applies Alembic and creates the assistant's restricted PostgreSQL reader. [Neon roles](https://neon.com/docs/manage/roles) · [Secure Neon connections](https://neon.com/docs/connect/connect-securely)
2. From the local project root, seed the dedicated database once. The original input CSVs must be present under `data/raw`. Use a private PowerShell terminal and paste the connection string at the masked prompt.

   ```powershell
   $neonUrl = Read-Host 'Direct Neon connection string' -AsSecureString
   $env:DATABASE_URL = [System.Net.NetworkCredential]::new('', $neonUrl).Password
   $env:COMMERCEIQ_PUBLIC_DEMO = 'true'
   Push-Location backend
   try {
       ..\.venv\Scripts\python.exe -m app.cloud seed
       if ($LASTEXITCODE -ne 0) { throw 'Cloud seed did not finish' }
   } finally {
       Pop-Location
       Remove-Item Env:DATABASE_URL, Env:COMMERCEIQ_PUBLIC_DEMO -ErrorAction SilentlyContinue
       $neonUrl.Dispose()
   }
   ```

   Imports validate the original files, publish each source atomically, and can resume against the same source fingerprints. They precompute the transaction dashboards and full-history analytics. Confirm successful completion before giving guests the site. This step copies the published source data and generated simulation only. The existing local database, users, reports, and custom uploads stay local.
3. In Render, select **New → Blueprint** and connect the GitHub repository `Aditya-garg02/commerceiq-global` on `main` after the deployment files are on that branch. Confirm the preview lists one **Free** web service and zero additional resources. Supply `DATABASE_URL` as a secret and `COMMERCEIQ_ALLOWED_ORIGINS` as the exact intended Vercel HTTPS origin, for example `https://commerceiq-global.vercel.app`. The Docker service runs migrations at startup, binds to Render's `PORT`, and reports database readiness on `/api/health`. [Render Blueprints](https://render.com/docs/blueprint-spec)
4. In the Render service settings, confirm the **Docker Build Context Directory** is `./` and **Dockerfile Path** is `./backend/Dockerfile`. An existing service can retain its previous build context after a Blueprint sync. Copy the Render URL from the service page and open `/api/health` to verify it returns `{"status":"ok"}`. The service root is the public demo.
5. For a separate Vercel frontend, confirm the Render hostname matches the API destination in [frontend/vercel.json](../frontend/vercel.json). In Vercel, select **Add New → Project → Import** for the same GitHub repository, choose the **Hobby** workspace, set **Root Directory** to `frontend`, **Framework Preset** to **Vite**, **Node.js Version** to **24.x**, and production branch to `main`. Install, build, output, and SPA rewrite settings come from `vercel.json`. Update `COMMERCEIQ_ALLOWED_ORIGINS` in Render if Vercel assigns a different production domain. Add a preview origin only when testing that deployment. [Vercel Vite configuration](https://vercel.com/docs/frameworks/frontend/vite)
6. In a fresh browser session, open the production URL and choose **Enter demo**. Check `/api/health`. Test source switching, the world map, charts, forecasts, the assistant, scenarios, supported exports, and direct loading of nested routes on desktop and mobile. Confirm browser API calls stay on the deployed origin. Update the README and GitHub website field if the verified public demo URL changes.

### Public mode and ongoing operations

- Guests have isolated two-hour sessions. The demo allows browsing and temporary personal reports, scenarios, and assistant history. Guest registration, account administration, and CSV/Excel uploads are blocked. Reports allow four stored exports of up to 2 MiB per session. The assistant uses deterministic templates and does not need API keys or Ollama.
- Rate and concurrency limits protect the single worker. For forecasts with more than 200 periods, use a shorter window or a coarser grain. Free-tier cold starts, API limits, and source-specific analytical capabilities affect response times. Raw file previews for built-in sources require the local CSV files. The cloud image serves persisted lineage and validation profiles without bundling those CSVs.
- With the GitHub app connected, Render follows GitHub checks on `main` and watches changes to the application and Docker configuration. A public-repository connection supports manual Blueprint syncs and deployments from the Render dashboard. A Git-connected Vercel project follows the production branch and builds from `frontend`. Keep schema migrations compatible with the previous running release. Store connection details in provider secrets and rotate credentials from Neon and Render. Monitor compute, storage, and transfer in the provider dashboards. Review the API schema at `/api/docs` on the deployed origin.

## Local deployment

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

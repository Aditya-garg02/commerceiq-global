# Contributing

Use the [local setup](README.md#start-on-windows-powershell) and make changes on a branch from `main`. Keep datasets, database exports, private uploads, and local credentials outside Git. Use a small deterministic fixture or the seeded generator when reproducing a bug in a test.

Changes to an analytical result should document its dataset, grain, filters, denominator, and behavior when observations are missing. Preserve source and currency labels across charts and exports. New PostgreSQL changes should use an Alembic migration and be exercised on a fresh schema. For UI changes, check both themes and desktop and mobile layouts.

## Verification

These commands run from the repository root in Windows PowerShell.

```powershell
docker compose up -d --wait db
Push-Location backend
$env:COMMERCEIQ_INTEGRATION = '1'
..\.venv\Scripts\python.exe -m ruff check .
..\.venv\Scripts\python.exe -m ruff format --check .
..\.venv\Scripts\python.exe -m pytest
Pop-Location

npm --prefix frontend run format:check
npm --prefix frontend run lint
npm --prefix frontend run typecheck
npm --prefix frontend run test
npm --prefix frontend run build
```

The standard backend checks use their own PostgreSQL schemas and fixtures. To run the snapshot reconciliation tests, install the [original and generated sources](docs/DATASETS.md#download-and-import) and enable their flags.

```powershell
Push-Location backend
$env:COMMERCEIQ_INTEGRATION = '1'
$env:COMMERCEIQ_OLIST_TEST = '1'
$env:COMMERCEIQ_MODERN_TEST = '1'
$env:COMMERCEIQ_GLOBAL_TEST = '1'
$env:COMMERCEIQ_ASSISTANT_TEST = '1'
$env:COMMERCEIQ_SCENARIO_TEST = '1'
$env:COMMERCEIQ_LINEAGE_TEST = '1'
..\.venv\Scripts\python.exe -m pytest
Pop-Location
```

Run the browser regression against the installed snapshots. The runner starts isolated API and Vite processes and creates a temporary test account.

```powershell
Push-Location backend
$env:COMMERCEIQ_BROWSER = 'msedge'
..\.venv\Scripts\python.exe -m tests.browser_workspace
Pop-Location
```

The browser smoke test generates 200 deterministic synthetic orders inside its own schema. It works with an empty PostgreSQL database and does not require downloaded datasets.

```powershell
Push-Location backend
$env:COMMERCEIQ_E2E_FIXTURE = '1'
$env:COMMERCEIQ_BROWSER = 'msedge'
..\.venv\Scripts\python.exe -m tests.browser_workspace e2e/fixture-smoke.spec.ts
Remove-Item Env:COMMERCEIQ_E2E_FIXTURE
Pop-Location
```

For the same smoke test with Chromium, install it with `npx playwright install chromium` from `frontend` and set `COMMERCEIQ_BROWSER=chromium`. The GitHub workflow installs its browser and OS libraries.

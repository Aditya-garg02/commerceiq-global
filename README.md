# CommerceIQ Global

CommerceIQ is a local sales and customer intelligence workspace for the Brazilian E-Commerce Public Dataset by Olist. It validates nine source files, loads them into PostgreSQL, and serves date-filtered commerce analytics through FastAPI to a React dashboard.

CommerceIQ Global extends the workspace with official UNCTAD market intelligence, a world map and annual economy comparison, and international sales and finance using the Analytics Engineering synthetic dataset. [Global source audit and import commands](docs/GLOBAL_DATA.md)

After signing in, use **Dataset** in the top bar to open Olist Historical, Analytics Engineering, or UNCTAD Market Intelligence. Switching clears the previous source's dates and filters. Use **Browse dataset details…** in the dropdown for coverage, provenance, and import dates. [File-by-file dataset integration audit](docs/DATASET_INTEGRATION_AUDIT.md)

**Phase 1** includes the import, the responsive dark and light application shell, the initial executive dashboard, the dataset inventory, and a data-quality view. The dashboard queries PostgreSQL and reports delivered product sales in BRL.

**Phase 2** adds aligned prior-period trends, customer acquisition and retention, on-time delivery reporting, product and state drill-downs, and filtered CSV exports. Existing workspaces can run `alembic upgrade head` before restarting the API. The new migration uses the existing snapshot.

**Multiple datasets** adds an isolated modern simulation, source-aware analytics, and CSV and Excel imports with preview, mapping, and validation. The dashboard follows the selected dataset's coverage and currency. [Dataset setup and import guide](docs/DATASETS.md)

**Analytics workspace** adds revenue, products, geography, orders, and seller pages, seven forecasting models, and a report builder with PDF, Excel, CSV, and PNG downloads. The first person to set up the local workspace becomes its administrator. [Workspace guide](docs/WORKSPACE.md)

**Customer intelligence** adds an acquisition overview, RFM segments, observed customer value, inactivity monitoring, and weekly and monthly acquisition cohorts. The value page offers a 90-day spending estimate when the historical backtest supports it. [Customer methods](docs/WORKSPACE.md#customer-intelligence)

**AI Business Assistant** runs approved analytics questions with dataset-aware suggestions, linked SQL, personal history, and CSV exports. Template mode runs locally. Ollama and OpenAI are optional question planners. Apply the latest migration before starting the updated API. [Assistant setup and advanced intelligence plan](docs/ADVANCED_INTELLIGENCE.md)

**What-If Business Simulator** models prices, demand, contribution, and break-even using a recorded transaction reference. Compare three demand cases, inspect the waterfall and sensitivity grid, and save or export scenario estimates. [Simulator guide and formulas](docs/ADVANCED_INTELLIGENCE.md#what-if-business-simulator)

## Start on Windows PowerShell

Run this setup once from the project root. Docker Desktop must be running in Linux containers mode. Use Python 3.12 and Node.js 24.

```powershell
Set-Location 'E:\data\new_projects\CommerceIQ'

if (-not (Test-Path -LiteralPath '.env')) {
    $commerceBytes = New-Object byte[] 24
    $commerceGenerator = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try { $commerceGenerator.GetBytes($commerceBytes) } finally { $commerceGenerator.Dispose() }
    $commercePassword = [System.BitConverter]::ToString($commerceBytes).Replace('-', '')
    (Get-Content -Raw -LiteralPath '.env.example').Replace('POSTGRES_PASSWORD=', "POSTGRES_PASSWORD=$commercePassword") |
        Set-Content -Encoding ascii -LiteralPath '.env'
}

docker compose up -d --wait db
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.lock

Push-Location backend
..\.venv\Scripts\python.exe -m alembic upgrade head
..\.venv\Scripts\python.exe -m app.ingestion.load
Pop-Location

Push-Location frontend
npm ci
Pop-Location
```

Open two PowerShell windows. Start the API in the first window.

```powershell
Set-Location 'E:\data\new_projects\CommerceIQ\backend'
..\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Start the web app in the second window.

```powershell
Set-Location 'E:\data\new_projects\CommerceIQ\frontend'
npm run dev
```

Open CommerceIQ and create the first administrator account using a password of at least 12 characters. Existing installations should install the updated lockfile, run `alembic upgrade head`, and restart the API before opening CommerceIQ. Keep both server windows running while you use the app. On later runs, start the database if needed and use the two server commands. The import command leaves the existing snapshot in place when all nine checksums match. [Open CommerceIQ](http://127.0.0.1:5173/) · [Interactive API documentation](http://127.0.0.1:8000/api/docs)

If the page reports that it could not reach the API, check [API health](http://127.0.0.1:8000/api/health). If the health page is unreachable, run the FastAPI command above and select **Try again** in the dashboard. Your imported data persists in the PostgreSQL volume.

## Source data

Extract the nine original Olist CSV files into `data/raw/olist/`. The importer accepts an alternate folder through `--source`. To inspect the schema, missing values, and relationships without a database connection, run `..\.venv\Scripts\python.exe -m app.ingestion.profile` from `backend`. [Olist dataset on Kaggle](https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce)

The full date range reads from the earliest and latest purchase timestamps in the import. Date and category, customer state, seller, order status, and payment filters update the same underlying query. Use Ctrl+K to find workspace pages, click a headline metric to inspect its trend, or select a category or state to filter the dashboard.

[Phase 2 period comparison](docs/screenshots/phase-2-comparison.png) · [Phase 1 desktop dashboard](docs/screenshots/executive-dashboard.png) · [Phase 1 mobile dashboard in light mode](docs/screenshots/dashboard-mobile-light.png)

[Modern synthetic dashboard](docs/screenshots/modern-dataset.png) · [Dataset selector](docs/screenshots/dataset-selector.png)

[Global market desktop view](docs/screenshots/global-markets-desktop.png) · [International sales tablet view](docs/screenshots/global-sales-tablet.png) · [Global market phone view](docs/screenshots/global-markets-mobile.png)

### Obsidian Intelligence

[Global Intelligence at 1920×1080](docs/screenshots/obsidian-markets-1920x1080.png) · [1440×900](docs/screenshots/obsidian-markets-1440x900.png) · [1280×800](docs/screenshots/obsidian-markets-1280x800.png) · [Tablet](docs/screenshots/obsidian-markets-834x1194.png) · [Phone](docs/screenshots/obsidian-markets-412x915.png) · [Light theme](docs/screenshots/obsidian-markets-light-1440x900.png)

[Executive dashboard](docs/screenshots/obsidian-executive-1440x900.png) · [International finance](docs/screenshots/obsidian-finance-1440x900.png) · [RFM segments](docs/screenshots/obsidian-rfm-1440x900.png) · [Cohort heatmap](docs/screenshots/obsidian-cohort-1440x900.png)

### Global Intelligence Command Center

Open **Global Intelligence** and select the fullscreen icon in the header for a sidebar-free view. The reporting-year control is in the header. Select an economy on the map or in the rankings to inspect its UNCTAD series. The heatmap shows eight periods around the selection and offers **All years** for the complete series. [Open the command center](http://127.0.0.1:5173/markets?dataset=unctad)

[Fullscreen at 1920×1080](docs/screenshots/command-center-1920x1080.png) · [Fullscreen at 1440×900](docs/screenshots/command-center-1440x900.png)

## Checks

With PostgreSQL running and the full Olist snapshot imported, run the backend tests from the backend directory.

```powershell
$env:COMMERCEIQ_INTEGRATION = '1'
$env:COMMERCEIQ_OLIST_TEST = '1'
$env:COMMERCEIQ_MODERN_TEST = '1'   # Enable after generating the default 500,000-order dataset.
$env:COMMERCEIQ_GLOBAL_TEST = '1'   # Enable after loading both global sources.
..\.venv\Scripts\python.exe -m ruff check .
..\.venv\Scripts\python.exe -m ruff format --check .
..\.venv\Scripts\python.exe -m pytest
```

Run the frontend static and unit checks from the frontend directory.

```powershell
npm run format:check
npm run lint
npm run test
npm run build
```

Run browser tests from `backend` with PostgreSQL, Olist, Modern E-Commerce, and both global sources available. The runner uses a temporary schema, random server ports, and a temporary user account.

```powershell
$env:COMMERCEIQ_BROWSER = 'msedge'
..\.venv\Scripts\python.exe -m tests.browser_workspace
```

## Project documentation

- [Development progress](DEVELOPMENT_PROGRESS.md) and [changelog](CHANGELOG.md)
- [Dataset profile](docs/OLIST_PROFILE.md) and [database design](docs/DATABASE_DESIGN.md)
- [Dataset catalog, simulation, and uploads](docs/DATASETS.md)
- [Global sources, methodology, and imports](docs/GLOBAL_DATA.md)
- [Analytics methodology](docs/ANALYTICS_METHODOLOGY.md) and [API reference](docs/API_REFERENCE.md)
- [Sales, forecasts, reports, and accounts](docs/WORKSPACE.md)
- [Project report](docs/PROJECT_REPORT.md), [learning guide](docs/LEARNING_GUIDE.md), and [viva questions](docs/VIVA_QUESTIONS.md)
- [Local deployment](docs/DEPLOYMENT.md)

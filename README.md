# CommerceIQ Global

**Enterprise Sales, Customer & Market Intelligence Platform**

[![Live Demo](https://img.shields.io/badge/Live_Demo-CommerceIQ_Global-6d28d9)](https://commerceiq-global-api-aditya-garg02.onrender.com/)

[Open the public demo](https://commerceiq-global-api-aditya-garg02.onrender.com/) and choose **Enter demo**. The first visit after inactivity can take about a minute while the free service starts.

![UNCTAD market intelligence in the CommerceIQ Global Command Center](docs/screenshots/global-command-center.png)

![React](https://img.shields.io/badge/React-19-087ea4)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178c6)
![ECharts](https://img.shields.io/badge/Apache_ECharts-6-aa344d)
![Python](https://img.shields.io/badge/Python-3.12-3776ab)
![FastAPI](https://img.shields.io/badge/FastAPI-REST-009688)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-4169e1)
![Docker Compose](https://img.shields.io/badge/Docker_Compose-local_database-2496ed)

CommerceIQ Global turns transaction files and official market statistics into a source-aware analytics workspace. A sales analyst can investigate changes in revenue and profitability, a customer analyst can compare repeat buying and cohorts, and a decision maker can try pricing assumptions against an observed reference. The dataset selector keeps each analysis tied to its own records, currency, coverage, and provenance.

[Features](#implemented-features) · [Screenshots](docs/SCREENSHOTS.md) · [Setup](#start-on-windows-powershell) · [Data](docs/DATASETS.md) · [API](docs/API_REFERENCE.md) · [Cloud deployment](docs/DEPLOYMENT.md#cloud-portfolio-demo)

## Project highlights

| Measure | Verified local snapshot |
| --- | --- |
| Supported sources | 4 built-in datasets and a custom CSV or Excel import workflow |
| Real transaction data | 99,441 anonymized Brazilian marketplace orders |
| Synthetic transaction data | 600,000 orders across two separately labeled datasets |
| Official market data | 102,726 UNCTAD observations across two series, including source rows with missing values |
| Forecasting | 7 models with walk-forward comparison |
| Implemented feature groups | 12, listed below |
| Local verification | 46 backend tests, 5 frontend unit tests, 43 desktop and mobile browser workflows |

Counts describe the validated snapshot. A fresh clone has an empty database until you generate or import data.

## Implemented features

| Area | What it does |
| --- | --- |
| Global market intelligence | Interactive UNCTAD world map, reporting-year and economy filters, rankings, market comparison, reporting heatmap |
| Enterprise sales analytics | Executive KPIs and period comparisons, revenue, product and seller rankings, geography, orders and delivery |
| Financial analytics | Merchandise costs and margins, discounts, payment attempts, order-level refunds and collection totals where supported |
| Customer intelligence | Acquisition and repeat buyers, RFM segments, observed value, inactivity, validated group spending estimates when available |
| Cohort analytics | Weekly and monthly acquisition, buyer and revenue retention, observation-aware heatmaps |
| Forecasting | Naïve, seasonal naïve, moving average, exponential smoothing, Holt–Winters, ARIMA and seasonal ARIMA |
| AI Business Assistant | Supported questions in plain language, inspected SQL, charts, history, saved questions and CSV exports |
| Business scenario simulation | Adjustable price, demand and cost assumptions, break-even, side-by-side cases, sensitivity and profit waterfall, personal saved scenarios |
| Data engineering | Transactional ingestion, CSV and Excel mapping and validation, provenance, freshness, source profiles and interactive lineage |
| Advanced analytics | Order distributions, descriptive statistics, rule-based insights and marketing channel sales where recorded |
| Reporting | Configurable templates with previews, personal report history, PDF, Excel, CSV and chart PNG where supported |
| Security and access management | Administrator and analyst accounts, server-side sessions, isolated data sources and owner-scoped saved work |

## Application gallery

The Command Center above visualizes official UNCTAD observations. These additional screenshots come from the local application with imported datasets and a temporary verification account.

### Executive and sales analytics

![Executive dashboard with recorded Olist sales, orders and acquisition trends](docs/screenshots/executive-dashboard.png)

### Customer and cohort intelligence

![Acquisition cohorts and observed retention in CommerceIQ](docs/screenshots/cohort-retention.png)

### Forecasting and business assistance

![Sales forecast with observed values and model estimates](docs/screenshots/forecasting.png)

### Scenario modeling and data engineering

![Data Lineage graph tracing Olist revenue to source tables](docs/screenshots/data-lineage.png)

[Full screenshot gallery](docs/SCREENSHOTS.md)

## System architecture

```mermaid
flowchart LR
    UI[React and ECharts] -->|Session cookie and scoped requests| API[FastAPI]
    API --> Analytics[SQL analytics services]
    API --> Forecast[Forecasting and backtests]
    API --> Assistant[Assistant query planner]
    API --> Reports[Reports and exports]
    Assistant -. optional plan .-> Models[Ollama or OpenAI]
    Assistant --> Analytics
    Forecast --> Store[SQLAlchemy and psycopg]
    Reports --> Analytics
    Analytics --> Store
    Store --> PG[(PostgreSQL 17)]
    Ingest[Dataset import and validation] -->|Transactional COPY| PG
```

```mermaid
flowchart LR
    Sources[CSV, Excel or seeded generation] --> Validation[Validate fields, values and relationships]
    Validation --> ETL[Type and normalize records]
    ETL --> PG[(Scoped PostgreSQL tables and manifest)]
    PG --> SQL[Aggregations and analytical models]
    SQL --> API[FastAPI responses]
    API --> Output[Dashboards, charts and reports]
```

The central transaction relationships below describe Olist-shaped sources. Native international transactions and official market observations have separate storage. [Architecture](docs/ARCHITECTURE.md) · [Database design and additional relationships](docs/DATABASE_DESIGN.md)

```mermaid
erDiagram
    CUSTOMERS ||--o{ ORDERS : orders
    ORDERS ||--o{ ORDER_ITEMS : contains
    ORDERS ||--o{ ORDER_PAYMENTS : paid_by
    ORDERS ||--o{ ORDER_REVIEWS : reviewed_by
    PRODUCTS ||--o{ ORDER_ITEMS : sold_as
    SELLERS ||--o{ ORDER_ITEMS : fulfills
    ORDER_ITEMS ||--o| ORDER_REFUNDS : refunded_by
```

## Datasets

| Source | Authenticity and size | Coverage | Geography and units |
| --- | --- | --- | --- |
| Olist Historical | Anonymized original transactions, 99,441 orders | 2016-09-04 to 2018-10-17 | Brazil, BRL |
| Modern E-Commerce | Seeded simulation, 500,000 orders | 2019-01-01 to 2026-11-30 | Simulated Brazilian marketplace, BRL |
| Analytics Engineering | Imported v1.0.1 synthetic transactions, 100,000 orders | 2023-01-01 to 2025-12-31 | Australia, Canada, Germany, UK, US, USD |
| UNCTAD Market Intelligence | Official aggregates, 102,726 source rows | Reporting years 2012–2024 | Multi-economy, current USD millions and percentages in the comparison view |
| Custom uploads | User-supplied CSV or XLSX | Determined at import | Declared currency and mapped location fields |

Select **Dataset** in the top navigation. Changing sources resets the previous source's dates and filters. [Downloads, filenames and exact import commands](docs/DATASETS.md) · [File-by-file audit](docs/DATASET_INTEGRATION_AUDIT.md)

## Start on Windows PowerShell

Install Git, Python 3.12, Node.js 24 with npm, and Docker Desktop with the Compose plugin. Start Docker Desktop in Linux containers mode.

```powershell
git clone https://github.com/Aditya-garg02/commerceiq-global.git
Set-Location commerceiq-global

if (-not (Test-Path -LiteralPath '.env')) {
    $commerceBytes = New-Object byte[] 24
    $commerceGenerator = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try { $commerceGenerator.GetBytes($commerceBytes) } finally { $commerceGenerator.Dispose() }
    $commercePassword = [System.BitConverter]::ToString($commerceBytes).Replace('-', '')
    (Get-Content -Raw -LiteralPath '.env.example').Replace(
        "POSTGRES_PASSWORD=", "POSTGRES_PASSWORD=$commercePassword"
    ) | Set-Content -Encoding ascii -LiteralPath '.env'
}

docker compose up -d --wait db
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.lock

Push-Location backend
..\.venv\Scripts\python.exe -m alembic upgrade head
..\.venv\Scripts\python.exe -m app.datasets.simulate --orders 500000 --seed 20261128
Pop-Location

npm --prefix frontend ci
```

The generation command builds **Modern E-Commerce** locally. To use your other choices, download the original files and run the matching importer. [Dataset setup](docs/DATASETS.md#download-and-import)

Open two terminals from the repository root. Start FastAPI in the first.

```powershell
Set-Location backend
..\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Start Vite in the second.

```powershell
npm --prefix frontend run dev
```

Create the first administrator at [http://127.0.0.1:5173](http://127.0.0.1:5173/) and pick the generated or imported dataset. Keep both processes running. Compose manages PostgreSQL and persists it in a named volume. The API and frontend run as host processes. [macOS and Linux setup](docs/DEPLOYMENT.md#macos-and-linux) · [Troubleshooting](docs/DEPLOYMENT.md)

## API and tests

[OpenAPI in Swagger UI](http://127.0.0.1:8000/api/docs) · [Health check](http://127.0.0.1:8000/api/health) · [Endpoint reference](docs/API_REFERENCE.md)

- `GET /api/datasets` and `GET /api/dashboard` return the authorized source catalog and scoped executive metrics.
- `GET /api/markets` and `GET /api/international` serve official market statistics and native international sales separately.
- `GET /api/forecast`, `POST /api/assistant/ask`, `GET /api/scenarios/baseline`, and `GET /api/lineage` support the advanced views.

```powershell
# Run from the repository root with PostgreSQL running.
Push-Location backend
$env:COMMERCEIQ_INTEGRATION = '1'
..\.venv\Scripts\python.exe -m ruff check .
..\.venv\Scripts\python.exe -m pytest
Pop-Location
npm --prefix frontend run test
npm --prefix frontend run typecheck
npm --prefix frontend run build
```

GitHub Actions defines backend and frontend checks and a browser smoke test with a generated fixture. The full local suite exercises the imported snapshots separately. [Test commands and fixture setup](CONTRIBUTING.md#verification) · [Development progress](DEVELOPMENT_PROGRESS.md)

## Project structure

```text
backend/
  app/                 FastAPI, ingestion, analytics, assistant, reporting and lineage
  migrations/          Alembic revisions
  tests/               Pytest and isolated browser workspace runner
frontend/
  src/                 React pages, reusable charts and application shell
  e2e/                 Playwright workflows
  public/              Bundled map and branding assets
docs/                  Methodology, dataset guides and application screenshots
.github/workflows/     CI checks
docker-compose.yml     Local PostgreSQL service
```

## Security, privacy, and limits

Workspace sessions use HTTP-only cookies and server-side token digests. Custom datasets and saved work follow account permissions. Assistant questions use approved parameterized queries with restricted PostgreSQL grants. Configure optional providers and database credentials locally via `.env`.

Historical coverage ends with each import. Synthetic transactions and scenarios are labeled separately from real data. Forecasts are estimates evaluated on historical windows. UNCTAD aggregates cannot support customer cohorts or unit economics. The local Assistant works in template mode, and optional model planning needs its provider configured. Lineage represents maintained dependencies for registered metrics. Deployment was verified locally.

## Roadmap

Custom Dashboard Builder, a dedicated ML Explainability Center, Intelligent Alert Center, and event-based Marketing Funnel Analytics are planned. [Milestones](docs/ADVANCED_INTELLIGENCE.md#final-five-modules)

## Author, license, and acknowledgements

Portfolio project by [Aditya-garg02](https://github.com/Aditya-garg02).

The application source has no separate open-source license assigned. Third-party libraries, map assets and datasets retain their individual terms. The repository includes ingestion and generation code, and data can be obtained from the original publishers. [Licenses and attribution](docs/ATTRIBUTION.md)

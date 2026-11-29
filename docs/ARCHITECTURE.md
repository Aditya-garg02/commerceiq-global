# Architecture

CommerceIQ Global is a local application with a React frontend, a FastAPI HTTP API, and PostgreSQL. Vite proxies `/api` to FastAPI during development. TanStack Query caches results in the browser by source and filter scope. ECharts renders maps, plots, and the lineage graph. Router-level loading keeps individual views independent.

```mermaid
flowchart TB
    Browser[React workspace] --> API[FastAPI and session authorization]
    API --> Catalog[Catalog and dataset resolver]
    API --> Query[Parameterized analytical SQL]
    API --> Forecast[Forecasting and statistical evaluation]
    API --> Scenario[Deterministic scenario calculator]
    API --> Lineage[Registered lineage metadata]
    API --> Assistant[Approved assistant intent planner]
    API --> Reports[Reports and exports]
    Assistant -. optional planning .-> Model[Ollama or OpenAI]
    Assistant --> Query
    Reports --> Query
    Forecast --> Query
    Query --> PG[(PostgreSQL)]
    Catalog --> PG
    Lineage --> PG
    Scenario --> PG
    Imports[Validated local CSV, XLSX and synthetic generator] --> PG
```

## Data flow and boundaries

- **Ingestion** validates source formats, values, keys, relationships, and digests before publishing a snapshot through PostgreSQL COPY. Imports write their manifest and analytical tables transactionally. Custom uploads retain mapped data and metadata. Generated transactions retain their seed and generator version.
- **Dataset resolution** maps the selected ID to an existing authorized snapshot. Olist-shaped sources use separate schemas. UNCTAD and Analytics Engineering have their own typed relations and analytical routes. Reports and forecasts use the registered source semantics and coverage.
- **Queries** use parameterized PostgreSQL statements. Services aggregate by order, item, customer or reporting economy, then return analytical results. Full-history transaction results can be cached with a snapshot fingerprint and analytics version.
- **Intelligence tools** reuse source metadata. The Assistant compiles typed intents to approved SQL and runs them as a restricted read-only role. Scenario calculations combine an imported reference with explicit assumptions. Lineage uses manifests and maintained edges to show registered dependencies.
- **Reporting** consumes existing analytical services and binds exports to an account, dataset and filter scope. Generation is performed by the application. The browser receives a file with its source context.

The application uses Docker Compose to run PostgreSQL. FastAPI and Vite are local host processes. [Database relationships](DATABASE_DESIGN.md) · [Local deployment](DEPLOYMENT.md)

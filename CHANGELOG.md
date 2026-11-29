# Changelog

## Portfolio publication preparation

- Reorganized the README, dataset downloads, installation and architecture documentation. Added publisher attribution and a gallery of rendered application screenshots.
- Expanded local file exclusions and added a GitHub Actions browser smoke test that uses a generated dataset in an isolated PostgreSQL schema.

## Advanced intelligence

- Added the AI Business Assistant with approved query templates, optional model planning, isolated PostgreSQL execution, result charts, SQL inspection, saved questions, and CSV exports.
- Added the What-If Business Simulator with scoped transaction references, editable assumptions, demand cases, unit economics, price sensitivity, private saved scenarios, and PDF and CSV exports.
- Added Interactive Data Lineage with dataset-scoped graph tracing, SQL and formula inspection, verified sample previews, and PNG and JSON exports.
- Committed authentication changes before returning the session cookie so immediate authenticated requests see the new session.

## Obsidian Intelligence

- Rebuilt Global Intelligence around a world map, a six-metric strip, an economy trend, reported sales contribution, and an interactive reporting history.
- Added category contribution, a product treemap, and acquisition charts to the executive dashboard. Added a sales seasonality heatmap, margin trend, and discount-versus-margin scatter plot.
- Added RFM distribution and revenue mix, a sampled buyer spending histogram, and a cohort scale that distinguishes follow-up retention, observed zeros, and unavailable periods.
- Updated dark and light themes, navigation, chart inspection, and shared data grids.

## CommerceIQ Global

- Added validated, separate UNCTAD market and Analytics Engineering international sales imports and data views.
- Added an interactive world choropleth, annual country comparison and rankings, and a native international sales and finance dashboard.
- Refreshed the executive dashboard, responsive navigation, KPI sparklines, source selector, and shared dark and light styling.
- Moved the dataset selector into the persistent top navigation and reset prior source filters on switching. Verified the Olist, Analytics Engineering, and UNCTAD imports against the extracted files.

## Customer intelligence

- Added a dedicated buyer overview with acquisition, order gaps, and geography.
- Added pseudonymous buyer-level RFM, historical value ranking, and configurable descriptive inactivity bands.
- Added an optional 90-day spending estimate with chronological validation and sparse-data handling.
- Added weekly and monthly cohort comparison, a metric-switchable heatmap, repeat purchase summaries, and source-labeled CSV exports.

## Analytics workspace

- Added dedicated revenue, products, geographic, orders, and seller analytics scoped to the selected dataset.
- Added configurable forecasts with seven models, chronological backtests, forecast diagnostics, and model-based intervals where supported.
- Added six report templates, configurable columns, previews, saved configurations, and PDF, Excel, CSV, and PNG exports with provenance.
- Added first-run administrator setup, analyst accounts, session authentication, and ownership controls for uploads and report files.

## Multiple dataset workspace

- Added isolated, labeled historical, simulated, and custom CSV or Excel data sources.
- Added a reproducible 500,000-order simulation and dataset-scoped segments, cohorts, forecasts, statistics, and economics.
- Added dataset-aware date presets, source information, and provenance in custom and synthetic exports.

## Phase 2 · Executive dashboard

- Added first-purchase history, distinct first-time and returning buyers, bucket-level retention, and delivery comparisons.
- Added aligned prior-period trends and metric inspection, along with regional and product drill-downs and filtered CSV exports.
- Added comparison fixtures and desktop and mobile coverage for the new dashboard workflows.

## 0.1.0 · Phase 1 foundation

- Added a PostgreSQL 17 schema, Alembic migration, Olist profiler, and transactional nine-file importer.
- Added a FastAPI dashboard and read-only dataset endpoints backed by the imported snapshot.
- Added the CommerceIQ dark and light workspace, executive dashboard, date and commerce filters, trend inspection, CSV export, insights, and data-quality views.
- Added SQL comparison fixtures, complete-dataset reconciliation tests, browser workflows, local setup, and learning documentation.

# CommerceIQ development progress

## Phase 1 implementation plan

1. Verify the Windows toolchain and profile the nine original Olist files.
2. Create the PostgreSQL schema and implement a validated, transactional import.
3. Connect an initial SQL dashboard and dataset inventory to FastAPI.
4. Build the responsive frontend shell, theme, search, filters, and charts.
5. Test the load and dashboard against fixtures and the complete dataset. Document the results and PowerShell setup.

## Phase 1 complete · 28 November 2026

- Verified Python 3.12.10, Node.js 24.21.0, npm 11.19.0, Git 2.55.0.windows.5, Docker CLI and engine 29.9.3, Docker Compose 5.7.0, and PostgreSQL 17.12.
- Validated and imported all nine original Olist CSVs. PostgreSQL contains 1,550,922 source rows across the nine tables, with no unmatched declared foreign keys. Order coverage runs from 4 September 2016 to 17 October 2018.
- Added an Alembic migration, typed ingestion, SHA-256 source checks, transactional COPY, and duplicate snapshot detection. Kept all source rows, including repeated geolocation observations and review IDs. File profiles document missing values, relationship keys, and known source exceptions.
- Built a React, TypeScript, Vite, and Tailwind frontend with Radix and shadcn-style primitives, a collapsible sidebar, responsive navigation, persistent themes, search, an import notification, and dataset and quality views.
- Built a FastAPI and PostgreSQL executive dashboard with ten metrics, URL-backed commerce filters, comparable periods where available, interactive trends, category and state rankings, status breakdown, product rankings, deterministic insights, and trend CSV export.
- Reconciled the dashboard against the source CSVs. The full snapshot contains 99,441 orders, 96,096 permanent customer IDs, and R$13,221,498.11 in delivered product sales.
- Passed 9 Pytest tests, 3 Vitest tests, and 4 Playwright workflows using desktop and mobile viewports in Edge. Ruff lint and format, npm lint and format checks, TypeScript, the Vite production build, and Compose configuration validation passed.
- Added local PowerShell instructions, database and API documentation, metric definitions, screenshots, the changelog, and a GitHub Actions workflow. The checks ran locally. The workflow has no hosted run in this workspace.

## Phase 2 implementation plan

- Extend the dashboard SQL with first-purchase history, delivery performance, retention detail, and aligned comparative time series.
- Connect the new analytics to metric inspection, regional rankings, filtered exports, and business insights.
- Validate the migration, historical boundaries, and filter results against fixtures and the full Olist snapshot.

## Phase 2 complete · 28 November 2026

- Applied migration `0002_customer_first_purchases` to the existing Olist database. An indexed view records each permanent customer's first observed delivered purchase and refreshes transactionally on a fresh import.
- Extended the dashboard API and SQL with first-time and returning buyers, on-time and late deliveries, retained and prior buyer counts, and aligned period comparisons. Unavailable comparison rates remain null.
- Added interactive acquisition, retention, and delivery panels, inspection tables for KPI trends and comparisons, all-state sales shares, product drill-down, and five filtered CSV exports.
- Updated the insights rules, KPI definitions, API reference, and project documentation. Captured the comparison view in Edge.
- Passed 10 Pytest tests, 5 Vitest tests, and 6 Playwright workflows across desktop and mobile. Ruff, Prettier, ESLint, TypeScript, and the Vite production build passed.
- Reconciled full-snapshot sales, orders, buyer counts, and delivery results against the original CSVs. Category and state sales sum to the same R$13,221,498.11 in delivered product sales. The source snapshot contains 93,358 first-time delivered buyers across its full observed range.
- Reloaded the local API and verified the running frontend with the applied migration.

## Multiple dataset implementation plan

1. Add isolated storage and a catalog while preserving the existing Olist analytics.
2. Generate and load a seeded modern simulation, then verify its totals and foreign keys.
3. Implement schema-mapped CSV and Excel preview, validation, and import.
4. Connect dataset switching and provenance to every analytics view and validate all three data sources.

## Multiple dataset upgrade complete · 28 November 2026

- Applied migrations `0003_dataset_registry` and `0004_dataset_analytics_cache`. Historical Olist kept its original tables and dates. Its full view reconciled to 99,441 orders and R$13,221,498.11 in delivered product sales.
- Loaded 500,000 synthetic orders from January 2019 through November 2026 with seed 20261128. The installed simulation has 316,900 customer records, 654,901 line-item rows, 505,873 payments, 230,076 reviews, and 28,729 refunds. Payments reconcile to line charges plus freight.
- Added an isolated CSV and Excel import workflow with worksheet preview, field mapping, row validation, and transactional publishing. Verified commit and retry with an isolated test database.
- Added the global dataset selector, coverage-aware date presets, data source details, provenance badges, and synthetic and custom export labels.
- Scoped dashboards, insights, rule-based segments, monthly cohorts, baseline forecasts, order statistics, and profit and marketing views to the active dataset.
- Precomputed versioned full-history queries from each installed snapshot. Filtered analytics continue to run against the selected source.
- Passed 16 backend tests, 5 frontend unit tests, and 12 desktop and mobile Playwright workflows. Static checks, the production build, and synthetic export provenance checks passed.
- Added the dataset operations and mapping guide, API documentation, and dashboard and selector screenshots.

## Analytics workspace · 28 November 2026

- Added dedicated revenue, product, geography, order, and seller views with shared filters, downloadable tables, and product, seller, and state drill-downs.
- Added seven forecast models, complete-period training, walk-forward metrics, residuals, and model-based prediction intervals for ARIMA and seasonal ARIMA where available. Verified an ARIMA forecast using 47 complete months of synthetic history.
- Added six report types with configurable columns and charts, preview, saved configurations, and PDF, Excel, CSV, and PNG downloads. Reconciled the January–March 2018 executive report to BRL 2,704,438.38 in Olist delivered product sales and visually checked the PDF.
- Applied `0005_workspace_access` to the local database. Added first-admin setup, administrator and analyst roles, server-side sessions, private custom datasets, and personal report history. Verified first-run account creation, dataset ownership, report downloads, and logout in isolated schemas.
- Passed 19 backend tests, 5 frontend unit tests, and 18 desktop and mobile browser workflows. Ruff, Prettier, ESLint, TypeScript, the production build, and Compose configuration checks passed. The original Olist totals and independent 500,000-order synthetic dataset still reconcile.
- Updated the startup guide, workspace guide, API reference, database design, and changelog. The local preview opens at administrator setup.

## Master plan continuation · 28 November 2026

1. Complete the customer intelligence phase with an overview, buyer-level RFM and value, inactivity thresholds, and an expanded cohort workspace. Validate against known fixtures, both built-in snapshots, and browser workflows.
2. Extend advanced analytics with market-basket rules, anomaly detection, and the statistics lab.
3. Finish the data studio and build the SQL workspace with a separate read-only query boundary.
4. Validate production packaging, accessibility, deployment procedures, and portfolio documentation.

### Customer intelligence milestone

- Added dataset-scoped customer overviews with new and returning buyers, repeat order rates, observed spending, purchase gaps, and geographic distribution.
- Added tie-aware RFM scoring, buyer detail and observed value rankings, an interactive scatter plot, and configurable descriptive inactivity bands.
- Added monthly and weekly cohort retention and revenue, comparison curves, time to second purchase, an expanded heatmap, and CSV with source provenance. Partial follow-up periods stay unavailable.
- Added a future-spending validation workflow. The checked Olist holdout had 117 of 36,204 buyers with positive follow-up spending, so it displayed historical value and the model limitation. The checked 2019–2020 synthetic window reduced holdout RMSE by 0.55%, below the published 1% threshold for showing estimates.
- Rewrote a slow cohort query to use partitioned buyer activity. Verified both interval choices against the full 500,000-order snapshot and its last 90 days.
- Precomputed exact full-history customer overviews and cohort results for the two built-in snapshots. Verified live Olist customer metrics in the local preview.
- Passed 22 backend tests, 5 frontend unit tests, and 22 desktop and mobile browser workflows. Ruff, Prettier, ESLint, TypeScript, and the production build passed.
- Optional clustering and customer-level inactivity prediction remain open. Descriptive inactivity and group spending validation are available today.

## Local startup fix

- Restored the FastAPI process after Vite was started on its own. The existing PostgreSQL snapshot remained available.
- Added a specific dashboard error for an unreachable backend and documented the health check and recovery steps.

## CommerceIQ Global · dataset and design upgrade

1. Audit the extracted files and load the two new sources using typed tables and independent hashes.
2. Refresh the application shell, executive dashboard, components, and dataset selector using the supplied visual references.
3. Add market and international sales views scoped to their own sources. Validate their calculations, overlays, data exports, and breakpoints.

- Applied migration `0006_global_sources`. Loaded 102,726 UNCTAD rows, and separately loaded the six Analytics Engineering tables with 100,000 orders. Both imports validate keys and records and detect identical imports. Original Olist, Modern E-Commerce, and user-uploaded datasets retain their own tables.
- Added a country map, rankings, annual market comparison, and reporting coverage for the comparable UNCTAD series. The 2024 USD series includes 38 reporting economies after removing the EU aggregate.
- Added a country view, merchandise margin, discounts, costs, payment attempts, and order-level refunds for the imported synthetic Analytics Engineering dataset. The full-period totals reconcile to USD 58,719,861.14 in merchandise sales and USD 3,387,902.65 in refunds.
- Updated the navigation, source selection, executive KPI sparklines, sales map, tables, and shared dark and light tokens. These views use the currently selected data source.
- Added PDF and Excel exports for selected UNCTAD comparisons and provenance-labeled CSV for country rankings. Reconciled test report contents against the imported observations.
- Reviewed Edge at 1,440 px, 834 px, and 412 px wide. Refined the map fit and currency labels, made the tablet chart grid denser, and compacted the phone date controls. The map ignores zero-sized containers during navigation to accommodate the installed ECharts release. [ECharts map resize issue](https://github.com/apache/echarts/issues/21706)
- Passed 25 backend tests, 5 frontend unit tests, and 26 desktop and mobile regression workflows. Prettier, Ruff, ESLint, TypeScript, and the production build passed.
- The original broader roadmap still includes advanced SQL, market-basket analysis, anomaly detection, deeper statistical and model validation, and production deployment. The new datasets use dedicated views for the source facts they contain.

## Dataset integration audit · 28 November 2026

- Compared every CSV in the three raw folders with the active PostgreSQL import. All 17 file checksums and row counts matched. The audit records each file's schema, dates, currency, geographic scope, and blank counts. [Dataset integration audit](docs/DATASET_INTEGRATION_AUDIT.md)
- Confirmed migration `0006_global_sources` is current. Re-ran both global importers, which validated the sources and recognized the installed snapshots. Olist has 1,550,922 source rows, including 99,441 orders from 2016-09-04 to 2018-10-17. Analytics Engineering has 472,035 source rows, including 100,000 synthetic orders from 2023-01-01 to 2025-12-31. UNCTAD has 102,726 official source rows spanning reporting years 2012–2024.
- Moved dataset switching into the sticky **Dataset** dropdown in the top navigation on desktop and mobile. It remains visible with the sidebar collapsed. Switching clears prior dates, country and market filters, and other source-scoped URL parameters. The dropdown also links to source details and the existing upload flow.
- Verified that the dashboards use each source's own data and currency, and that UNCTAD hides customer analytics and redirects incompatible customer URLs to annual market intelligence.
- Passed 25 backend tests, 5 frontend unit tests, and 30 desktop and mobile browser workflows. Ruff, Prettier, ESLint, TypeScript, and the production build passed. Inspected the dropdown and source dashboards at desktop, tablet, and phone widths.

## Obsidian Intelligence visual transformation

- Rebuilt the shared palette, desktop and mobile shell, grouped navigation, KPI cards, chart controls, and data grids. Existing dashboard scope, authenticated navigation, and downloads use their established routes.
- Made the UNCTAD map the center of a 12-column layout. KPI cards, geographic highlights, reporting history, and ranking controls use published observations. Map highlights sit at the mapped economies' geographic centers. The contribution chart uses the selected set of reported USD values.
- Added executive category and product mix, buyer acquisition, sales seasonality, and financial margin views using the existing API fields. The category scatter uses discount share of gross merchandise sales on the horizontal axis and the reported gross margin on the vertical axis.
- Added matched RFM colors across mix charts and buyer scatter, and a spending histogram labeled with its sample size. The cohort heatmap colors follow-up intensity independently of acquisition values, while text distinguishes observed zeros from unavailable periods.
- The redesign is isolated to frontend presentation. Documentation links actual app screenshots at 1920×1080, 1440×900, 1280×800, 834×1194, and 412×915 with an additional light theme capture.
- The full regression run passed all 34 desktop and mobile workflows against the local snapshots. The workflows cover source switching, original KPI values, filtering, customer analytics, forecasts, and CSV, PDF, and other report exports. All five frontend unit tests passed.

## Global Intelligence Command Center

- Saved the pre-redesign source at local Git checkpoint `d52b724` in `.runtime/command-center-checkpoint-20261128-212930.git`. The isolated checkpoint excludes credentials, raw datasets, and runtime files.
- Rebuilt Global Intelligence as a compact midnight-blue command center. The center occupies approximately half the desktop width and combines the world map, economy readout, continent filters, and reporting heatmap. The header shows provenance, source coverage, and the selected reporting year.
- Used the existing world boundaries to clip an animated-marker map and canvas dot mesh. Markers identify observations in the current scope. The market API supplies economy-level aggregates, so the background grid and rings serve as decoration.
- Kept the UNCTAD measure, geography and year controls, comparison history, and report exports on their established APIs. Changing datasets exits fullscreen and opens the appropriate workspace.
- Captured the actual application at 1920×1080 and 1440×900 in fullscreen mode. [1920×1080](docs/screenshots/command-center-1920x1080.png) · [1440×900](docs/screenshots/command-center-1440x900.png)
- Passed 36 desktop and mobile browser workflows and five frontend unit tests. The browser checks covered country clicks and taps, map zoom, fullscreen, reporting filters, the complete history toggle, exports, and dataset switching. Prettier, ESLint, TypeScript, and the production build passed.

## Advanced Intelligence · Phase 1 complete · 29 November 2026

- Saved the pre-upgrade Git checkpoint at `1027fbc` in `.runtime/advanced-intelligence-checkpoint-20261128-220406.git`. The initial plan records the implementation order and acceptance checks for all seven tools and final integration.
- Applied migration `0007_assistant`. Shipped the dataset-aware AI Business Assistant with permitted, parameterized queries, source context, result charts, SQL inspection, personal history, saved questions, and provenance-labeled CSV exports.
- Reconciled template results against installed Olist, Modern E-Commerce, Analytics Engineering, and UNCTAD snapshots. Model-plan validation used simulated responses. The local application uses template mode.
- Passed 37 backend tests, five frontend unit tests, 36 existing browser workflows, and the two focused desktop and mobile Assistant workflows. SQL inspection uses a desktop drawer and a mobile disclosure. [Assistant screenshot](docs/screenshots/business-assistant-1440x900.png) · [Advanced Intelligence plan](docs/ADVANCED_INTELLIGENCE.md)

## Advanced Intelligence · Phase 2 complete · 29 November 2026

- Applied migration `0008_business_scenarios` to the running PostgreSQL database. Added the What-If Business Simulator under **Intelligence tools → Scenario simulator**.
- Implemented date and category references, editable inputs, fixed-cost and contribution analysis, break-even, three demand cases, an operating profit waterfall, and price and demand sensitivity. Recorded sales and units stay distinct from modeled estimates. UNCTAD shows an explanation of the required transaction grain.
- Reconciled reference merchandise sales with BRL 13,221,498.11 for Olist and USD 58,719,861.14 for the imported synthetic Analytics Engineering snapshot. Verified recorded unit costs, refunds, and demand in Modern E-Commerce. Updated the reference query to stay within the local container's shared-memory limit.
- Added private saved snapshots and draft and saved PDF and CSV exports. Exercised preservation after reload and confirmed that another account cannot open, export, or delete a saved scenario.
- Passed 44 backend tests, five frontend unit tests, and 40 desktop and mobile browser workflows. Ruff, Prettier, ESLint, TypeScript, and the production build passed. [Desktop](docs/screenshots/simulator-1440x900.png) · [Mobile](docs/screenshots/simulator-mobile.png) · [Formulas](docs/ADVANCED_INTELLIGENCE.md#what-if-business-simulator)
- Restored the existing PostgreSQL container and verified the simulator is served by the running local application. Interactive Data Lineage is scheduled for Phase 3.

## Final five upgrade · Phase 1 complete · 29 November 2026

- Saved source checkpoint `3fce713` in `.runtime/final-five-checkpoint-20261129-111215.git`. Verified that credentials, raw datasets, dependencies, and runtime files are outside the checkpoint. Recorded the phased [implementation plan](docs/ADVANCED_INTELLIGENCE.md#final-five-modules).
- Added Interactive Data Lineage under **Data workspace → Data lineage**. It traces supported metrics to source columns, validation and transformations, PostgreSQL, SQL, services, dashboards, and reports. The explorer supports upstream and downstream views, a searchable node list, a zoomable graph with a minimap, fullscreen inspection, and PNG and JSON exports.
- Added `GET /api/lineage` and `GET /api/lineage/preview/{file_key}`. The backend uses existing manifests and dataset authorization. Retained built-in CSV samples require a checksum match. Original custom files are discarded during import, so their graphs show recorded mappings and normalized columns. No database migration was required.
- Created backend lineage code in `backend/app/lineage/` and tests in `backend/tests/test_lineage.py`. Created the page, graph and display logic in `frontend/src/pages/Lineage.tsx`, `frontend/src/features/lineage/`, and `frontend/src/styles/lineage.css`. Updated API registration, app navigation, and isolated browser tests. The Command Center code and established analytical services match the checkpoint.
- Independently reran the baseline. Forty-four backend tests and five frontend unit tests passed. The first browser run exposed two intermittent sign-in failures. Authentication now commits session writes before returning. Both affected workflows passed the next full run.
- Final verification passed 46 backend tests and five frontend unit tests. The full browser run passed 42 workflows. The remaining mobile Assistant workflow passed after the test waited for the new dataset to finish loading. The duplicate mobile ownership check was skipped because the test covers API permissions independently of viewport. Ruff, Prettier, ESLint, TypeScript, and the production build passed.
- Captured the actual [1920×1080](docs/screenshots/lineage-1920x1080.png), [1440×900](docs/screenshots/lineage-1440x900.png), [tablet](docs/screenshots/lineage-tablet.png), [mobile](docs/screenshots/lineage-mobile.png), and [light-theme](docs/screenshots/lineage-light.png) views. The local API and frontend are healthy.
- The [lineage guide](docs/DATA_LINEAGE.md) covers provenance, directed paths, impact analysis, checksums, and access control. Custom Dashboard Builder is Phase 2, followed by ML Explainability, the Alert Center, Marketing Funnel Analytics, and final integration.

## GitHub publication preparation · 29 November 2026

- Initialized the local `main` branch from the audited pre-lineage checkpoint and kept all three original checkpoint commits available from local refs.
- Added a portfolio README, verified publisher attribution, relative setup instructions, architecture and relationship diagrams, a contribution guide, and 16 captures of the running application. [Screenshot gallery](docs/SCREENSHOTS.md)
- Expanded Git exclusions for private data and local artifacts. Added a GitHub Actions browser smoke job using 200 generated orders in a fresh test schema.
- Passed 46 backend tests, five frontend unit tests, 43 snapshot browser workflows, two dataset-free browser workflows, formatting, lint, TypeScript, and the production build. [Publication audit](docs/PUBLICATION_AUDIT.md)

## Cloud deployment preparation · 29 November 2026

- Added the Vercel Vite build and same-origin API rewrite, the Render Free Docker Blueprint, and the Neon database bootstrap. The backend verifies the PostgreSQL TLS certificate and hostname, uses a four-connection pool, applies Alembic, and binds to the assigned Render port.
- Seeded an isolated PostgreSQL 17 database with 99,441 Olist orders, 100,000 Analytics Engineering synthetic orders, 102,726 official UNCTAD observations, and 75,000 Modern synthetic orders. With full-history caches, it measured 550,975,155 bytes versus 1,271,002,803 bytes for the existing local database.
- Added secure two-hour public guest sessions and migration `0009_demo_guest`. Guests can use analytics, reports, scenarios, and the deterministic assistant. Guest work is owner-scoped and expires. Public uploads and account setup are disabled.
- Passed 48 backend tests including installed snapshot checks, five frontend unit tests, and four desktop/mobile Playwright checks for account sign-in and guest entry. The Docker rehearsal at 0.1 CPU and 512 MiB passed health, dataset queries, analytics, the assistant, scenario calculation, report export and download, and all seven monthly forecast models. Peak container memory was approximately 197 MiB.
- Prepared the [cloud deployment runbook](docs/DEPLOYMENT.md#cloud-portfolio-demo). Neon, Render, and Vercel account sign-in is pending. Hosted verification, the live README badge, and the repository website are pending deployment.

## Cloud infrastructure provisioned · 29 November 2026

- Pushed the cloud configuration in `e9b9c84` to `main`. All three GitHub Actions jobs passed.
- Provisioned a Neon Free PostgreSQL 17 project in Ohio. Applied migration `0009_demo_guest` and seeded all four public sources over verified TLS. The database measured 547,340,288 bytes after warming the caches.
- Deployed the Render Free API in Ohio. Its live health and API documentation loaded. Hosted smoke tests verified guest sessions, dataset counts, dashboards, reporting, forecasts, scenario calculation, and the deterministic assistant.
- Vercel Hobby reserved the frontend domain. Two uploads stalled before production deployment. Added same-origin frontend delivery to the existing Render image as an alternative. GitHub app authorization is pending.

## Public demo live · 29 November 2026

- Deployed the combined frontend and API from `398454d` on Render Free. Set the service's Docker build context to the repository root after the Blueprint sync retained its previous setting.
- Verified the live public guest entry, dashboard charts, selection of all four datasets, UNCTAD world-map interaction, and nested-route refresh in desktop and mobile Edge. Browser requests stayed off localhost.
- Passed 49 backend regression tests and all three GitHub Actions jobs for the deployed commit. Added the verified public demo URL to the README and documented the active hosting setup. [Live demo](https://commerceiq-global-api-aditya-garg02.onrender.com/) · [Deployment guide](docs/DEPLOYMENT.md#cloud-portfolio-demo)

# CommerceIQ project report

The advanced intelligence upgrade starts with a dataset-scoped business assistant. It interprets supported analytical questions, compiles bounded PostgreSQL queries, and exposes the actual SQL, source, result chart, and export. Saved questions and history belong to the signed-in user. [Advanced intelligence plan](ADVANCED_INTELLIGENCE.md)

CommerceIQ Global adds two isolated sources to the original Brazilian marketplace workspace. Official UNCTAD observations support annual market comparison. Synthetic financial transaction tables support country and merchandise profitability analysis. The world map joins reported observations to boundaries by ISO numeric code, while the financial ledger aggregates each one-to-many line, payment, and refund relationship before joining by order. [Global sources and methodology](GLOBAL_DATA.md)

## Business problem

A marketplace records customers, products, payments, shipping, and reviews at different levels of detail. Reliable reporting must connect these sources without inflating sales or customer counts.

## Phase 1 architecture

```mermaid
flowchart LR
  CSV["Nine original Olist CSV files"] --> Profile["Python validation and profiling"]
  Profile --> COPY["Transactional PostgreSQL COPY"]
  Migration["Alembic migration"] --> COPY
  COPY --> PG["PostgreSQL tables and import manifest"]
  PG --> API["FastAPI and parameterized SQL"]
  API --> UI["React dashboard and dataset workspace"]
```

The first release includes executive KPIs, historical period and commerce filters, a drillable trend chart, category and state sales, order distribution, product rankings, deterministic insights, a trend CSV export, and source quality diagnostics. Dark and light themes use semantic tokens.

## Phase 2 executive analysis

The dashboard compares equal-length observed periods, aligns chart buckets by elapsed calendar days, and reports acquisition, retention, and delivery quality alongside sales. Order-level and customer-level aggregations keep the denominator appropriate for each metric. The dashboard can be narrowed to a state, product, category, or order status and offers five filtered CSV exports. [Phase 2 comparison screenshot](screenshots/phase-2-comparison.png)

## Validation and scope

Backend tests compare dashboard SQL against hand-calculated fixtures and the complete imported dataset. Browser tests cover real filters, chart inspection, CSV downloads, navigation, and theme persistence. See the progress log for the checks executed and outstanding features.

The local analytics workspace now includes monthly acquisition cohorts, dedicated sales views, configurable forecasts, mapped dataset uploads, accounts, and reporting. The read-only analyst SQL workspace and public production deployment remain later milestones.

## Business scenario modeling

The simulator uses PostgreSQL to aggregate a selected transaction reference, and a deterministic decimal model to apply price, demand, cost, and refund assumptions. The interface compares three demand cases and shows a waterfall and sensitivity grid. Snapshots preserve inputs and outputs for later review. Official market observations are served by the Global Intelligence workspace. [Scenario methodology](ADVANCED_INTELLIGENCE.md#what-if-business-simulator)

## Analytical data lineage

The lineage workspace joins imported source manifests to a maintained catalog of analytical dependencies. It traces a metric back through FastAPI and PostgreSQL to the relevant source fields and shows downstream impact for registered columns. The interactive graph supports source and SQL inspection and PNG and JSON downloads. [Lineage design and walkthrough](DATA_LINEAGE.md)

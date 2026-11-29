# Database design

## Assistant storage and permissions

Revision `0007_assistant` adds `assistant_turns` and `assistant_saved_questions`. Each record belongs to a workspace user and a dataset. User deletion cascades to personal assistant records. The account and dataset indexes support scoped history. The assistant uses a separate no-login role for execution, with column-level SELECT grants on eligible analytical relations. The migration registers existing source schemas. Future generated and uploaded sources register their grants during import. Queries switch roles inside a read-only savepoint and roll back to reset connection state.

Migration `0005_workspace_access` adds workspace users, sessions, login attempts, saved report configurations, and report exports. Sessions store only token digests with expiration. Saved configurations and files reference their owner, and `dataset_registry.owner_id` identifies who uploaded each private dataset. Existing custom datasets without an owner are available to administrators. Built-in dataset data remains in its existing schemas.

CommerceIQ uses an Alembic migration to create nine normalized source tables and an import manifest in PostgreSQL. SQLAlchemy manages connections and executes parameterized statements. Psycopg streams validated CSV records using PostgreSQL COPY. [Psycopg COPY documentation](https://www.psycopg.org/psycopg3/docs/basic/copy.html)

```mermaid
erDiagram
  CUSTOMERS ||--o{ ORDERS : places
  ORDERS ||--o{ ORDER_ITEMS : contains
  ORDERS ||--o{ ORDER_PAYMENTS : receives
  ORDERS ||--o{ ORDER_REVIEWS : earns
  PRODUCTS ||--o{ ORDER_ITEMS : identifies
  SELLERS ||--o{ ORDER_ITEMS : fulfills
  CATEGORIES o|..o{ PRODUCTS : translates
  GEOLOCATION {
    bigint source_row_id PK
    varchar geolocation_zip_code_prefix
  }
  OLIST_SNAPSHOT {
    smallint id PK
    varchar fingerprint
    jsonb profile
  }
```

## Keys and source grain

- Each order references a customer record through `customer_id`. Permanent customer identity comes from `customer_unique_id`, which can repeat across those records.
- Order line items and payments use composite keys. The item key is order ID plus item sequence. The payment key is order ID plus payment sequence.
- Two product categories lack a translation and 610 products have a missing category. The translation relationship uses a left join and preserves the source label when present.
- Reviews and geolocation use generated row identifiers because the source fields do not provide stable unique keys. A ZIP prefix can correspond to several coordinates. City and state analytics use the customer's order record. The raw geolocation table is available for future geographic work.

## Import transaction

The importer validates headers, types, required values, monetary precision, unique keys, and foreign-key matches before loading. It then acquires a PostgreSQL transaction-scoped advisory lock to serialize writers. COPY, source rechecks and the manifest update occur in one transaction. A failed write rolls back the snapshot. SHA-256 digests identify a repeat import and detect file changes between validation and loading. Reports preserve original source spellings and include the normalized destination column names.

Purchase timestamps, order child keys, category keys, seller IDs, payment methods, and ZIP prefixes have indexes. Dashboard reads run in a read-only repeatable-read transaction with a statement timeout. The first phase uses one trusted local database account and read transactions. Multi-user access and separate production roles belong to the deployment phase.

Phase 2 indexes `customer_first_purchases`, a materialized view with one row per permanent ID and its earliest observed delivered purchase. The upgrade builds it from any existing snapshot. An initial import refreshes it before committing, under the same transaction lock used by the migration.

The dataset catalog maps generated and uploaded sources to separate PostgreSQL schemas. Historical Olist keeps its existing tables. Each new schema gets the same columns, keys, indexes, and its own rebuilt foreign keys and first-purchase view. Analytics resolve the catalog entry and use one schema in a transaction with an explicit search path. Source metadata lives in the schema's import manifest and in the catalog. The migration adds quantity, optional costs and discounts, optional channel attribution, and a normalized refund table. Quantity defaults to one for the original line-item grain.

## Saved scenario snapshots

Migration `0008_business_scenarios` adds `business_scenarios`. It stores the owning account, dataset ID, scenario name, creation time, and a JSONB snapshot of the recorded reference, assumptions, and modeled outputs. The owner and dataset index supports the personal library. Source schemas are read within their existing authorization and transaction boundaries. Saving a scenario leaves imported transaction tables untouched.

## Lineage metadata

Lineage combines the existing `olist_snapshot`, `dataset_registry`, and `global_source_imports` metadata with registered query and metric dependencies in the application. The graph uses the same dataset boundaries as analytics. No separate lineage storage or database migration is needed.

## Workspace access and native international data

The first diagram shows foreign keys from stored personal records. `dataset_id` fields on saved work store the source's logical ID. The authorized catalog resolves them at request time.

```mermaid
erDiagram
    WORKSPACE_USERS ||--o{ WORKSPACE_SESSIONS : signs_in
    WORKSPACE_USERS |o--o{ DATASET_REGISTRY : owns
    WORKSPACE_USERS ||--o{ SAVED_REPORTS : saves
    WORKSPACE_USERS ||--o{ REPORT_RUNS : exports
    WORKSPACE_USERS ||--o{ ASSISTANT_TURNS : asks
    WORKSPACE_USERS ||--o{ ASSISTANT_SAVED_QUESTIONS : saves
    WORKSPACE_USERS ||--o{ BUSINESS_SCENARIOS : models
```

Analytics Engineering uses a native schema. Each refund must reference a payment for the same order.

```mermaid
erDiagram
    AE_CUSTOMERS ||--o{ AE_ORDERS : places
    AE_ORDERS ||--o{ AE_ORDER_ITEMS : contains
    AE_PRODUCTS ||--o{ AE_ORDER_ITEMS : sold_as
    AE_ORDERS ||--o{ AE_PAYMENTS : attempted_by
    AE_PAYMENTS ||--o{ AE_REFUNDS : refunded_by
```

UNCTAD observations use a natural key spanning series, reporting year, economy, market, enterprise size, sale dimension, and industry. They do not join to customer or order tables. [Source and schema audit](DATASET_INTEGRATION_AUDIT.md)

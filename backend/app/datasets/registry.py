"""Dataset selection and isolated PostgreSQL storage."""

from contextlib import contextmanager
from dataclasses import dataclass
from hashlib import sha256
from typing import TYPE_CHECKING, Annotated
from uuid import UUID

from fastapi import HTTPException, Query
from psycopg import sql
from sqlalchemy import text
from sqlalchemy.engine import Connection

from app.ingestion.spec import SOURCES

if TYPE_CHECKING:
    from app.access import User

DEFAULT_DATASET = "olist"
MODERN_DATASET = "modern"
DATASET_PATTERN = r"^[a-z][a-z0-9-]{0,63}$"
DatasetParameter = Annotated[str, Query(pattern=DATASET_PATTERN)]
SOURCE_TABLES = (
    "olist_snapshot",
    *(source.table for source in SOURCES),
    "order_refunds",
    "snapshot_analytics_cache",
)
OLIST_CAPABILITIES = {
    "categories": True,
    "location": True,
    "sellers": True,
    "payments": True,
    "delivery": True,
    "reviews": True,
    "costs": False,
    "discounts": False,
    "refunds": False,
    "marketing": False,
}
FIRST_PURCHASE_SQL = """
    SELECT c.customer_unique_id, min(o.order_purchase_timestamp) AS first_purchase
    FROM orders o JOIN customers c USING (customer_id)
    WHERE o.order_status = 'delivered'
    GROUP BY c.customer_unique_id
"""


@dataclass(frozen=True)
class Dataset:
    id: str
    schema: str | None
    name: str
    kind: str
    provenance: str
    currency: str
    source: str
    capabilities: dict
    metadata: dict
    owner_id: UUID | None = None


def historical(schema: str) -> Dataset:
    return Dataset(
        DEFAULT_DATASET,
        schema,
        "Olist Historical",
        "historical",
        "real",
        "BRL",
        "Brazilian E-Commerce Public Dataset by Olist",
        OLIST_CAPABILITIES,
        {},
    )


def pending_modern() -> Dataset:
    return Dataset(
        MODERN_DATASET,
        None,
        "Modern E-Commerce",
        "synthetic",
        "synthetic",
        "BRL",
        "CommerceIQ seeded transaction simulator",
        {},
        {},
    )


def current_schema(connection: Connection) -> str:
    return connection.execute(text("SELECT current_schema()")).scalar_one()


def list_datasets(connection: Connection) -> list[Dataset]:
    base = current_schema(connection)
    rows = connection.execute(
        text("""
        SELECT dataset_id AS id, schema_name AS schema, name, kind, provenance,
               currency, source, capabilities, metadata, owner_id
        FROM dataset_registry ORDER BY kind DESC, dataset_id
    """)
    ).mappings()
    entries = [Dataset(**row) for row in rows]
    if not any(entry.id == MODERN_DATASET for entry in entries):
        entries.insert(0, pending_modern())
    return [historical(base), *entries]


def resolve_dataset(connection: Connection, dataset_id: str) -> Dataset:
    if dataset_id == DEFAULT_DATASET:
        return historical(current_schema(connection))
    rows = connection.execute(
        text("""
        SELECT dataset_id AS id, schema_name AS schema, name, kind, provenance,
               currency, source, capabilities, metadata, owner_id
        FROM dataset_registry WHERE dataset_id = :id
    """),
        {"id": dataset_id},
    ).mappings()
    entry = rows.one_or_none()
    if entry is not None:
        return Dataset(**entry)
    if dataset_id == MODERN_DATASET:
        return pending_modern()
    raise HTTPException(404, "Dataset not found.")


def visible_to(entry: Dataset, user: "User") -> bool:
    if user.role == "guest":
        return entry.id in {DEFAULT_DATASET, MODERN_DATASET} and entry.kind != "custom"
    return entry.kind != "custom" or user.role == "admin" or entry.owner_id == user.id


def authorized_dataset(connection: Connection, dataset_id: str, user: "User") -> Dataset:
    entry = resolve_dataset(connection, dataset_id)
    if not visible_to(entry, user):
        raise HTTPException(404, "Dataset not found.")
    return entry


@contextmanager
def dataset_scope(connection: Connection, schema: str):
    previous = connection.execute(text("SELECT current_setting('search_path')")).scalar_one()
    connection.execute(
        text("SELECT set_config('search_path', quote_ident(:schema) || ', pg_catalog', true)"),
        {"schema": schema},
    )
    yield
    connection.execute(
        text("SELECT set_config('search_path', :previous, true)"), {"previous": previous}
    )


def snapshot(connection: Connection) -> dict | None:
    row = (
        connection.execute(
            text("""
        SELECT imported_at, fingerprint, profile FROM olist_snapshot WHERE id = 1
    """)
        )
        .mappings()
        .one_or_none()
    )
    return dict(row) if row else None


def describe(connection: Connection, entry: Dataset, *, include_snapshot: bool = False) -> dict:
    imported = None
    if entry.schema:
        with dataset_scope(connection, entry.schema):
            imported = snapshot(connection)
    profile = imported["profile"] if imported else {}
    files = profile.get("files", {})
    result = {
        "id": entry.id,
        "name": entry.name,
        "kind": entry.kind,
        "provenance": entry.provenance,
        "currency": entry.currency,
        "source": entry.source,
        "capabilities": entry.capabilities,
        "metadata": entry.metadata,
        "coverage": profile.get("coverage"),
        "record_count": files.get("orders", {}).get("rows"),
        "imported_at": imported["imported_at"] if imported else None,
        "ready": imported is not None,
    }
    if include_snapshot:
        result["snapshot"] = imported
    return result


def require_ready(entry: Dataset):
    if entry.schema is None:
        raise HTTPException(404, "This dataset has not been generated or imported.")


def provision_schema(connection: Connection, dataset_id: str) -> str:
    base = current_schema(connection)
    suffix = sha256(f"{base}/{dataset_id}".encode()).hexdigest()[:24]
    schema = f"commerceiq_ds_{suffix}"
    ident = sql.Identifier
    with connection.connection.driver_connection.cursor() as cursor:
        cursor.execute(sql.SQL("CREATE SCHEMA {}").format(ident(schema)))
        for table in SOURCE_TABLES:
            cursor.execute(
                sql.SQL("CREATE TABLE {} (LIKE {} INCLUDING ALL)").format(
                    ident(schema, table),
                    ident(base, table),
                )
            )
        for source in SOURCES:
            for column, target, remote in source.references:
                cursor.execute(
                    sql.SQL("ALTER TABLE {} ADD FOREIGN KEY ({}) REFERENCES {} ({})").format(
                        ident(schema, source.table),
                        ident(column),
                        ident(schema, target),
                        ident(remote),
                    )
                )
        cursor.execute(
            sql.SQL("""
            ALTER TABLE {} ADD FOREIGN KEY (order_id, order_item_id) REFERENCES {} (order_id, order_item_id)
        """).format(ident(schema, "order_refunds"), ident(schema, "order_items"))
        )
        # A custom sale can be observed without its promised timestamp or review dates.
        cursor.execute(
            sql.SQL(
                "ALTER TABLE {} ALTER COLUMN order_estimated_delivery_date DROP NOT NULL"
            ).format(
                ident(schema, "orders"),
            )
        )
        cursor.execute(
            sql.SQL("""
            ALTER TABLE {} ALTER COLUMN review_creation_date DROP NOT NULL,
                           ALTER COLUMN review_answer_timestamp DROP NOT NULL
        """).format(ident(schema, "order_reviews"))
        )
        cursor.execute(
            sql.SQL("ALTER TABLE {} ALTER COLUMN shipping_limit_date DROP NOT NULL").format(
                ident(schema, "order_items"),
            )
        )
    return schema

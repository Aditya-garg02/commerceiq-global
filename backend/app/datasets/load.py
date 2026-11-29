"""Atomic dataset provisioning and bulk copy for generated and uploaded rows."""

import csv
import hashlib
import json
from collections import Counter
from pathlib import Path

from psycopg import sql
from sqlalchemy import text
from sqlalchemy.engine import Engine

from app.assistant.permissions import TRANSACTION_COLUMNS, grant_reader
from app.database import engine
from app.datasets.registry import FIRST_PURCHASE_SQL, dataset_scope, provision_schema
from app.ingestion.profile import SourceError, digest
from app.ingestion.spec import SOURCES

EXTRA_COLUMNS = {
    "orders": (("marketing_channel", "str", True),),
    "order_items": (
        ("quantity", "int", False),
        ("cost_value", "Decimal", True),
        ("discount_value", "Decimal", True),
    ),
}
SCHEMA_COLUMNS = {
    source.table: tuple((col.name, col.kind.__name__, col.nullable) for col in source.columns)
    + EXTRA_COLUMNS.get(source.table, ())
    for source in SOURCES
}
SCHEMA_COLUMNS["order_refunds"] = (
    ("order_id", "str", False),
    ("order_item_id", "int", False),
    ("refunded_at", "datetime", True),
    ("amount", "Decimal", False),
    ("reason", "str", True),
)
SOURCE_BY_TABLE = {source.table: source for source in SOURCES}


class DatasetRows:
    def __init__(self, directory: Path, tables: list[str]):
        self.tables = tables
        self.paths = {name: directory / f"{name}.csv" for name in tables}
        self.streams = {}
        self.writers = {}
        self.counts = Counter()
        self.missing = {name: [0] * len(SCHEMA_COLUMNS[name]) for name in tables}

    def __enter__(self):
        for table, path in self.paths.items():
            stream = path.open("w", encoding="utf-8", newline="")
            self.streams[table] = stream
            self.writers[table] = csv.writer(stream, lineterminator="\n")
        return self

    def __exit__(self, *_args):
        for stream in self.streams.values():
            stream.close()

    def add(self, table: str, row: tuple):
        self.writers[table].writerow(row)
        self.counts[table] += 1
        for index, value in enumerate(row):
            if value is None:
                self.missing[table][index] += 1

    def profile(self, coverage: dict, status: Counter, notes: dict) -> dict:
        files = {}
        for table, path in self.paths.items():
            source = SOURCE_BY_TABLE.get(table)
            columns = SCHEMA_COLUMNS[table]
            files[table] = {
                "filename": path.name,
                "rows": self.counts[table],
                "sha256": digest(path),
                "duplicate_rows": 0,
                "key": source.key if source else ("order_id", "order_item_id"),
                "relationships": [
                    {"column": name, "table": ref, "target": target, "orphans": 0}
                    for name, ref, target in source.references
                ]
                if source
                else [
                    {
                        "column": "order_id, order_item_id",
                        "table": "order_items",
                        "target": "(order_id, order_item_id)",
                        "orphans": 0,
                    }
                ],
                "columns": [
                    {
                        "name": name,
                        "source": name,
                        "type": kind,
                        "nullable": nullable,
                        "missing": self.missing[table][index],
                    }
                    for index, (name, kind, nullable) in enumerate(columns)
                ],
            }
        return {
            "files": files,
            "coverage": coverage,
            "order_statuses": dict(status),
            "quality_notes": notes,
        }


def publish(
    rows: DatasetRows,
    profile: dict,
    *,
    entry: dict,
    owner_id=None,
    database: Engine = engine,
    progress=print,
) -> bool:
    fingerprint = hashlib.sha256(
        json.dumps(
            {
                "files": {key: info["sha256"] for key, info in profile["files"].items()},
                "entry": entry,
            },
            sort_keys=True,
        ).encode()
    ).hexdigest()
    ident = sql.Identifier
    with database.begin() as connection:
        connection.execute(
            text("""
            SELECT pg_advisory_xact_lock(hashtext(current_schema() || '/' || :id), 3)
        """),
            {"id": entry["id"]},
        )
        existing = connection.execute(
            text("""
            SELECT schema_name FROM dataset_registry WHERE dataset_id = :id
        """),
            {"id": entry["id"]},
        ).scalar_one_or_none()
        if existing:
            with dataset_scope(connection, existing):
                old_fingerprint = connection.execute(
                    text("SELECT fingerprint FROM olist_snapshot")
                ).scalar_one()
            if old_fingerprint == fingerprint:
                return False
            raise SourceError(
                "That dataset ID exists with different data. Choose a new dataset ID."
            )

        schema = provision_schema(connection, entry["id"])
        with dataset_scope(connection, schema):
            with connection.connection.driver_connection.cursor() as cursor:
                for table in rows.tables:
                    columns = sql.SQL(", ").join(ident(name) for name, *_ in SCHEMA_COLUMNS[table])
                    statement = sql.SQL("COPY {} ({}) FROM STDIN WITH (FORMAT CSV)").format(
                        ident(table),
                        columns,
                    )
                    with rows.paths[table].open("rb") as stream, cursor.copy(statement) as copy:
                        while block := stream.read(1024 * 1024):
                            copy.write(block)
                    progress(f"{table}: {rows.counts[table]:,} rows loaded")
            connection.execute(
                text("CREATE MATERIALIZED VIEW customer_first_purchases AS " + FIRST_PURCHASE_SQL)
            )
            connection.execute(
                text("CREATE UNIQUE INDEX ON customer_first_purchases (customer_unique_id)")
            )
            for table in (*rows.tables, "customer_first_purchases"):
                with connection.connection.driver_connection.cursor() as cursor:
                    cursor.execute(sql.SQL("ANALYZE {}").format(ident(table)))
            connection.execute(
                text("""
                INSERT INTO olist_snapshot (id, fingerprint, profile)
                VALUES (1, :fingerprint, CAST(:profile AS jsonb))
            """),
                {"fingerprint": fingerprint, "profile": json.dumps(profile)},
            )
        grant_reader(connection, schema, TRANSACTION_COLUMNS)
        connection.execute(
            text("""
            INSERT INTO dataset_registry (dataset_id, schema_name, name, kind, provenance, currency,
                                          source, capabilities, metadata, owner_id)
            VALUES (:id, :schema, :name, :kind, :provenance, :currency,
                    :source, CAST(:capabilities AS jsonb), CAST(:metadata AS jsonb), :owner_id)
        """),
            entry
            | {
                "schema": schema,
                "capabilities": json.dumps(entry["capabilities"]),
                "metadata": json.dumps(entry["metadata"]),
                "owner_id": owner_id,
            },
        )
    return True

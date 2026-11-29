"""Validate and import the extracted UNCTAD and Analytics Engineering CSV files."""

import argparse
import csv
import json
from collections import Counter
from hashlib import sha256
from pathlib import Path

from psycopg import sql
from sqlalchemy import text

from app.database import ROOT, engine
from app.ingestion.profile import SourceError, digest

MARKET_COLUMNS = (
    ("Year", "year", "integer"),
    ("Economy", "economy", "text"),
    ("Economy Label", "economy_name", "text"),
    ("Market", "market", "text"),
    ("Market Label", "market_name", "text"),
    ("EnterpriseSize", "enterprise_size", "text"),
    ("EnterpriseSize Label", "enterprise_name", "text"),
    ("ECommerceSale", "sale", "text"),
    ("ECommerceSale Label", "sale_name", "text"),
    ("IsicRev4ECommActivity", "activity", "text"),
    ("IsicRev4ECommActivity Label", "activity_name", "text"),
) + tuple(
    (label + suffix, db + name, kind)
    for label, db in (
        ("Millions of US$ at current prices", "usd"),
        ("Millions of national currency at current prices", "national"),
        ("Percentage in total turnover", "turnover"),
    )
    for suffix, name, kind in (
        ("", "_pct" if db == "turnover" else "_millions", "decimal"),
        (" Footnote", "_note", "text"),
        (" Missing value", "_missing", "text"),
    )
)
NATIVE = {
    "customers": "customer_id created_at:date country_code acquisition_channel customer_segment",
    "products": "product_id sku product_name category unit_cost:decimal list_price:decimal",
    "orders": "order_id customer_id ordered_at:timestamp order_status currency subtotal:decimal tax_amount:decimal shipping_amount:decimal order_total:decimal",
    "order_items": "order_item_id order_id product_id quantity:integer unit_price:decimal discount_amount:decimal line_total:decimal",
    "payments": "payment_id order_id paid_at:timestamp payment_method payment_status amount:decimal",
    "refunds": "refund_id payment_id order_id refunded_at:timestamp refund_reason amount:decimal",
}
LINKS = {
    "orders": [("customer_id", "customers", "customer_id")],
    "order_items": [("order_id", "orders", "order_id"), ("product_id", "products", "product_id")],
    "payments": [("order_id", "orders", "order_id")],
    "refunds": [("payment_id, order_id", "payments", "payment_id, order_id")],
}
SOURCES = {"unctad": "unctad", "analytics-engineering": "analytics_engineering"}


def native_columns(spec):
    for token in spec.split():
        name, _, kind = token.partition(":")
        yield name, name, kind or "text"


def load_csv(cursor, path, table, columns, checksum, *, series=None):
    available = tuple(src for src, _, _ in columns)
    names = tuple(dest for _, dest, _ in columns)
    targets = ("series", *names) if series else names
    statement = sql.SQL("COPY {} ({}) FROM STDIN").format(
        sql.Identifier(table), sql.SQL(", ").join(map(sql.Identifier, targets))
    )
    missing, rows = Counter(), 0
    with path.open(encoding="utf-8-sig", newline="") as source:
        reader = csv.DictReader(source)
        if tuple(reader.fieldnames or ()) != available:
            raise SourceError(f"Unexpected header in {path.name}.")
        with cursor.copy(statement) as copy:
            for rows, record in enumerate(reader, start=1):
                if None in record or any(record[key] is None for key in available):
                    raise SourceError(f"Wrong field count in {path.name} at source row {rows + 1}.")
                values = [record[key].strip() or None for key in available]
                missing.update(i for i, value in enumerate(values) if value is None)
                copy.write_row((series, *values) if series else values)
    if rows == 0 or digest(path) != checksum:
        raise SourceError(f"{path.name} is empty or changed during import.")
    return {
        "filename": path.name,
        "rows": rows,
        "duplicate_rows": 0,
        "sha256": checksum,
        "key": (
            ["year", "economy", "market", "enterprise_size", "sale", "activity"]
            if series
            else [names[0]]
        ),
        "relationships": [],
        "columns": [
            {
                "name": name,
                "source": src,
                "type": kind,
                "nullable": bool(series and i >= 11),
                "missing": missing[i],
            }
            for i, (src, name, kind) in enumerate(columns)
        ],
    }


def load_snapshot(source_id, directory: Path, *, database=engine):
    market = source_id == "unctad"
    if market:
        files = {
            "total": (directory / "US_ECommerceTotal.csv", "market_observations", MARKET_COLUMNS),
            "international": (
                directory / "US_ECommerceInternational.csv",
                "market_observations",
                MARKET_COLUMNS,
            ),
        }
    else:
        files = {
            key: (directory / f"{key}.csv", f"ae_{key}", tuple(native_columns(spec)))
            for key, spec in NATIVE.items()
        }
    checksums = {key: digest(path) for key, (path, _, _) in files.items()}
    fingerprint = sha256(json.dumps(checksums, sort_keys=True).encode()).hexdigest()
    with database.begin() as connection:
        connection.execute(
            text("SELECT pg_advisory_xact_lock(hashtext(current_schema() || :source), 73)"),
            {"source": source_id},
        )
        stored = connection.execute(
            text("SELECT fingerprint FROM global_source_imports WHERE source_id = :source"),
            {"source": source_id},
        ).scalar_one_or_none()
        if stored == fingerprint:
            return False
        if stored is not None:
            raise SourceError(f"A different {source_id} snapshot already exists.")
        profile = {"files": {}, "order_statuses": {}, "quality_notes": {}}
        with connection.connection.driver_connection.cursor() as cursor:
            cursor.execute("SET LOCAL TIME ZONE 'UTC'")
            for key, (path, table, columns) in files.items():
                info = load_csv(
                    cursor, path, table, columns, checksums[key], series=key if market else None
                )
                info["relationships"] = (
                    [
                        {"column": field, "table": target, "target": foreign, "orphans": 0}
                        for field, target, foreign in LINKS.get(key, ())
                    ]
                    if not market
                    else []
                )
                profile["files"][key] = info
        if market:
            first, last = connection.execute(
                text(
                    "SELECT min(year), max(year) FROM market_observations WHERE usd_millions IS NOT NULL OR turnover_pct IS NOT NULL"
                )
            ).one()
            if first is None:
                raise SourceError("The market exports contain no reported observations.")
            start, end = f"{first}-01-01", f"{last}-12-31"
        else:
            verify_transactions(connection)
            start, end = connection.execute(
                text("SELECT min(ordered_at)::date, max(ordered_at)::date FROM ae_orders")
            ).one()
            profile["order_statuses"] = dict(
                connection.execute(
                    text("SELECT order_status, count(*) FROM ae_orders GROUP BY 1")
                ).all()
            )
            profile["countries"] = list(
                connection.execute(
                    text("SELECT DISTINCT country_code FROM ae_customers ORDER BY 1")
                ).scalars()
            )
        profile["coverage"] = {"start": str(start), "end": str(end)}
        connection.execute(
            text(
                "INSERT INTO global_source_imports(source_id, fingerprint, profile) VALUES (:source, :fingerprint, CAST(:profile AS jsonb))"
            ),
            {"source": source_id, "fingerprint": fingerprint, "profile": json.dumps(profile)},
        )
    return True


def verify_transactions(connection):
    bad_totals = connection.execute(
        text("""
        SELECT count(*) FROM ae_orders o LEFT JOIN (
            SELECT order_id, sum(line_total) AS subtotal FROM ae_order_items GROUP BY order_id
        ) a USING (order_id) WHERE o.subtotal IS DISTINCT FROM a.subtotal
    """)
    ).scalar_one()
    invalid_refunds = connection.execute(
        text("""
        SELECT count(*) FROM ae_payments p JOIN (
            SELECT payment_id, sum(amount) AS refunded FROM ae_refunds GROUP BY payment_id
        ) r USING (payment_id) WHERE p.payment_status <> 'succeeded' OR r.refunded > p.amount
    """)
    ).scalar_one()
    if bad_totals or invalid_refunds:
        raise SourceError(
            f"Native totals failed validation: {bad_totals} order subtotals and {invalid_refunds} payments with invalid refunds."
        )


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("source", choices=SOURCES)
    cli.add_argument("--directory", type=Path)
    args = cli.parse_args()
    changed = load_snapshot(
        args.source, args.directory or ROOT / "data" / "raw" / SOURCES[args.source]
    )
    print(
        f"{args.source}: {'validated and imported' if changed else 'identical snapshot already imported'}"
    )


if __name__ == "__main__":
    main()

from datetime import date, timedelta
from pathlib import Path
from typing import Literal

from fastapi import HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.engine import Connection

from app.datasets.cache import full_history, get_cache
from app.datasets.registry import (
    DATASET_PATTERN,
    DEFAULT_DATASET,
    dataset_scope,
    require_ready,
    resolve_dataset,
    snapshot,
)

SCOPE = Path(__file__).with_name("scope.sql").read_text(encoding="utf-8").strip()
SQL = text(SCOPE + ",\n" + Path(__file__).with_name("overview.sql").read_text(encoding="utf-8"))


class Filters(BaseModel):
    model_config = {"extra": "forbid"}

    dataset: str = Field(DEFAULT_DATASET, pattern=DATASET_PATTERN)
    start: date | None = None
    end: date | None = None
    status: (
        Literal[
            "approved",
            "canceled",
            "created",
            "delivered",
            "invoiced",
            "processing",
            "shipped",
            "unavailable",
        ]
        | None
    ) = None
    state: str | None = Field(None, pattern=r"^[A-Z]{2}$")
    category: str | None = Field(None, pattern=r"^[a-z0-9_]{1,100}$")
    product: str | None = Field(None, pattern=r"^[a-f0-9]{32}$")
    seller: str | None = Field(None, pattern=r"^[a-f0-9]{32}$")
    payment: str | None = Field(None, pattern=r"^[a-z_]{1,40}$")


def query_params(connection: Connection, filters: Filters) -> tuple[dict, dict, bool]:
    imported = snapshot(connection)
    if imported is None:
        raise HTTPException(404, "Import or generate this dataset before running analytics.")
    coverage = imported["profile"]["coverage"]
    first, last = date.fromisoformat(coverage["start"]), date.fromisoformat(coverage["end"])
    start, end = filters.start or first, filters.end or last
    if not first <= start <= end <= last:
        raise HTTPException(422, f"Select dates between {first} and {last}, with start before end.")
    days = (end - start).days + 1
    previous_start = start - timedelta(days=days) if (start - first).days >= days else None
    previous_end = start - timedelta(days=1) if previous_start else None
    bucket = "month" if days > 90 else "week" if days > 31 else "day"
    params = filters.model_dump() | {
        "start": start,
        "end": end,
        "previous_start": previous_start,
        "previous_end": previous_end,
        "bucket": bucket,
        "bucket_step": f"1 {bucket}",
    }
    dates = {
        "bucket": bucket,
        "period": {"start": start, "end": end},
        "comparison": {"start": previous_start, "end": previous_end} if previous_start else None,
    }
    return params, dates, full_history(filters, params, imported["profile"])


def overview(connection: Connection, filters: Filters) -> dict:
    entry = resolve_dataset(connection, filters.dataset)
    require_ready(entry)
    with dataset_scope(connection, entry.schema):
        params, dates, unfiltered = query_params(connection, filters)
        cached = get_cache(connection, "dashboard") if unfiltered else None
        result = (
            cached if cached is not None else dict(connection.execute(SQL, params).mappings().one())
        )
    return (
        result
        | dates
        | {
            "currency": entry.currency,
            "dataset": entry.id,
            "provenance": entry.provenance,
        }
    )


def filter_options(connection: Connection) -> dict:
    categories = (
        connection.execute(
            text("""
        SELECT DISTINCT COALESCE(p.product_category_name, '__uncategorized__') AS value,
               COALESCE(c.product_category_name_english, p.product_category_name, 'Uncategorized')
                   AS label
        FROM products p LEFT JOIN categories c USING (product_category_name)
        ORDER BY 2, 1
    """)
        )
        .mappings()
        .all()
    )
    return {
        "categories": [dict(row) for row in categories],
        "states": connection.execute(
            text(
                "SELECT DISTINCT customer_state FROM customers WHERE customer_state <> '--' ORDER BY 1"
            )
        )
        .scalars()
        .all(),
        "statuses": connection.execute(text("SELECT DISTINCT order_status FROM orders ORDER BY 1"))
        .scalars()
        .all(),
        "payments": connection.execute(
            text("SELECT DISTINCT payment_type FROM order_payments ORDER BY 1")
        )
        .scalars()
        .all(),
    }


def search_sellers(connection: Connection, query: str) -> list[dict]:
    rows = (
        connection.execute(
            text("""
        SELECT seller_id AS value, seller_city AS city, seller_state AS state
        FROM sellers
        WHERE starts_with(seller_id, lower(:q)) OR starts_with(lower(seller_city), lower(:q))
        ORDER BY seller_city, seller_id LIMIT 20
    """),
            {"q": query},
        )
        .mappings()
        .all()
    )
    return [dict(row) for row in rows]

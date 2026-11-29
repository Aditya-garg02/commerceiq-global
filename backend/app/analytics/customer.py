"""Customer-level analysis over the active source's delivered-order scope."""

from datetime import date, timedelta
from pathlib import Path
from typing import Literal

from pydantic import Field
from sqlalchemy.engine import Connection

from app.analytics.customer_projection import calibrate
from app.analytics.dashboard import Filters, query_params
from app.analytics.workspace import scoped
from app.datasets.cache import get_cache
from app.datasets.registry import dataset_scope, require_ready, resolve_dataset

CustomerView = Literal["overview", "segments", "value", "projection", "risk", "retention"]
CustomerGrain = Literal["month", "week"]


class CustomerFilters(Filters):
    grain: CustomerGrain = "month"
    inactive_days: int = Field(90, ge=7, le=730)
    page: int = Field(1, ge=1, le=100000)
    sort: Literal["value", "frequency", "recency"] = "value"
    buyer: str | None = Field(None, min_length=2, max_length=32, pattern=r"^[0-9a-f]+$")


def statement(filename: str):
    return Path(__file__).with_name(filename).read_text(encoding="utf-8")


MEMBERS = statement("customer_members.sql")
OVERVIEW = scoped(MEMBERS + statement("customer_overview.sql"))
RETENTION = scoped(statement("customer_retention.sql"))
DETAIL = scoped(MEMBERS + statement("customer_detail.sql"))
PROJECTION = scoped(statement("customer_projection.sql"))
CUSTOMER_CACHE = {
    "customer-overview": ("overview", "month"),
    "customer-retention-month": ("retention", "month"),
    "customer-retention-week": ("retention", "week"),
}


def customer_analysis(connection: Connection, filters: CustomerFilters, view: CustomerView) -> dict:
    entry = resolve_dataset(connection, filters.dataset)
    require_ready(entry)
    with dataset_scope(connection, entry.schema):
        params, dates, unfiltered = query_params(connection, filters)
        params.update(
            previous_start=None,
            previous_end=None,
            step=f"1 {filters.grain}",
            view=view,
            page_size=25,
            offset=(filters.page - 1) * 25,
        )
        cache_key = next(
            (key for key, scope in CUSTOMER_CACHE.items() if scope == (view, filters.grain)), None
        )
        cached = get_cache(connection, cache_key) if cache_key and unfiltered else None
        if cached is not None:
            result = cached
        elif view == "projection":
            result = projection(connection, params, entry.capabilities)
        else:
            query = {"overview": OVERVIEW, "retention": RETENTION}.get(view, DETAIL)
            result = dict(connection.execute(query, params).mappings().one())
    return result | {
        "dataset": entry.id,
        "currency": entry.currency,
        "provenance": entry.provenance,
        "period": dates["period"],
        "grain": filters.grain,
        "inactive_days": filters.inactive_days,
    }


def projection(connection, params, capabilities):
    end = params["end"]
    if not capabilities.get("delivery") or (end - params["start"]).days < 359:
        return {
            "reason": "Select at least 360 days and a source with recorded delivery dates.",
            "rows": [],
        }
    if (date.max - end).days < 90:
        return {
            "reason": "Select an earlier end date to leave room for the 90-day estimate.",
            "rows": [],
        }
    periods = {
        "training_as_of": end - timedelta(days=180),
        "validation_as_of": end - timedelta(days=90),
        "estimate_through": end + timedelta(days=90),
    }
    recent_start = end - timedelta(days=359)
    rows = connection.execute(PROJECTION, params | {"start": recent_start}).mappings()
    return periods | calibrate([dict(row) for row in rows])

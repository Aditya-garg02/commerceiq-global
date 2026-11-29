import os
from contextlib import contextmanager
from decimal import Decimal

import pytest
from sqlalchemy import text

from app.analytics.global_views import international_sales, market_series
from app.database import ROOT, read_snapshot
from app.datasets.global_load import load_snapshot
from app.datasets.global_sources import COUNTRIES, global_source

pytestmark = pytest.mark.skipif(
    os.getenv("COMMERCEIQ_GLOBAL_TEST") != "1",
    reason="import both local global sources and set COMMERCEIQ_GLOBAL_TEST=1",
)


def test_official_markets_exclude_groups_and_keep_reported_zeroes():
    with contextmanager(read_snapshot)() as connection:
        market = market_series(connection)
        metadata = global_source(connection, "unctad", snapshot=True)
        zeroes, unavailable = connection.execute(
            text("""
            SELECT count(*) FILTER (WHERE turnover_pct = 0),
                   count(*) FILTER (WHERE turnover_pct IS NULL AND turnover_missing IS NOT NULL)
            FROM market_observations
        """)
        ).one()
    assert metadata["record_count"] == 102726
    assert metadata["provenance"] == "official"
    assert len(market["economies"]) == 47
    assert all(row["code"] in COUNTRIES and row["code"] != "3412" for row in market["economies"])
    latest = {
        row["code"]: row["value"]
        for row in market["observations"]
        if row["year"] == 2024 and row["metric"] == "total_sales"
    }
    assert len(latest) == 38 and latest["840"] == Decimal("12407740.75")
    assert zeroes > 0 and unavailable > 0
    assert all(row["year"] <= 2024 for row in market["observations"])


def test_international_finance_uses_native_order_grain_and_recorded_country():
    with contextmanager(read_snapshot)() as connection:
        root = international_sales(connection)
        germany = international_sales(connection, country="DE")
    summary = root["summary"]
    assert root["source"]["provenance"] == "synthetic"
    assert summary["orders"] == 100000 and summary["refund_count"] == 7910
    assert summary["sales"] == 58719861.14 and summary["refunds"] == 3387902.65
    assert summary["net_receipts"] == 60070660.02
    assert germany["summary"]["orders"] == 7950 and len(germany["countries"]) == 1
    assert round(sum(row["sales"] for row in root["countries"]), 2) == summary["sales"]
    assert round(sum(row["sales"] for row in root["categories"]), 2) == summary["sales"]
    assert round(sum(row["collected"] for row in root["payments"]), 2) == summary["collected"]


def test_global_imports_are_idempotent():
    assert load_snapshot("unctad", ROOT / "data/raw/unctad") is False
    assert load_snapshot("analytics-engineering", ROOT / "data/raw/analytics_engineering") is False

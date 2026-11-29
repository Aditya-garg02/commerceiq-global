"""Optional integrity checks against the complete installed simulation."""

import os
from datetime import date
from decimal import Decimal

import pytest
from sqlalchemy import text

from app.analytics.dashboard import Filters, overview
from app.analytics.workspace import analyses
from app.database import read_snapshot
from app.datasets.registry import dataset_scope, describe, resolve_dataset

pytestmark = pytest.mark.skipif(
    os.getenv("COMMERCEIQ_MODERN_TEST") != "1",
    reason="set COMMERCEIQ_MODERN_TEST=1 after generating the full default simulation",
)


def test_installed_simulation_balances_and_stays_separate():
    handle = read_snapshot()
    try:
        connection = next(handle)
        entry = resolve_dataset(connection, "modern")
        meta = describe(connection, entry)
        assert meta["record_count"] == 500_000 and meta["metadata"]["seed"] == 20261128
        assert meta["coverage"] == {"start": "2019-01-01", "end": "2026-11-30"}
        assert entry.provenance == "synthetic"
        with dataset_scope(connection, entry.schema):
            result = (
                connection.execute(
                    text("""
                WITH charges AS (
                    SELECT order_id, sum(price + freight_value) AS charged
                    FROM order_items GROUP BY order_id
                ), settlements AS (
                    SELECT order_id, sum(payment_value) AS paid
                    FROM order_payments GROUP BY order_id
                )
                SELECT count(*) AS orders, min(order_purchase_timestamp)::date AS first,
                       max(order_purchase_timestamp)::date AS last,
                       count(*) FILTER (WHERE
                           CASE WHEN order_status IN ('canceled','unavailable')
                                THEN paid IS NOT NULL ELSE paid IS DISTINCT FROM charged END
                       ) AS unbalanced
                FROM orders JOIN charges USING (order_id)
                LEFT JOIN settlements USING (order_id)
            """)
                )
                .mappings()
                .one()
            )
            assert result["orders"] == 500_000
            assert result["first"] == date(2019, 1, 1) and result["last"] == date(2026, 11, 30)
            assert result["unbalanced"] == 0
        real = overview(connection, Filters())
        simulated = overview(connection, Filters(dataset="modern"))
        assert real["current"]["orders"] == 99_441 and real["provenance"] == "real"
        assert Decimal(str(real["current"]["sales"])) == Decimal("13221498.11")
        assert simulated["current"]["orders"] == 500_000 and simulated["provenance"] == "synthetic"
        economics = analyses(connection, Filters(dataset="modern"), "economics")["financial"]
        assert economics["cost_coverage"] == economics["delivered_lines"]
        assert economics["gross_profit"] > 0
        assert analyses(connection, Filters(), "economics")["financial"] is None
    finally:
        handle.close()

"""Cross-check the full snapshot against the original CSV files when explicitly enabled."""

import csv
import os
from collections import Counter
from decimal import Decimal

import pytest
from sqlalchemy import text

from app.analytics.dashboard import Filters, overview
from app.database import engine
from app.ingestion.load import import_olist
from app.ingestion.profile import DEFAULT_SOURCE
from app.ingestion.spec import SOURCES

pytestmark = pytest.mark.skipif(
    os.getenv("COMMERCEIQ_OLIST_TEST") != "1",
    reason="set COMMERCEIQ_OLIST_TEST=1 after loading the full original Olist snapshot",
)


def read_source(table):
    filename = next(source.filename for source in SOURCES if source.table == table)
    with (DEFAULT_SOURCE / filename).open(encoding="utf-8-sig", newline="") as stream:
        yield from csv.DictReader(stream)


def test_order_and_sales_totals_agree_with_original_csv_files():
    orders = {row["order_id"]: row for row in read_source("orders")}
    customers = {row["customer_id"]: row["customer_unique_id"] for row in read_source("customers")}
    buyers = Counter()
    delivered = set()
    on_time = 0
    late = 0
    for order_id, order in orders.items():
        if order["order_status"] == "delivered":
            delivered.add(order_id)
            buyers[customers[order["customer_id"]]] += 1
            completed = order["order_delivered_customer_date"]
            if completed >= order["order_purchase_timestamp"]:
                if completed[:10] <= order["order_estimated_delivery_date"][:10]:
                    on_time += 1
                else:
                    late += 1
    prices = [
        Decimal(row["price"]) for row in read_source("order_items") if row["order_id"] in delivered
    ]
    with engine.connect() as connection:
        result = overview(connection, Filters())
        manifest = connection.execute(text("SELECT profile FROM olist_snapshot")).scalar_one()
        for source in SOURCES:
            actual = connection.execute(text(f"SELECT count(*) FROM {source.table}")).scalar_one()
            assert actual == manifest["files"][source.table]["rows"]
    current = result["current"]
    assert current["orders"] == len(orders)
    assert (current["new_buyers"], current["returning_buyers"]) == (len(buyers), 0)
    assert (current["on_time_deliveries"], current["late_deliveries"]) == (on_time, late)
    assert current["customers"] == len(set(customers.values()))
    assert Decimal(str(current["sales"])) == sum(prices)
    assert current["units"] == len(prices)
    assert current["repeat_rate"] == pytest.approx(
        sum(n > 1 for n in buyers.values()) * 100 / len(buyers)
    )
    assert current["cancellation_rate"] == pytest.approx(
        sum(order["order_status"] == "canceled" for order in orders.values()) * 100 / len(orders)
    )
    assert sum(point["orders"] for point in result["trend"]) == len(orders)
    assert sum(Decimal(str(point["sales"])) for point in result["trend"]) == sum(prices)
    assert sum(point["new_buyers"] for point in result["trend"]) == len(buyers)
    assert sum(point["late_deliveries"] for point in result["trend"]) == late
    assert sum(Decimal(str(row["sales"])) for row in result["categories"]) == sum(prices)
    assert sum(Decimal(str(row["sales"])) for row in result["states"]) == sum(prices)


def test_rerunning_the_import_keeps_the_existing_snapshot():
    with engine.connect() as connection:
        before = connection.execute(
            text("SELECT fingerprint, imported_at FROM olist_snapshot")
        ).one()
    assert import_olist(DEFAULT_SOURCE) is False
    with engine.connect() as connection:
        after = connection.execute(
            text("SELECT fingerprint, imported_at FROM olist_snapshot")
        ).one()
    assert after == before

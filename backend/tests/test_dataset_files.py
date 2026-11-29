import csv
from collections import defaultdict
from datetime import datetime, timedelta
from decimal import Decimal
from io import BytesIO

import pytest
from openpyxl import Workbook

from app.datasets.simulate import END, START, generate, promotion
from app.datasets.uploads import UploadPlan, preview, process_upload
from app.ingestion.profile import SourceError

CSV = b"""order_id,customer_id,order_date,order_status,product_id,unit_price,quantity,unit_cost,refund,category
order-1,buyer-a,2026-01-01,delivered,p1,12,2,5,3,Books
order-1,buyer-a,2026-01-01,delivered,p2,18,1,10,0,Games
order-2,buyer-a,2026-02-01,delivered,p1,12,1,5,0,Books
"""
MAPPING = {
    "order_id": "order_id",
    "customer_id": "customer_id",
    "purchased_at": "order_date",
    "status": "order_status",
    "product_id": "product_id",
    "unit_price": "unit_price",
    "quantity": "quantity",
    "cost": "unit_cost",
    "refund": "refund",
    "category": "category",
}


def plan():
    return UploadPlan(name="Local shop", currency="USD", provenance="synthetic", mapping=MAPPING)


def test_seeded_generation_has_linked_balanced_transactions(tmp_path):
    def run(subdirectory, seed):
        directory = tmp_path / subdirectory
        directory.mkdir()
        return generate(directory, 2400, seed)

    rows, profile = run("first", 168)
    _, repeated = run("repeated", 168)
    _, different = run("different", 169)
    assert profile == repeated
    assert profile["files"]["orders"]["sha256"] != different["files"]["orders"]["sha256"]
    assert profile["coverage"] == {"start": str(START), "end": str(END)}
    assert profile["files"]["orders"]["rows"] == 2400
    assert 100 < profile["quality_notes"]["repeat_orders"] < 1800
    assert profile["quality_notes"]["inactive_buyers_90_days"] > 0

    def read(table):
        with rows.paths[table].open(encoding="utf-8", newline="") as file:
            return list(csv.reader(file))

    orders = {row[0]: row for row in read("orders")}
    customers = {row[0] for row in read("customers")}
    assert all(row[1] in customers for row in orders.values())
    item_values = {}
    charged = defaultdict(Decimal)
    for row in read("order_items"):
        assert row[0] in orders
        price, freight = Decimal(row[5]), Decimal(row[6])
        charged[row[0]] += price + freight
        item_values[(row[0], row[1])] = price
        assert int(row[7]) >= 1 and Decimal(row[8]) > 0 and Decimal(row[9]) >= 0
    paid = defaultdict(Decimal)
    for row in read("order_payments"):
        paid[row[0]] += Decimal(row[4])
    assert paid == {
        order: total
        for order, total in charged.items()
        if orders[order][2] not in {"canceled", "unavailable"}
    }
    for order, line, when, amount, _reason in read("order_refunds"):
        assert 0 < Decimal(amount) <= item_values[(order, line)]
        assert orders[order][2] == "delivered"
        assert when >= orders[order][6]
    assert read("order_refunds")
    assert promotion(END - timedelta(days=3)) > promotion(END - timedelta(days=14))


def test_csv_preview_and_invalid_order_headers():
    value = preview(CSV, "orders.csv", None)
    assert "order_date" in value["columns"] and len(value["rows"]) == 3
    report = process_upload(CSV, "orders.csv", plan())
    assert report["valid"] and report["order_count"] == 2
    bad = CSV + b"order-1,buyer-other,2026-01-01,delivered,p1,12,2,5,0,Books\n"
    report = process_upload(bad, "orders.csv", plan())
    assert report["valid"] is False and report["errors"][0]["row"] == 5
    with pytest.raises(SourceError, match="repeated column names"):
        preview(b"order,order\n1,2\n", "bad.csv", None)


def test_excel_sheet_selection_and_dates():
    workbook = Workbook()
    workbook.active.title = "Read me"
    source = workbook.create_sheet("Orders")
    source.append(CSV.decode().splitlines()[0].split(","))
    source.append(
        ["order", "buyer", datetime(2026, 5, 10, 12), "delivered", "p1", 16.25, 1, 4.50, 0, "Books"]
    )
    file = BytesIO()
    workbook.save(file)
    raw = file.getvalue()
    assert preview(raw, "store.xlsx", None)["rows"] == []
    assert preview(raw, "store.xlsx", "Orders")["sheets"] == ["Read me", "Orders"]
    report = process_upload(raw, "store.xlsx", plan().model_copy(update={"sheet": "Orders"}))
    assert report["coverage"] == {"start": "2026-05-10", "end": "2026-05-10"}

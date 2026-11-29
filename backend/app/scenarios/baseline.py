"""Resolve a transaction-backed simulator reference within the authorized dataset."""

from datetime import date
from decimal import Decimal

from fastapi import HTTPException
from sqlalchemy import text

from app.datasets.global_sources import require_global
from app.datasets.registry import authorized_dataset, dataset_scope, describe
from app.scenarios.model import Reference, percentage

TRANSACTION_CATEGORY = (
    "coalesce(t.product_category_name_english, p.product_category_name, 'Uncategorized')"
)
TRANSACTION_PRODUCTS = """
    products p LEFT JOIN categories t USING (product_category_name)
"""
TRANSACTION = (
    """
    SELECT sum(i.quantity) AS units, sum(i.price) AS sales,
           CASE WHEN count(i.cost_value) = count(*) THEN sum(i.cost_value) END AS cost,
           CASE WHEN count(i.discount_value) = count(*) THEN sum(i.discount_value) END AS discounts,
           coalesce(sum(r.amount), 0) AS refunds, sum(i.freight_value) AS freight_charged,
           coalesce(sum(i.quantity) FILTER (WHERE f.first_purchase < o.order_purchase_timestamp), 0) AS returning
    FROM orders o JOIN customers c USING (customer_id)
    JOIN customer_first_purchases f USING (customer_unique_id)
    JOIN order_items i USING (order_id)
    JOIN products p USING (product_id)
    LEFT JOIN categories t USING (product_category_name)
    LEFT JOIN order_refunds r USING (order_id, order_item_id)
    WHERE o.order_status = 'delivered' AND o.order_purchase_timestamp >= CAST(:start AS date)
      AND o.order_purchase_timestamp < CAST(:end AS date) + 1
      AND (CAST(:category AS text) IS NULL OR """
    + TRANSACTION_CATEGORY
    + """ = :category)
"""
)
INTERNATIONAL = """
    WITH first_orders AS (
        SELECT customer_id, min(ordered_at) AS first_purchase
        FROM ae_orders WHERE order_status <> 'cancelled' GROUP BY customer_id
    )
    SELECT sum(i.quantity) AS units, sum(i.line_total) AS sales,
           sum(p.unit_cost * i.quantity) AS cost, sum(i.discount_amount) AS discounts,
           NULL AS refunds, NULL AS freight_charged,
           coalesce(sum(i.quantity) FILTER (WHERE f.first_purchase < o.ordered_at), 0) AS returning
    FROM ae_orders o JOIN first_orders f USING (customer_id)
    JOIN ae_order_items i USING (order_id) JOIN ae_products p USING (product_id)
    WHERE o.order_status <> 'cancelled'
      AND o.ordered_at >= (CAST(:start AS date)::timestamp AT TIME ZONE 'UTC')
      AND o.ordered_at < ((CAST(:end AS date) + 1)::timestamp AT TIME ZONE 'UTC')
      AND (CAST(:category AS text) IS NULL OR p.category = :category)
"""


def aggregate(connection, *, native, category_enabled, params):
    categories = []
    if category_enabled:
        category, products = (
            ("category", "ae_products") if native else (TRANSACTION_CATEGORY, TRANSACTION_PRODUCTS)
        )
        categories = list(
            connection.scalars(text(f"SELECT DISTINCT {category} FROM {products} ORDER BY 1"))
        )
    selected_category = params["category"]
    if selected_category is not None and selected_category not in categories:
        raise HTTPException(422, "Choose a product category from this dataset.")
    # Parallel hash joins can exhaust the shared memory of the local PostgreSQL
    # container when a whole transaction snapshot is selected.
    savepoint = connection.begin_nested()
    try:
        connection.execute(text("SET LOCAL max_parallel_workers_per_gather = 0"))
        data = (
            connection.execute(text(INTERNATIONAL if native else TRANSACTION), params)
            .mappings()
            .one()
        )
    finally:
        savepoint.rollback()
    return categories, data


def load_baseline(connection, user, dataset, start=None, end=None, category=None):
    if dataset == "unctad":
        require_global(connection, dataset)
        raise HTTPException(
            422,
            "UNCTAD publishes market totals. Choose a transaction dataset to model unit economics.",
        )
    native = dataset == "analytics-engineering"
    entry = None if native else authorized_dataset(connection, dataset, user)
    source = require_global(connection, dataset) if native else describe(connection, entry)
    if not source["ready"] or not source["coverage"]:
        raise HTTPException(422, "Import a transaction dataset to build a reference.")
    first, last = (date.fromisoformat(source["coverage"][key]) for key in ("start", "end"))
    start, end = start or first, end or last
    if not first <= start <= end <= last:
        raise HTTPException(422, f"Use dates within the dataset coverage of {first} to {last}.")
    params = {"start": start, "end": end, "category": category}
    category_enabled = bool(source["capabilities"].get("categories"))
    if native:
        categories, data = aggregate(
            connection, native=True, category_enabled=category_enabled, params=params
        )
    else:
        with dataset_scope(connection, entry.schema):
            categories, data = aggregate(
                connection, native=False, category_enabled=category_enabled, params=params
            )
    units = data["units"] or 0
    sales = data["sales"]
    recorded_discounts = data["discounts"]
    gross = sales + (recorded_discounts or 0) if units else None
    # Order-level payment refunds may include tax and shipping. Only line refunds
    # can be matched to merchandise value and category.
    refunds = (
        data["refunds"] if units and not native and source["capabilities"].get("refunds") else None
    )
    notes = [
        "Reference uses non-cancelled merchandise lines."
        if native
        else "Reference uses delivered merchandise lines.",
        "Shipping and operating overhead are assumptions. Customer freight charges do not establish carrier costs.",
    ]
    if native:
        notes.append("Order-level payment refunds cannot be assigned to merchandise lines.")
    return {
        "source": {
            key: source[key]
            for key in ("id", "name", "currency", "provenance", "source", "imported_at")
        },
        "period": {"start": start, "end": end},
        "category": category,
        "categories": categories,
        "observed": {
            "sales": sales,
            "refunds": refunds,
            "freight_charged": data["freight_charged"],
        },
        "reference": Reference(
            units=units,
            price=gross / units if units else None,
            discount=percentage(recorded_discounts, gross)
            if recorded_discounts is not None and gross
            else None,
            cost=data["cost"] / units if units and data["cost"] is not None else None,
            refund=percentage(refunds, sales) if refunds is not None and sales else None,
            returning_share=percentage(Decimal(data["returning"]), units),
        ),
        "notes": notes,
    }

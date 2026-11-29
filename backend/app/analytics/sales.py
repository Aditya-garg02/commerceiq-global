"""Read-only sales workspaces using the executive dashboard's scope and order grain."""

from collections import defaultdict
from datetime import date
from typing import Literal

from pydantic import Field
from sqlalchemy.engine import Connection

from app.analytics.dashboard import Filters, query_params
from app.analytics.workspace import scoped
from app.datasets.registry import dataset_scope, require_ready, resolve_dataset

Grain = Literal["day", "week", "month", "quarter", "year"]
SalesView = Literal["revenue", "products", "geography", "orders", "sellers"]
BUCKET_STEPS = {
    "day": "1 day",
    "week": "1 week",
    "month": "1 month",
    "quarter": "3 months",
    "year": "1 year",
}


class SalesFilters(Filters):
    grain: Grain = "month"
    order: Literal["highest", "lowest"] = "highest"
    geography: Literal["state", "city"] = "state"
    page: int = Field(1, ge=1, le=5000)
    page_size: int = Field(20, ge=1, le=100)


SERIES_CTES = """
, calendar AS (
    SELECT generate_series(date_trunc(:grain, CAST(:start AS timestamp)),
                           date_trunc(:grain, CAST(:end AS timestamp)),
                           CAST(:step AS interval))::date AS date
), bucket_sales AS (
    SELECT date_trunc(:grain, purchased)::date AS date,
           coalesce(sum(sales), 0) AS sales, count(*) AS orders,
           count(sales) AS delivered_orders, sum(units) AS units,
           sum(sales) / NULLIF(count(sales), 0) AS aov
    FROM scoped WHERE period = 'current' GROUP BY 1
), series AS (
    SELECT c.date,
           greatest(c.date, CAST(:start AS date)) AS starts,
           least((c.date + CAST(:step AS interval))::date - 1, CAST(:end AS date)) AS ends,
           c.date >= CAST(:start AS date) AND
               (c.date + CAST(:step AS interval))::date - 1 <= CAST(:end AS date) AS complete,
           coalesce(b.sales, 0) AS sales, coalesce(b.orders, 0) AS orders,
           coalesce(b.delivered_orders, 0) AS delivered_orders, coalesce(b.units, 0) AS units,
           round(b.aov, 2) AS aov,
           sum(coalesce(b.sales, 0)) OVER (ORDER BY c.date) AS cumulative,
           CASE WHEN count(*) OVER w = 3 THEN round(avg(coalesce(b.sales, 0)) OVER w, 2) END AS moving_average
    FROM calendar c LEFT JOIN bucket_sales b USING (date)
    WINDOW w AS (ORDER BY c.date ROWS BETWEEN 2 PRECEDING AND CURRENT ROW)
)
"""

SERIES = scoped(
    SERIES_CTES
    + """
SELECT s.*, previous.sales AS previous_sales, year_ago.sales AS year_ago_sales
FROM series s
LEFT JOIN series previous ON previous.date = (s.date - CAST(:step AS interval))::date
    AND previous.complete AND s.complete
LEFT JOIN series year_ago ON year_ago.date = date_trunc(:grain, s.date - interval '1 year')::date
    AND year_ago.complete AND s.complete
ORDER BY s.date
"""
)

REVENUE = scoped(
    SERIES_CTES
    + """
, category_values AS (
    SELECT l.category AS key,
           COALESCE(c.product_category_name_english, NULLIF(l.category, '__uncategorized__'),
                    'Uncategorized') AS label, sum(l.price) AS sales, sum(l.quantity) AS units
    FROM lines l LEFT JOIN categories c ON c.product_category_name = l.category
    WHERE l.period = 'current' AND l.order_status = 'delivered'
    GROUP BY 1, 2
)
SELECT (SELECT jsonb_agg(q ORDER BY date) FROM (
    SELECT s.*, previous.sales AS previous_sales, year_ago.sales AS year_ago_sales
    FROM series s
    LEFT JOIN series previous ON previous.date = (s.date - CAST(:step AS interval))::date
        AND previous.complete AND s.complete
    LEFT JOIN series year_ago ON year_ago.date = date_trunc(:grain, s.date - interval '1 year')::date
        AND year_ago.complete AND s.complete
) q) AS rows, (SELECT coalesce(jsonb_agg(c ORDER BY c.sales DESC, c.key), '[]'::jsonb)
                 FROM category_values c) AS categories
"""
)

PRODUCTS = scoped("""
, products_ranked AS (
    SELECT l.product_id AS id, l.category AS category_key,
           coalesce(c.product_category_name_english, nullif(l.category, '__uncategorized__'),
                    'Uncategorized') AS category,
           sum(l.price) AS sales, sum(l.quantity) AS units, count(DISTINCT l.order_id) AS orders
    FROM lines l LEFT JOIN categories c ON c.product_category_name = l.category
    WHERE l.period = 'current' AND l.order_status = 'delivered'
    GROUP BY 1, 2, 3
), contributions AS (
    SELECT *, rank() OVER (ORDER BY sales DESC) AS rank,
           sum(sales) OVER () AS total_sales,
           sum(sales) OVER (ORDER BY sales DESC, id ROWS UNBOUNDED PRECEDING) AS running_sales,
           count(*) OVER () AS total
    FROM products_ranked
)
SELECT id, category_key, category, sales, units, orders, rank, total,
       round(100 * sales / nullif(total_sales, 0), 2) AS share,
       round(100 * running_sales / nullif(total_sales, 0), 2) AS cumulative_share,
       CASE WHEN total_sales = 0 THEN NULL
            WHEN running_sales - sales < .8 * total_sales THEN 'A'
            WHEN running_sales - sales < .95 * total_sales THEN 'B' ELSE 'C' END AS abc
FROM contributions
ORDER BY CASE WHEN :order = 'lowest' THEN sales END ASC,
         CASE WHEN :order = 'highest' THEN sales END DESC, id
LIMIT :page_size OFFSET :offset
""")

GEOGRAPHY = scoped("""
, regional AS (
    SELECT period, customer_state AS state,
           CASE WHEN :geography = 'city' THEN customer_city ELSE '' END AS city,
           coalesce(sum(sales), 0) AS sales, count(*) AS orders,
           count(DISTINCT customer_unique_id) AS customers,
           round(sum(sales) / nullif(count(sales), 0), 2) AS aov,
           round(100.0 * count(*) FILTER (WHERE on_time) / nullif(count(on_time), 0), 2) AS on_time_rate,
           round(avg(extract(epoch FROM delivered - purchased) / 86400)
                 FILTER (WHERE order_status = 'delivered' AND delivered >= purchased), 2) AS delivery_days
    FROM scoped WHERE customer_state <> '--'
        AND (:geography <> 'city' OR customer_city <> 'Unreported')
    GROUP BY 1, 2, 3
)
SELECT c.state, c.city, c.sales, c.orders, c.customers, c.aov, c.on_time_rate, c.delivery_days,
       p.orders AS prior_orders,
       round(100.0 * (c.orders - p.orders) / nullif(p.orders, 0), 2) AS order_growth,
       count(*) OVER () AS total
FROM regional c LEFT JOIN regional p ON c.state = p.state AND c.city = p.city AND p.period = 'previous'
WHERE c.period = 'current'
ORDER BY CASE WHEN :order = 'lowest' THEN c.sales END ASC,
         CASE WHEN :order = 'highest' THEN c.sales END DESC, c.state, c.city
LIMIT :page_size OFFSET :offset
""")

ORDER_DETAILS = scoped("""
, statuses AS (
    SELECT order_status AS status, count(*) AS orders
    FROM scoped WHERE period = 'current' GROUP BY 1
), payments AS (
    SELECT p.payment_type AS method, count(*) AS payments, count(DISTINCT p.order_id) AS orders,
           sum(p.payment_value) AS amount
    FROM scoped s JOIN order_payments p USING (order_id)
    WHERE s.period = 'current' GROUP BY 1
), installments AS (
    SELECT p.payment_installments AS installments, count(*) AS payments, sum(p.payment_value) AS amount
    FROM scoped s JOIN order_payments p USING (order_id)
    WHERE s.period = 'current' GROUP BY 1
), trend AS (
    SELECT date_trunc(:grain, purchased)::date AS date, count(*) AS orders,
           count(*) FILTER (WHERE order_status = 'canceled') AS canceled,
           count(*) FILTER (WHERE on_time = false) AS late,
           count(on_time) AS measured_deliveries
    FROM scoped WHERE period = 'current' GROUP BY 1
), distributions AS (
    SELECT metric, bucket, count(*) AS orders
    FROM scoped s
    CROSS JOIN LATERAL (VALUES
        ('Order value', width_bucket(s.sales, ARRAY[0,25,50,100,200,500,1000]::numeric[])),
        ('Delivery days', CASE WHEN s.order_status = 'delivered' AND s.delivered >= s.purchased THEN
            width_bucket(extract(epoch FROM s.delivered - s.purchased) / 86400, ARRAY[0,3,6,11,16,31,61]::numeric[]) END)
    ) v(metric, bucket)
    WHERE s.period = 'current' AND bucket IS NOT NULL GROUP BY 1, 2
)
SELECT
    (SELECT coalesce(jsonb_agg(s ORDER BY s.orders DESC, s.status), '[]'::jsonb) FROM statuses s) AS statuses,
    (SELECT coalesce(jsonb_agg(p ORDER BY p.amount DESC, p.method), '[]'::jsonb) FROM payments p) AS payments,
    (SELECT coalesce(jsonb_agg(i ORDER BY i.installments), '[]'::jsonb) FROM installments i) AS installments,
    (SELECT coalesce(jsonb_agg(t ORDER BY t.date), '[]'::jsonb) FROM trend t) AS rows,
    (SELECT coalesce(jsonb_agg(d ORDER BY d.metric, d.bucket), '[]'::jsonb) FROM distributions d) AS distributions
""")

SELLERS = scoped("""
, seller_orders AS (
    SELECT l.seller_id, l.order_id, sum(l.price) AS sales, sum(l.quantity) AS units
    FROM lines l WHERE l.period = 'current' AND l.order_status = 'delivered'
    GROUP BY 1, 2
), performance AS (
    SELECT a.seller_id AS id, sum(a.sales) AS sales, sum(a.units) AS units, count(*) AS orders,
           round(avg(s.score), 2) AS review_score,
           round(100.0 * count(*) FILTER (WHERE s.on_time) / nullif(count(s.on_time), 0), 2) AS on_time_rate
    FROM seller_orders a JOIN scoped s USING (order_id)
    WHERE s.period = 'current' GROUP BY 1
), ranked AS (
    SELECT p.*, s.seller_city AS city, s.seller_state AS state,
           rank() OVER (ORDER BY sales DESC) AS rank,
           row_number() OVER (ORDER BY sales DESC, id) AS position, count(*) OVER () AS total,
           sales / nullif(sum(sales) OVER (), 0) AS share
    FROM performance p JOIN sellers s ON s.seller_id = p.id
), displayed AS (
    SELECT id, city, state, sales, units, orders, review_score, on_time_rate, rank, total,
           round(100 * share, 2) AS share
    FROM ranked
    ORDER BY CASE WHEN :order = 'lowest' THEN sales END ASC,
             CASE WHEN :order = 'highest' THEN sales END DESC, id
    LIMIT :page_size OFFSET :offset
)
SELECT
    (SELECT coalesce(jsonb_agg(x ORDER BY
        CASE WHEN :order = 'lowest' THEN sales END ASC,
        CASE WHEN :order = 'highest' THEN sales END DESC, id), '[]'::jsonb) FROM displayed x) AS rows,
    (SELECT round(100 * sum(share) FILTER (WHERE position <= 5), 2) FROM ranked) AS top_five_share,
    (SELECT round(10000 * sum(share * share), 2) FROM ranked) AS hhi,
    (SELECT count(*) FROM ranked) AS total
""").bindparams()


def change(value, baseline):
    return round(100 * (float(value) / float(baseline) - 1), 2) if baseline else None


def series_rows(rows):
    for row in rows:
        row["growth"] = change(row["sales"], row["previous_sales"])
        row["year_growth"] = change(row["sales"], row["year_ago_sales"])
    return rows


def seasonal_summary(rows, grain):
    if grain != "month":
        return []
    months = defaultdict(list)
    for row in rows:
        if row["complete"]:
            date_value = row["date"]
            month = (
                date.fromisoformat(date_value).month
                if isinstance(date_value, str)
                else date_value.month
            )
            months[month].append(float(row["sales"]))
    return [
        {"month": month, "sales": round(sum(values) / len(values), 2), "observations": len(values)}
        for month, values in sorted(months.items())
    ]


def parameters(connection, filters, grain, *, previous=False):
    params, dates, _ = query_params(connection, filters)
    if not previous:
        params.update(previous_start=None, previous_end=None)
    return params | {"grain": grain, "step": BUCKET_STEPS[grain]}, dates


def sales_analysis(connection: Connection, filters: SalesFilters, view: SalesView) -> dict:
    entry = resolve_dataset(connection, filters.dataset)
    require_ready(entry)
    with dataset_scope(connection, entry.schema):
        params, dates = parameters(connection, filters, filters.grain, previous=view == "geography")
        params["offset"] = (filters.page - 1) * filters.page_size
        if view in {"products", "geography"}:
            statement = PRODUCTS if view == "products" else GEOGRAPHY
            rows = [dict(row) for row in connection.execute(statement, params).mappings()]
            result = {"rows": rows, "total": rows[0]["total"] if rows else 0}
            if view == "products" and filters.product:
                result["demand"] = [
                    dict(row) for row in connection.execute(SERIES, params).mappings()
                ]
        elif view == "sellers" and not entry.capabilities.get("sellers"):
            result = {"rows": [], "total": 0, "top_five_share": None, "hhi": None}
        else:
            statement = {"revenue": REVENUE, "orders": ORDER_DETAILS, "sellers": SELLERS}[view]
            result = dict(connection.execute(statement, params).mappings().one())
            if view == "revenue":
                result["rows"] = series_rows(result["rows"] or [])
                result["seasonal"] = seasonal_summary(result["rows"], filters.grain)
    return result | {
        "dataset": entry.id,
        "currency": entry.currency,
        "provenance": entry.provenance,
        "view": view,
        "grain": filters.grain,
        "period": dates["period"],
        "comparison": dates["comparison"] if view == "geography" else None,
    }

"""Dataset-scoped customer, forecast, statistical, and financial analytics."""

from datetime import date

from sqlalchemy import text
from sqlalchemy.engine import Connection

from app.analytics.dashboard import SCOPE, Filters, query_params
from app.datasets.cache import get_cache
from app.datasets.registry import dataset_scope, require_ready, resolve_dataset


def scoped(statement: str):
    return text(SCOPE + statement)


SEGMENTATION = scoped("""
, customer_value AS (
    SELECT customer_unique_id, CAST(:end AS date) - max(purchased)::date AS recency,
           count(*) AS frequency, coalesce(sum(sales), 0) AS monetary
    FROM scoped
    WHERE period = 'current' AND order_status = 'delivered'
    GROUP BY customer_unique_id
), cutoffs AS (
    SELECT percentile_disc(.8) WITHIN GROUP (ORDER BY monetary) AS high_value
    FROM customer_value
), segments AS (
    SELECT CASE
        WHEN recency > 90 THEN 'Inactive'
        WHEN frequency >= 3 AND monetary >= high_value THEN 'Champions'
        WHEN frequency >= 3 THEN 'Loyal'
        WHEN frequency = 1 AND recency <= 30 THEN 'Recent single-order buyers'
        ELSE 'Active' END AS segment,
        recency, frequency, monetary
    FROM customer_value CROSS JOIN cutoffs
)
SELECT segment, count(*) AS customers, round(avg(recency), 1) AS average_recency,
       round(avg(frequency), 2) AS average_orders, round(avg(monetary), 2) AS average_spend,
       sum(monetary) AS sales
FROM segments GROUP BY segment ORDER BY customers DESC, segment
""")

COHORTS = scoped("""
, activity AS MATERIALIZED (
    SELECT DISTINCT s.customer_unique_id, date_trunc('month', s.purchased)::date AS active_month,
           date_trunc('month', h.first_purchase)::date AS cohort
    FROM scoped s JOIN customer_first_purchases h USING (customer_unique_id)
    WHERE s.period = 'current' AND s.order_status = 'delivered'
      AND h.first_purchase >= CAST(:start AS date) AND h.first_purchase < CAST(:end AS date) + 1
), enrolled AS MATERIALIZED (
    SELECT customer_unique_id, cohort FROM activity WHERE cohort = active_month
), sizes AS (
    SELECT cohort, count(*) AS cohort_size
    FROM enrolled GROUP BY cohort ORDER BY cohort DESC LIMIT 12
), counts AS (
    SELECT a.cohort, a.active_month, count(*) AS buyers
    FROM activity a JOIN enrolled USING (customer_unique_id, cohort)
    JOIN sizes USING (cohort)
    GROUP BY a.cohort, a.active_month
)
SELECT s.cohort, s.cohort_size, n.age,
       coalesce(c.buyers, 0) AS buyers,
       round(100.0 * coalesce(c.buyers, 0) / s.cohort_size, 2) AS retention
FROM sizes s CROSS JOIN generate_series(0, 11) AS n(age)
LEFT JOIN counts c ON c.cohort = s.cohort
    AND c.active_month = CAST(s.cohort + n.age * interval '1 month' AS date)
WHERE s.cohort + n.age * interval '1 month' <= CAST(:end AS date)
ORDER BY s.cohort DESC, n.age
""")

MONTHLY = scoped("""
, months AS (
    SELECT date_trunc('month', CAST(:start AS timestamp)) AS first_month,
           date_trunc('month', CAST(:end AS timestamp)) AS last_month
), complete AS (
    SELECT generate_series(
        CASE WHEN first_month::date = CAST(:start AS date) THEN first_month ELSE first_month + interval '1 month' END,
        CASE WHEN last_month + interval '1 month' - interval '1 day' = CAST(:end AS date)
             THEN last_month ELSE last_month - interval '1 month' END,
        interval '1 month'
    )::date AS month FROM months
), sales AS (
    SELECT date_trunc('month', purchased)::date AS month, sum(sales) AS sales
    FROM scoped WHERE period = 'current' GROUP BY 1
)
SELECT c.month, coalesce(s.sales, 0) AS sales FROM complete c
LEFT JOIN sales s USING (month) ORDER BY c.month
""")

STATISTICS = scoped("""
SELECT v.metric, count(*) AS observations, avg(v.amount) AS mean,
       percentile_cont(.5) WITHIN GROUP (ORDER BY v.amount) AS median,
       percentile_cont(.9) WITHIN GROUP (ORDER BY v.amount) AS p90,
       stddev_samp(v.amount) AS standard_deviation,
       min(v.amount) AS minimum, max(v.amount) AS maximum
FROM scoped s
CROSS JOIN LATERAL (VALUES
    ('order_value', CAST(s.sales AS double precision)),
    ('review_score', CAST(s.score AS double precision)),
    ('delivery_days', CASE WHEN s.delivered >= s.purchased THEN
        CAST(extract(epoch FROM s.delivered - s.purchased) AS double precision) / 86400 END)
) v(metric, amount)
WHERE s.period = 'current' AND s.order_status = 'delivered' AND v.amount IS NOT NULL
GROUP BY v.metric ORDER BY v.metric
""")

FINANCE = scoped("""
SELECT count(*) AS delivered_lines, count(i.cost_value) AS cost_lines,
       count(i.discount_value) AS discount_lines,
       sum(l.price) AS sales, coalesce(sum(r.amount), 0) AS refunds,
       sum(i.cost_value) AS cost, sum(i.discount_value) AS discounts
FROM lines l
JOIN order_items i USING (order_id, order_item_id)
LEFT JOIN order_refunds r USING (order_id, order_item_id)
WHERE l.period = 'current' AND l.order_status = 'delivered'
""")

MARKETING = scoped("""
SELECT marketing_channel AS channel, count(*) AS orders,
       count(DISTINCT customer_unique_id) AS buyers, coalesce(sum(sales), 0) AS sales
FROM scoped
WHERE period = 'current' AND order_status = 'delivered' AND marketing_channel IS NOT NULL
GROUP BY marketing_channel ORDER BY sales DESC, marketing_channel LIMIT 25
""")


def next_month(month: date) -> date:
    return date(month.year + (month.month == 12), month.month % 12 + 1, 1)


def forecast(rows: list[dict]) -> dict:
    history = [{"month": row["month"], "sales": float(row["sales"])} for row in rows]
    if len(history) < 4:
        return {"history": history, "predictions": [], "backtest_mae": None, "backtest_periods": 0}
    errors = [
        abs(history[i]["sales"] - history[i - 1]["sales"])
        for i in range(max(1, len(history) - 6), len(history))
    ]
    month, last_sales = history[-1]["month"], history[-1]["sales"]
    predictions = []
    for _ in range(3):
        month = next_month(month)
        predictions.append({"month": month, "sales": last_sales})
    return {
        "history": history,
        "predictions": predictions,
        "backtest_mae": sum(errors) / len(errors),
        "backtest_periods": len(errors),
    }


def finance(connection: Connection, params: dict, capabilities: dict) -> dict:
    if not any(capabilities.get(key) for key in ("costs", "refunds", "discounts", "marketing")):
        return {"financial": None, "marketing": []}
    financial = None
    marketing = []
    if any(capabilities.get(key) for key in ("costs", "refunds", "discounts")):
        raw = connection.execute(FINANCE, params).mappings().one()
        count = raw["delivered_lines"]
        refunds = raw["refunds"] if count and capabilities.get("refunds") else None
        cost = raw["cost"] if count and count == raw["cost_lines"] else None
        discounts = raw["discounts"] if count and count == raw["discount_lines"] else None
        net = raw["sales"] - refunds if refunds is not None else None
        profit = net - cost if net is not None and cost is not None else None
        financial = {
            "delivered_lines": count,
            "cost_coverage": raw["cost_lines"],
            "refunds": refunds,
            "discounts": discounts,
            "cost": cost,
            "net_sales": net,
            "gross_profit": profit,
            "gross_margin": 100 * profit / net if profit is not None and net else None,
        }
    if capabilities.get("marketing"):
        marketing = [dict(row) for row in connection.execute(MARKETING, params).mappings()]
    return {"financial": financial, "marketing": marketing}


def analyses(connection: Connection, filters: Filters, view: str) -> dict:
    entry = resolve_dataset(connection, filters.dataset)
    require_ready(entry)
    with dataset_scope(connection, entry.schema):
        params, dates, unfiltered = query_params(connection, filters)
        params.update(previous_start=None, previous_end=None)
        cached = get_cache(connection, view) if unfiltered else None
        if cached is not None:
            result = cached
        elif view == "economics":
            result = finance(connection, params, entry.capabilities)
        else:
            query = {
                "segmentation": SEGMENTATION,
                "cohorts": COHORTS,
                "forecasts": MONTHLY,
                "statistics": STATISTICS,
            }[view]
            rows = [dict(row) for row in connection.execute(query, params).mappings()]
            result = forecast(rows) if view == "forecasts" else {"rows": rows}
    return result | {
        "dataset": entry.id,
        "view": view,
        "currency": entry.currency,
        "provenance": entry.provenance,
        "period": dates["period"],
    }

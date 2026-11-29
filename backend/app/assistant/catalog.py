"""Typed questions and SQL templates scoped to the active source."""

import re
from dataclasses import dataclass
from pathlib import Path

from pydantic import BaseModel, Field

ANALYTICS = Path(__file__).resolve().parents[1] / "analytics"
MAX_ROWS = 50
YEARS = re.compile(r"\b(?:19|20)\d{2}\b")


@dataclass(frozen=True)
class Question:
    prompt: str
    title: str
    groups: tuple[str, ...]
    keywords: str


QUESTIONS = {
    "geography": Question(
        "Which countries or regions have the highest sales?",
        "Sales by geography",
        ("transaction", "international", "market"),
        r"countr|geograph|regions?|states?|market sales",
    ),
    "margin": Question(
        "Which products have the highest profit margin?",
        "Product margin ranking",
        ("international", "costed"),
        r"profit|margin",
    ),
    "monthly": Question(
        "Show monthly revenue over time",
        "Monthly product sales",
        ("transaction", "international"),
        r"month|sales trend|revenue trend|over time",
    ),
    "comparison": Question(
        "Compare monthly revenue across two years",
        "Monthly sales by year",
        ("transaction", "international"),
        r"compar(?:e|ison).*year|year.*compar(?:e|ison)|versus|\bvs\b",
    ),
    "segments": Question(
        "Which customer segments generate the most revenue?",
        "Revenue by customer segment",
        ("transaction", "international"),
        r"segments?|\brfm\b",
    ),
    "growth": Question(
        "Which country has the highest market growth?",
        "Year-over-year market growth",
        ("market",),
        r"growth|growing|fastest|year.over.year",
    ),
    "categories": Question(
        "Show the five worst-performing product categories",
        "Product category ranking",
        ("transaction", "international"),
        r"categor|assortment",
    ),
    "cohorts": Question(
        "Which customer cohorts have the strongest retention?",
        "First-month cohort retention",
        ("transaction",),
        r"cohorts?|retention|returning buyers",
    ),
    "anomalies": Question(
        "Identify unusual sales patterns",
        "Historical sales anomalies",
        ("transaction", "international"),
        r"unusual|anomal|outliers?|spikes?",
    ),
}


class Plan(BaseModel):
    model_config = {"extra": "forbid"}
    intent: str = Field(max_length=32)
    limit: int = Field(5, ge=1, le=MAX_ROWS, strict=True)
    lowest: bool = False


def supported_questions(group: str, costed: bool) -> dict[str, Question]:
    return {
        key: question
        for key, question in QUESTIONS.items()
        if group in question.groups or (costed and "costed" in question.groups)
    }


def match_question(question: str, previous: str | None = None) -> Plan | None:
    query = question.casefold()
    matched = re.search(r"\b(?:top|bottom|show|first|worst|best)\s+(\d{1,3})\b", query)
    limit = min(MAX_ROWS, max(1, int(matched[1]))) if matched else 5
    lowest = bool(re.search(r"lowest|worst|bottom|least", query))
    priority = (
        "anomalies",
        "cohorts",
        "segments",
        "margin",
        "growth",
        "categories",
        "comparison",
        "monthly",
        "geography",
    )
    for key in priority:
        if re.search(QUESTIONS[key].keywords, query):
            return Plan(intent=key, limit=limit, lowest=lowest)
    if (
        previous in QUESTIONS
        and YEARS.search(query)
        and re.match(r"^(?:and|what about|how about|in|for)\b", query)
    ):
        return Plan(intent=previous, limit=limit)
    return None


FACTS = {
    "transaction": """
        SELECT o.order_purchase_timestamp AS purchased, c.customer_state AS geography,
            coalesce(t.product_category_name_english, p.product_category_name,
                     'Uncategorized') AS category,
            i.product_id AS product, i.price AS sales,
            i.cost_value AS cost
        FROM orders o JOIN customers c USING (customer_id)
        JOIN order_items i USING (order_id) JOIN products p USING (product_id)
        LEFT JOIN categories t USING (product_category_name)
        WHERE o.order_status = 'delivered'
          AND o.order_purchase_timestamp >= CAST(:start AS date)
          AND o.order_purchase_timestamp < CAST(:end AS date) + 1
    """,
    "international": """
        SELECT o.ordered_at AT TIME ZONE 'UTC' AS purchased,
            c.country_code AS geography, c.customer_segment AS segment,
            p.category, p.product_name AS product, i.line_total AS sales,
            p.unit_cost * i.quantity AS cost
        FROM ae_orders o JOIN ae_customers c USING (customer_id)
        JOIN ae_order_items i USING (order_id) JOIN ae_products p USING (product_id)
        WHERE o.order_status <> 'cancelled'
          AND o.ordered_at >= (CAST(:start AS date)::timestamp AT TIME ZONE 'UTC')
          AND o.ordered_at < ((CAST(:end AS date) + 1)::timestamp AT TIME ZONE 'UTC')
    """,
}
MARKET_FACTS = """
    SELECT year, economy, economy_name AS label, usd_millions AS value
    FROM market_observations
    WHERE series = 'total' AND enterprise_size = '00' AND sale = 'TOTURN' AND activity = 'TOT'
      AND market = 'C00001' AND economy = ANY(CAST(:economies AS text[]))
      AND usd_millions IS NOT NULL AND year IN (:year, :prior_year)
"""
CUSTOMER_SCOPE = (ANALYTICS / "scope.sql").read_text(encoding="utf8")
CUSTOMER_SEGMENTS = (
    CUSTOMER_SCOPE
    + (ANALYTICS / "customer_members.sql").read_text(encoding="utf8")
    + (ANALYTICS / "customer_detail.sql").read_text(encoding="utf8")
)
CUSTOMER_RETENTION = CUSTOMER_SCOPE + (ANALYTICS / "customer_retention.sql").read_text(
    encoding="utf8"
)
COMMON = {
    "previous_start": None,
    "previous_end": None,
    "status": None,
    "state": None,
    "payment": None,
    "seller": None,
    "product": None,
    "category": None,
    "bucket": "month",
    "grain": "month",
    "step": "1 month",
    "view": "segments",
    "inactive_days": 90,
    "sort": "value",
    "buyer": None,
    "offset": 0,
    "page_size": 0,
}


@dataclass(frozen=True)
class Query:
    statement: str
    definition: str
    dimension: str
    value_label: str
    unit: str
    chart: str = "bar"
    additional: tuple[tuple[str, str], ...] = ()

    def columns(self) -> list[dict[str, str]]:
        return [
            {"key": key, "label": label}
            for key, label in (
                ("label", self.dimension),
                ("value", self.value_label),
                *self.additional,
            )
        ]


def compile_query(group: str, plan: Plan, years: tuple[int, int]) -> Query:
    direction = "ASC" if plan.lowest else "DESC"
    key = plan.intent
    if group == "market":
        base = f"WITH observed AS ({MARKET_FACTS}) "
        if key == "growth":
            return Query(
                base
                + f"""SELECT recent.label,
                    round(100.0 * (recent.value / prior.value - 1), 2) AS value
                FROM observed recent JOIN observed prior USING (economy)
                WHERE recent.year = :year AND prior.year = :prior_year AND prior.value > 0
                ORDER BY value {direction}, recent.label LIMIT :limit""",
                "Percentage change in published current-USD e-commerce sales versus the preceding reporting year. Requires both observations and a positive baseline.",
                "Economy",
                "Annual change",
                "percent",
            )
        return Query(
            base
            + f"""SELECT label, value FROM observed WHERE year = :year
            ORDER BY value {direction}, label LIMIT :limit""",
            "UNCTAD total e-commerce sales for the selected reporting year. Each value is a published economy-level observation in current USD millions.",
            "Economy",
            "Reported sales",
            "usd-millions",
        )
    sale = (
        "Sum of delivered product-line prices. Freight is excluded."
        if group == "transaction"
        else "Recorded line totals after discounts on non-cancelled orders. Tax, shipping and refunds are reported separately."
    )
    base = f"WITH facts AS ({FACTS[group]}) "
    if key == "margin":
        return Query(
            base
            + f"""SELECT product AS label,
                round(100.0 * (sum(sales) - sum(cost)) / nullif(sum(sales), 0), 2) AS value,
                sum(sales) AS sales
            FROM facts GROUP BY product
            HAVING count(cost) = count(*) AND sum(sales) > 0
            ORDER BY value {direction}, sales DESC, label LIMIT :limit""",
            "Gross merchandise margin is (product sales − recorded costs) ÷ product sales. Products require cost on every matching line and positive sales. Refunds are separate.",
            "Product",
            "Gross margin",
            "percent",
            additional=(("sales", "Product sales"),),
        )
    if key == "segments" and group == "transaction":
        return Query(
            f"""WITH result AS ({CUSTOMER_SEGMENTS})
                SELECT segment.label, segment.sales AS value, segment.customers
                FROM result CROSS JOIN LATERAL jsonb_to_recordset(result.segments)
                    AS segment(label text, sales numeric, customers bigint)
                ORDER BY value {direction}, label LIMIT :limit""",
            "Product sales by the existing tie-aware RFM segments, using the selected period and the 90-day inactivity threshold.",
            "RFM segment",
            "Product sales",
            "currency",
            additional=(("customers", "Buyers"),),
        )
    if key == "cohorts":
        return Query(
            f"""WITH result AS ({CUSTOMER_RETENTION})
                SELECT cell.cohort AS label, cell.retention AS value, cell.size, cell.buyers
                FROM result CROSS JOIN LATERAL jsonb_to_recordset(result.cells)
                    AS cell(cohort date, age integer, retention numeric, size bigint, buyers bigint)
                WHERE cell.age = 1 ORDER BY value {direction}, label DESC LIMIT :limit""",
            "First-month retention among the latest 18 eligible acquisition cohorts. Only cohorts with a complete first follow-up month appear.",
            "Acquisition month",
            "First-month retention",
            "percent",
            additional=(("size", "Cohort buyers"), ("buyers", "Returning buyers")),
        )
    if key == "comparison":
        return Query(
            base
            + """SELECT extract(month FROM purchased)::int AS label,
                sum(sales) FILTER (WHERE extract(year FROM purchased) = :first_year) AS value,
                sum(sales) FILTER (WHERE extract(year FROM purchased) = :second_year) AS comparison
            FROM facts WHERE extract(year FROM purchased) IN (:first_year, :second_year)
            GROUP BY label ORDER BY label LIMIT 12""",
            sale
            + " Calendar months are aligned across the two selected years. Unobserved values stay blank.",
            "Calendar month",
            str(years[0]),
            "currency",
            "line",
            (("comparison", str(years[1])),),
        )
    if key in {"anomalies", "monthly"}:
        monthly = (
            base
            + """, months AS (
            SELECT date_trunc('month', purchased)::date AS label, sum(sales) AS value
            FROM facts GROUP BY 1
        ) """
        )
        if key == "monthly":
            return Query(
                monthly
                + """SELECT label, value FROM (
                    SELECT label, value FROM months ORDER BY label DESC LIMIT :limit
                ) recent ORDER BY label LIMIT :limit""",
                sale
                + " The result contains up to 50 observed calendar months ending in the selected period.",
                "Month",
                "Product sales",
                "currency",
                "line",
            )
        return Query(
            monthly
            + """, baseline AS (
                SELECT label, value, avg(value) OVER prior AS expected,
                    stddev_samp(value) OVER prior AS spread,
                    count(*) OVER prior AS periods, lag(label, 6) OVER (ORDER BY label) AS prior_start
                FROM months WHERE label >= CAST(:start AS date)
                    AND label + interval '1 month' <= CAST(:end AS date) + 1
                WINDOW prior AS (ORDER BY label ROWS BETWEEN 6 PRECEDING AND 1 PRECEDING)
            ), scored AS (
                SELECT label, value, round(expected, 2) AS expected,
                    round((value - expected) / nullif(spread, 0), 2) AS z
                FROM baseline WHERE periods = 6 AND prior_start = label - interval '6 months'
            ) SELECT label, value, expected, z FROM scored WHERE z >= 2 OR z <= -2
            ORDER BY abs(z) DESC, label DESC LIMIT :limit""",
            sale
            + " A retrospective alert requires a complete month, six consecutive prior months, and an absolute z-score of at least 2.",
            "Month",
            "Product sales",
            "currency",
            "bar",
            (("expected", "Prior mean"), ("z", "Z-score")),
        )
    dimension, label = {
        "geography": ("geography", "Customer state" if group == "transaction" else "Country code"),
        "categories": ("category", "Category"),
        "segments": ("segment", "Source customer segment"),
    }[key]
    return Query(
        base
        + f"""SELECT {dimension} AS label, sum(sales) AS value
        FROM facts GROUP BY {dimension} ORDER BY value {direction}, label LIMIT :limit""",
        sale
        + (
            " Results are grouped by customer state."
            if key == "geography" and group == "transaction"
            else ""
        ),
        label,
        "Product sales",
        "currency",
    )

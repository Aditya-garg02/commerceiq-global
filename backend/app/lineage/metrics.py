"""Maintained metric contracts for implemented analytical paths."""

from dataclasses import dataclass

from app.analytics import customer, dashboard, forecasting, global_views, workspace

SALES_SCOPE = (
    "orders.order_id",
    "orders.customer_id",
    "orders.order_status",
    "orders.order_purchase_timestamp",
    "customers.customer_id",
    "customers.customer_state",
    "order_items.order_id",
    "order_items.product_id",
    "order_items.seller_id",
    "products.product_id",
    "products.product_category_name",
    "order_payments.order_id",
    "order_payments.payment_type",
)
PRODUCT_SALES = (*SALES_SCOPE, "order_items.price")
BUYER = "customers.customer_unique_id"
FIRST = "customer_first_purchases.first_purchase"
ORDER_FILTERS = (
    "Purchase dates",
    "Status",
    "Customer state",
    "Category",
    "Product",
    "Seller",
    "Payment method",
)
NATIVE_SCOPE = (
    "ae_orders.order_id",
    "ae_orders.ordered_at",
    "ae_orders.customer_id",
    "ae_customers.customer_id",
    "ae_customers.country_code",
)
NATIVE_SALES = (
    *NATIVE_SCOPE,
    "ae_orders.order_status",
    "ae_order_items.order_id",
    "ae_order_items.line_total",
    "ae_order_items.product_id",
    "ae_products.product_id",
)
NATIVE_FILTERS = ("UTC purchase dates", "Customer country", "Trend interval")
MARKET_INPUTS = tuple(
    "market:total." + field
    for field in (
        "series",
        "year",
        "economy",
        "economy_name",
        "market",
        "enterprise_size",
        "sale",
        "activity",
        "usd_millions",
        "turnover_pct",
        "usd_note",
        "turnover_note",
    )
)


@dataclass(frozen=True)
class Metric:
    id: str
    label: str
    formula: str
    limitation: str
    inputs: tuple[str, ...]
    filters: tuple[str, ...]
    sql: str
    service: str
    endpoint: str
    display: str
    route: str
    report: tuple[str, str, str] | None = None


EXECUTIVE = (
    "Executive report",
    "reporting/builder.py · analyze → overview",
    "POST /api/reports/export/{format}",
)
FORECAST = (
    "Forecast report",
    "reporting/builder.py · analyze → forecast_analysis",
    "POST /api/reports/export/{format}",
)
MARKET_REPORT = (
    "Market comparison report",
    "analytics/global_views.py · market_report → market_series",
    "GET /api/markets/export/{format}",
)


def executive(id, label, formula, limitation, inputs, display):
    return Metric(
        id,
        label,
        formula,
        limitation,
        inputs,
        ORDER_FILTERS,
        dashboard.SQL.text,
        "analytics/dashboard.py · overview",
        "GET /api/dashboard",
        display,
        "/",
        EXECUTIVE,
    )


def native(id, label, formula, limitation, inputs, display):
    return Metric(
        id,
        label,
        formula,
        limitation,
        inputs,
        NATIVE_FILTERS,
        global_views.INTERNATIONAL.text,
        "analytics/global_views.py · international_sales",
        "GET /api/international",
        display,
        "/international",
    )


TRANSACTIONS = (
    executive(
        "revenue",
        "Total revenue",
        "SUM(matching delivered product line prices)",
        "Line prices exclude freight. Only delivered orders contribute to sales.",
        PRODUCT_SALES,
        "Executive dashboard · product sales KPI and trend",
    ),
    executive(
        "aov",
        "Average order value",
        "SUM(delivered product sales) ÷ COUNT(orders with measured sales)",
        "Line amounts are aggregated per order first. A missing denominator leaves the result unavailable.",
        PRODUCT_SALES,
        "Executive dashboard · average order value KPI",
    ),
    executive(
        "customers",
        "Unique customers",
        "COUNT(DISTINCT permanent customer ID) in the filtered order scope",
        "This executive metric includes all matching order statuses unless a status filter is applied.",
        (*SALES_SCOPE, BUYER),
        "Executive dashboard · distinct customers KPI",
    ),
    executive(
        "repeat-rate",
        "Repeat purchase rate",
        "100 × delivered buyers with more than one matching order ÷ delivered buyers",
        "This measures repeat purchasing within the selected period. Earlier purchases outside the period do not count toward repeat frequency.",
        (*SALES_SCOPE, BUYER, FIRST),
        "Executive dashboard · repeat purchase KPI",
    ),
    Metric(
        "rfm",
        "RFM scores",
        "min(5, 1 + floor(5 × percent_rank())) for recency (descending), frequency and monetary value (ascending)",
        "Rules use delivered orders within the filter scope. Ties share their rank.",
        (*PRODUCT_SALES, BUYER, FIRST),
        (*ORDER_FILTERS, "Inactivity threshold for segments"),
        customer.DETAIL.text,
        "analytics/customer.py · customer_analysis",
        "GET /api/customer/segments",
        "Customer intelligence · RFM charts and customer table",
        "/customers/segments",
    ),
    Metric(
        "cohorts",
        "Cohort retention",
        "100 × distinct enrolled buyers active at age n ÷ acquisition cohort size",
        "Enrollment requires the first observed delivered purchase inside the filter scope. Only complete observed periods are shown.",
        (*PRODUCT_SALES, BUYER, FIRST),
        (*ORDER_FILTERS, "Weekly or monthly cohort grain"),
        customer.RETENTION.text,
        "analytics/customer.py · customer_analysis",
        "GET /api/customer/retention",
        "Customer intelligence · cohort retention heatmap",
        "/customers/retention",
    ),
    Metric(
        "forecast",
        "Forecasted revenue",
        "Selected time-series model fitted to complete calendar buckets of delivered product sales",
        "Rolling one-step validation uses past observations only. Estimates and intervals depend on model and data coverage.",
        PRODUCT_SALES,
        (*ORDER_FILTERS, "Grain", "Model", "Horizon"),
        forecasting.SERIES.text,
        "analytics/forecasting.py · forecast_analysis → evaluate → fit",
        "GET /api/forecast",
        "Sales forecasting · observed and predicted revenue",
        "/forecast",
        FORECAST,
    ),
)
TRANSACTION_PROFIT = Metric(
    "gross-profit",
    "Gross profit",
    "Delivered product sales − recorded line refunds − recorded line costs",
    "Costs must cover every selected delivered line. Refunded units retain their recorded cost. Freight and overhead are excluded.",
    (
        *PRODUCT_SALES,
        "order_items.order_item_id",
        "order_items.cost_value",
        "order_refunds.order_id",
        "order_refunds.order_item_id",
        "order_refunds.amount",
    ),
    ORDER_FILTERS,
    workspace.FINANCE.text,
    "analytics/workspace.py · analyses → finance",
    "GET /api/analytics/economics",
    "Analytics workspace · profitability",
    "/analytics",
)
INTERNATIONAL = (
    native(
        "revenue",
        "Total revenue",
        "SUM(line_total) from non-cancelled merchandise lines",
        "Merchandise sales are measured after line discounts, before refunds, shipping and tax.",
        NATIVE_SALES,
        "International sales · merchandise sales KPI and trend",
    ),
    native(
        "aov",
        "Average order value",
        "AVG(order-level merchandise sales) where merchandise sales are measured",
        "Cancelled orders lack merchandise totals. Shipping and tax are excluded.",
        NATIVE_SALES,
        "International sales · average order value KPI",
    ),
    native(
        "customers",
        "Unique customers",
        "COUNT(DISTINCT customer_id) among placed orders",
        "This count includes customers with only cancelled orders in the selected scope.",
        NATIVE_SCOPE,
        "International sales · buyers KPI",
    ),
    native(
        "gross-profit",
        "Gross profit",
        "SUM(line_total − quantity × recorded standard unit cost)",
        "This is merchandise gross profit before refunds. Refunds are measured at the payment and order grain.",
        (
            *NATIVE_SALES,
            "ae_order_items.quantity",
            "ae_products.unit_cost",
        ),
        "International sales · gross profit KPI and trend",
    ),
    native(
        "refund-rate",
        "Refund rate",
        "100 × placed orders with a recorded refund ÷ placed orders with successful collections",
        "This is an order-level incidence rate. The refund ledger may contain tax and shipping amounts.",
        (
            *NATIVE_SCOPE,
            "ae_refunds.order_id",
            "ae_payments.order_id",
            "ae_payments.payment_status",
            "ae_payments.amount",
        ),
        "International sales · refund rate KPI",
    ),
)
MARKET = Metric(
    "market-sales",
    "Country-level market statistics",
    "Select the published total, domestic or international observation for the reporting economy and year",
    "Values are published in USD millions or percent of turnover. Missing observations stay missing. The view excludes aggregate geography codes.",
    MARKET_INPUTS,
    ("Reporting year", "Market measure", "Economy", "Continent in display"),
    global_views.MARKETS.text,
    "analytics/global_views.py · market_series",
    "GET /api/markets",
    "Global Intelligence · world map, country ranking and reporting heatmap",
    "/markets",
    MARKET_REPORT,
)


def metrics(source):
    if source["kind"] == "market":
        return (MARKET,)
    if source["kind"] == "international":
        return INTERNATIONAL
    if all(source["capabilities"].get(key) for key in ("costs", "refunds")):
        return (*TRANSACTIONS, TRANSACTION_PROFIT)
    return TRANSACTIONS

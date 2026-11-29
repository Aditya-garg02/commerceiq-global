"""Column-level access for the restricted analyst queries."""

from psycopg import sql
from sqlalchemy import text

READER = "commerceiq_assistant_reader"
TRANSACTION_COLUMNS = {
    "orders": (
        "order_id",
        "customer_id",
        "order_status",
        "order_purchase_timestamp",
        "order_delivered_customer_date",
        "order_estimated_delivery_date",
        "marketing_channel",
    ),
    "customers": ("customer_id", "customer_unique_id", "customer_state", "customer_city"),
    "order_items": (
        "order_id",
        "order_item_id",
        "product_id",
        "seller_id",
        "price",
        "quantity",
        "cost_value",
    ),
    "products": ("product_id", "product_category_name"),
    "categories": ("product_category_name", "product_category_name_english"),
    "order_reviews": ("order_id", "review_score"),
    "order_payments": ("order_id", "payment_type"),
    "customer_first_purchases": ("customer_unique_id", "first_purchase"),
}
MARKET_COLUMNS = {
    "market_observations": (
        "series",
        "year",
        "economy",
        "economy_name",
        "market",
        "enterprise_size",
        "sale",
        "activity",
        "usd_millions",
    ),
}
NATIVE_COLUMNS = {
    "ae_orders": ("order_id", "customer_id", "ordered_at", "order_status"),
    "ae_customers": ("customer_id", "country_code", "customer_segment"),
    "ae_order_items": ("order_id", "product_id", "quantity", "line_total"),
    "ae_products": ("product_id", "unit_cost", "product_name", "category"),
}


def grant_reader(connection, schema: str, tables: dict[str, tuple[str, ...]]) -> None:
    ident = sql.Identifier
    with connection.connection.driver_connection.cursor() as cursor:
        cursor.execute(
            sql.SQL("GRANT USAGE ON SCHEMA {} TO {}").format(ident(schema), ident(READER))
        )
        for name, columns in tables.items():
            cursor.execute(
                sql.SQL("GRANT SELECT ({}) ON TABLE {} TO {}").format(
                    sql.SQL(", ").join(map(ident, columns)), ident(schema, name), ident(READER)
                )
            )


def provision_reader(connection) -> None:
    connection.execute(text("SELECT pg_advisory_xact_lock(140811035, 7)"))
    connection.execute(
        text(f"""
        DO $$ BEGIN
            IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = '{READER}') THEN
                CREATE ROLE {READER} NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
            END IF;
        END $$
    """)
    )
    connection.execute(text(f"GRANT {READER} TO CURRENT_USER"))
    workspace = connection.execute(text("SELECT current_schema()")).scalar_one()
    grant_reader(connection, workspace, TRANSACTION_COLUMNS | MARKET_COLUMNS | NATIVE_COLUMNS)
    schemas = connection.execute(text("SELECT schema_name FROM dataset_registry")).scalars()
    for schema in schemas:
        grant_reader(connection, schema, TRANSACTION_COLUMNS)

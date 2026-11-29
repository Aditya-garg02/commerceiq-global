"""Create a normalized Olist snapshot and import manifest."""

from alembic import op

revision = "0001_olist"
down_revision = None
branch_labels = None
depends_on = None


DDL = (
    """
    CREATE TABLE olist_snapshot (
        id smallint PRIMARY KEY CHECK (id = 1),
        fingerprint varchar(64) NOT NULL,
        imported_at timestamptz NOT NULL DEFAULT now(),
        profile jsonb NOT NULL
    )
    """,
    """
    CREATE TABLE categories (
        product_category_name text PRIMARY KEY,
        product_category_name_english text NOT NULL
    )
    """,
    """
    CREATE TABLE customers (
        customer_id varchar(32) PRIMARY KEY,
        customer_unique_id varchar(32) NOT NULL,
        customer_zip_code_prefix varchar(5) NOT NULL,
        customer_city text NOT NULL,
        customer_state char(2) NOT NULL
    )
    """,
    """
    CREATE TABLE sellers (
        seller_id varchar(32) PRIMARY KEY,
        seller_zip_code_prefix varchar(5) NOT NULL,
        seller_city text NOT NULL,
        seller_state char(2) NOT NULL
    )
    """,
    """
    CREATE TABLE products (
        product_id varchar(32) PRIMARY KEY,
        product_category_name text,
        product_name_length integer,
        product_description_length integer,
        product_photos_qty integer,
        product_weight_g integer,
        product_length_cm integer,
        product_height_cm integer,
        product_width_cm integer
    )
    """,
    """
    CREATE TABLE orders (
        order_id varchar(32) PRIMARY KEY,
        customer_id varchar(32) NOT NULL REFERENCES customers,
        order_status text NOT NULL CHECK (order_status IN (
            'approved', 'canceled', 'created', 'delivered', 'invoiced',
            'processing', 'shipped', 'unavailable'
        )),
        order_purchase_timestamp timestamp NOT NULL,
        order_approved_at timestamp,
        order_delivered_carrier_date timestamp,
        order_delivered_customer_date timestamp,
        order_estimated_delivery_date timestamp NOT NULL
    )
    """,
    """
    CREATE TABLE order_items (
        order_id varchar(32) REFERENCES orders,
        order_item_id integer CHECK (order_item_id > 0),
        product_id varchar(32) NOT NULL REFERENCES products,
        seller_id varchar(32) NOT NULL REFERENCES sellers,
        shipping_limit_date timestamp NOT NULL,
        price numeric(12, 2) NOT NULL CHECK (price >= 0),
        freight_value numeric(12, 2) NOT NULL CHECK (freight_value >= 0),
        PRIMARY KEY (order_id, order_item_id)
    )
    """,
    """
    CREATE TABLE order_payments (
        order_id varchar(32) REFERENCES orders,
        payment_sequential integer CHECK (payment_sequential > 0),
        payment_type text NOT NULL,
        payment_installments integer NOT NULL CHECK (payment_installments >= 0),
        payment_value numeric(12, 2) NOT NULL CHECK (payment_value >= 0),
        PRIMARY KEY (order_id, payment_sequential)
    )
    """,
    """
    CREATE TABLE order_reviews (
        source_row_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        review_id varchar(32) NOT NULL,
        order_id varchar(32) NOT NULL REFERENCES orders,
        review_score smallint NOT NULL CHECK (review_score BETWEEN 1 AND 5),
        review_comment_title text,
        review_comment_message text,
        review_creation_date timestamp NOT NULL,
        review_answer_timestamp timestamp NOT NULL
    )
    """,
    """
    CREATE TABLE geolocation (
        source_row_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        geolocation_zip_code_prefix varchar(5) NOT NULL,
        geolocation_lat double precision NOT NULL,
        geolocation_lng double precision NOT NULL,
        geolocation_city text NOT NULL,
        geolocation_state char(2) NOT NULL
    )
    """,
    "CREATE INDEX ix_orders_purchase ON orders (order_purchase_timestamp)",
    "CREATE INDEX ix_orders_customer ON orders (customer_id)",
    "CREATE INDEX ix_customers_unique ON customers (customer_unique_id)",
    "CREATE INDEX ix_customers_state ON customers (customer_state)",
    "CREATE INDEX ix_items_product ON order_items (product_id, order_id)",
    "CREATE INDEX ix_items_seller ON order_items (seller_id, order_id)",
    "CREATE INDEX ix_products_category ON products (product_category_name, product_id)",
    "CREATE INDEX ix_payments_type ON order_payments (payment_type, order_id)",
    "CREATE INDEX ix_reviews_order ON order_reviews (order_id)",
    "CREATE INDEX ix_geo_zip ON geolocation (geolocation_zip_code_prefix)",
)


def upgrade():
    for statement in DDL:
        op.execute(statement)


def downgrade():
    for table in (
        "geolocation",
        "order_reviews",
        "order_payments",
        "order_items",
        "orders",
        "products",
        "sellers",
        "customers",
        "categories",
        "olist_snapshot",
    ):
        op.drop_table(table)

"""Store official market observations and native international transaction facts."""

from alembic import op

revision = "0006_global_sources"
down_revision = "0005_workspace_access"
branch_labels = None
depends_on = None


def upgrade():
    op.execute("""
        CREATE TABLE global_source_imports (
            source_id text PRIMARY KEY CHECK (source_id IN ('unctad', 'analytics-engineering')),
            fingerprint char(64) NOT NULL,
            imported_at timestamptz NOT NULL DEFAULT now(),
            profile jsonb NOT NULL
        )
    """)
    op.execute("""
        CREATE TABLE market_observations (
            series text NOT NULL, year smallint NOT NULL CHECK (year BETWEEN 1900 AND 2200),
            economy text NOT NULL, economy_name text NOT NULL,
            market text NOT NULL, market_name text NOT NULL, enterprise_size text NOT NULL,
            enterprise_name text NOT NULL, sale text NOT NULL, sale_name text NOT NULL,
            activity text NOT NULL, activity_name text NOT NULL,
            usd_millions numeric, usd_note text, usd_missing text,
            national_millions numeric, national_note text, national_missing text,
            turnover_pct numeric, turnover_note text, turnover_missing text,
            PRIMARY KEY (series, year, economy, market, enterprise_size, sale, activity)
        )
    """)
    op.execute("""
        CREATE INDEX market_comparable_observations ON market_observations (market, year, economy)
        WHERE series = 'total' AND enterprise_size = '00' AND sale = 'TOTURN' AND activity = 'TOT'
    """)
    op.execute("""
        CREATE TABLE ae_customers (
            customer_id text PRIMARY KEY, created_at date NOT NULL,
            country_code char(2) NOT NULL CHECK (country_code ~ '^[A-Z]{2}$'),
            acquisition_channel text NOT NULL, customer_segment text NOT NULL
        )
    """)
    op.execute("""
        CREATE TABLE ae_products (
            product_id text PRIMARY KEY, sku text UNIQUE NOT NULL, product_name text NOT NULL,
            category text NOT NULL, unit_cost numeric(14, 2) NOT NULL CHECK (unit_cost >= 0),
            list_price numeric(14, 2) NOT NULL CHECK (list_price >= 0)
        )
    """)
    op.execute("""
        CREATE TABLE ae_orders (
            order_id text PRIMARY KEY, customer_id text NOT NULL REFERENCES ae_customers,
            ordered_at timestamptz NOT NULL, order_status text NOT NULL CHECK (
                order_status IN ('completed', 'partially_refunded', 'refunded', 'cancelled')),
            currency char(3) NOT NULL CHECK (currency = 'USD'),
            subtotal numeric(14, 2) NOT NULL CHECK (subtotal >= 0),
            tax_amount numeric(14, 2) NOT NULL CHECK (tax_amount >= 0),
            shipping_amount numeric(14, 2) NOT NULL CHECK (shipping_amount >= 0),
            order_total numeric(14, 2) NOT NULL CHECK (order_total = subtotal + tax_amount + shipping_amount)
        )
    """)
    op.execute("CREATE INDEX ae_orders_date ON ae_orders (ordered_at, customer_id)")
    op.execute("CREATE INDEX ae_orders_customer ON ae_orders (customer_id)")
    op.execute("""
        CREATE TABLE ae_order_items (
            order_item_id text PRIMARY KEY, order_id text NOT NULL REFERENCES ae_orders,
            product_id text NOT NULL REFERENCES ae_products, quantity integer NOT NULL CHECK (quantity > 0),
            unit_price numeric(14, 2) NOT NULL CHECK (unit_price >= 0),
            discount_amount numeric(14, 2) NOT NULL CHECK (discount_amount >= 0),
            line_total numeric(14, 2) NOT NULL CHECK (
                line_total >= 0 AND line_total = quantity * unit_price - discount_amount)
        )
    """)
    op.execute("CREATE INDEX ae_lines_order ON ae_order_items (order_id)")
    op.execute("""
        CREATE TABLE ae_payments (
            payment_id text PRIMARY KEY, order_id text NOT NULL REFERENCES ae_orders,
            paid_at timestamptz NOT NULL, payment_method text NOT NULL,
            payment_status text NOT NULL CHECK (payment_status IN ('succeeded', 'failed')),
            amount numeric(14, 2) NOT NULL CHECK (amount >= 0), UNIQUE (payment_id, order_id)
        )
    """)
    op.execute("CREATE INDEX ae_payments_order ON ae_payments (order_id)")
    op.execute("""
        CREATE TABLE ae_refunds (
            refund_id text PRIMARY KEY, payment_id text NOT NULL, order_id text NOT NULL,
            refunded_at timestamptz NOT NULL, refund_reason text NOT NULL,
            amount numeric(14, 2) NOT NULL CHECK (amount > 0),
            FOREIGN KEY (payment_id, order_id) REFERENCES ae_payments (payment_id, order_id)
        )
    """)
    op.execute("CREATE INDEX ae_refunds_order ON ae_refunds (order_id)")


def downgrade():
    raise RuntimeError("Export imported global sources before removing their storage.")

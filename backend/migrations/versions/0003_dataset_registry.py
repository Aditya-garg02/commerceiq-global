"""Add a dataset catalog and optional commerce facts without rewriting Olist rows."""

from alembic import op
from sqlalchemy import text

revision = "0003_dataset_registry"
down_revision = "0002_customer_first_purchases"
branch_labels = None
depends_on = None


def upgrade():
    op.execute("""
        CREATE TABLE dataset_registry (
            dataset_id varchar(64) PRIMARY KEY CHECK (dataset_id <> 'olist'),
            schema_name name NOT NULL UNIQUE,
            name text NOT NULL,
            kind text NOT NULL CHECK (kind IN ('synthetic', 'custom')),
            provenance text NOT NULL CHECK (provenance IN ('real', 'synthetic', 'unverified')),
            currency char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
            source text NOT NULL,
            capabilities jsonb NOT NULL,
            metadata jsonb NOT NULL DEFAULT '{}'
        )
    """)
    op.execute("ALTER TABLE orders ADD COLUMN marketing_channel text")
    op.execute("""
        ALTER TABLE order_items
            ADD COLUMN quantity integer NOT NULL DEFAULT 1 CHECK (quantity BETWEEN 1 AND 10000),
            ADD COLUMN cost_value numeric(12, 2) CHECK (cost_value >= 0),
            ADD COLUMN discount_value numeric(12, 2) CHECK (discount_value >= 0)
    """)
    op.execute("""
        CREATE TABLE order_refunds (
            order_id varchar(32) NOT NULL,
            order_item_id integer NOT NULL,
            refunded_at timestamp,
            amount numeric(12, 2) NOT NULL CHECK (amount > 0),
            reason text,
            PRIMARY KEY (order_id, order_item_id),
            FOREIGN KEY (order_id, order_item_id) REFERENCES order_items
        )
    """)


def downgrade():
    if op.get_bind().execute(text("SELECT EXISTS (SELECT 1 FROM dataset_registry)")).scalar():
        raise RuntimeError("Downgrade requires migrating registered datasets first.")
    op.execute("DROP TABLE order_refunds")
    op.execute(
        "ALTER TABLE order_items DROP COLUMN discount_value, DROP COLUMN cost_value, DROP COLUMN quantity"
    )
    op.execute("ALTER TABLE orders DROP COLUMN marketing_channel")
    op.execute("DROP TABLE dataset_registry")

"""Index customers' first observed delivered purchases for executive analytics."""

from alembic import op

revision = "0002_customer_first_purchases"
down_revision = "0001_olist"
branch_labels = None
depends_on = None


def upgrade():
    # Share the import lock so an in-flight initial load cannot leave the view empty.
    op.execute("SELECT pg_advisory_xact_lock(140811035, 1)")
    op.execute("""
        CREATE MATERIALIZED VIEW customer_first_purchases AS
        SELECT c.customer_unique_id, min(o.order_purchase_timestamp) AS first_purchase
        FROM orders o JOIN customers c USING (customer_id)
        WHERE o.order_status = 'delivered'
        GROUP BY c.customer_unique_id
    """)
    op.execute(
        "CREATE UNIQUE INDEX ux_customer_first_purchases "
        "ON customer_first_purchases (customer_unique_id)"
    )
    op.execute("ANALYZE customer_first_purchases")


def downgrade():
    op.execute("DROP MATERIALIZED VIEW customer_first_purchases")

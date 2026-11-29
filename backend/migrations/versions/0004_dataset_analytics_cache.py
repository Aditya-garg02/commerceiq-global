"""Store precomputed analytics by snapshot and dataset schema."""

from alembic import op
from sqlalchemy import text

revision = "0004_dataset_analytics_cache"
down_revision = "0003_dataset_registry"
branch_labels = None
depends_on = None


def queries(action):
    connection = op.get_bind()
    if op.get_context().as_sql:
        op.execute(action.format(schema=""))
        return
    quote = connection.dialect.identifier_preparer.quote
    schemas = (
        connection.execute(
            text("SELECT current_schema() UNION SELECT schema_name FROM dataset_registry")
        )
        .scalars()
        .all()
    )
    for schema in schemas:
        op.execute(action.format(schema=quote(schema) + "."))


def upgrade():
    queries("""
        CREATE TABLE {schema}snapshot_analytics_cache (
            view text NOT NULL,
            revision integer NOT NULL,
            fingerprint varchar(64) NOT NULL,
            payload jsonb NOT NULL,
            PRIMARY KEY (view, revision, fingerprint)
        )
    """)


def downgrade():
    queries("DROP TABLE {schema}snapshot_analytics_cache")

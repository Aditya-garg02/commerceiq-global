"""Persist owner-scoped what-if scenarios and their reference snapshots."""

from alembic import op

revision = "0008_business_scenarios"
down_revision = "0007_assistant"
branch_labels = None
depends_on = None


def upgrade():
    op.execute("""
        CREATE TABLE business_scenarios (
            id uuid PRIMARY KEY,
            owner_id uuid NOT NULL REFERENCES workspace_users ON DELETE CASCADE,
            dataset_id varchar(64) NOT NULL,
            name varchar(100) NOT NULL,
            snapshot jsonb NOT NULL,
            created_at timestamptz NOT NULL DEFAULT now()
        )
    """)
    op.execute("CREATE INDEX ON business_scenarios (owner_id, dataset_id, created_at DESC)")


def downgrade():
    raise RuntimeError("Export saved scenarios before removing the simulator.")

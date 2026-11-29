"""Add an expiring public demo role to the existing workspace accounts."""

from alembic import op

revision = "0009_demo_guest"
down_revision = "0008_business_scenarios"
branch_labels = None
depends_on = None


def upgrade():
    op.execute("ALTER TABLE workspace_users DROP CONSTRAINT workspace_users_role_check")
    op.execute("""
        ALTER TABLE workspace_users ADD CONSTRAINT workspace_users_role_check
        CHECK (role IN ('admin', 'analyst', 'guest'))
    """)
    op.execute(
        "CREATE INDEX workspace_guests_created ON workspace_users (created_at) WHERE role = 'guest'"
    )


def downgrade():
    op.execute("""
        DO $$ BEGIN
            IF EXISTS (SELECT 1 FROM workspace_users WHERE role = 'guest') THEN
                RAISE EXCEPTION 'Expire demo guest accounts before downgrading';
            END IF;
        END $$
    """)
    op.execute("DROP INDEX workspace_guests_created")
    op.execute("ALTER TABLE workspace_users DROP CONSTRAINT workspace_users_role_check")
    op.execute("""
        ALTER TABLE workspace_users ADD CONSTRAINT workspace_users_role_check
        CHECK (role IN ('admin', 'analyst'))
    """)

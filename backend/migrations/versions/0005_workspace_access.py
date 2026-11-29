"""Add workspace users, private datasets, and report storage."""

from alembic import op

revision = "0005_workspace_access"
down_revision = "0004_dataset_analytics_cache"
branch_labels = None
depends_on = None


def upgrade():
    op.execute("""
        CREATE TABLE workspace_users (
            id uuid PRIMARY KEY, email varchar(254) NOT NULL UNIQUE,
            name varchar(80) NOT NULL, password_hash text NOT NULL,
            role text NOT NULL CHECK (role IN ('admin', 'analyst')),
            created_at timestamptz NOT NULL DEFAULT now()
        )
    """)
    op.execute("""
        CREATE TABLE workspace_sessions (
            token_hash char(64) PRIMARY KEY,
            user_id uuid NOT NULL REFERENCES workspace_users ON DELETE CASCADE,
            expires_at timestamptz NOT NULL
        )
    """)
    op.execute("CREATE INDEX ON workspace_sessions (user_id)")
    op.execute("CREATE INDEX ON workspace_sessions (expires_at)")
    op.execute("""
        CREATE TABLE workspace_login_limits (
            key char(64) PRIMARY KEY, started_at timestamptz NOT NULL,
            attempts integer NOT NULL CHECK (attempts > 0)
        )
    """)
    op.execute("ALTER TABLE dataset_registry ADD COLUMN owner_id uuid REFERENCES workspace_users")
    op.execute("CREATE INDEX ON dataset_registry (owner_id)")
    op.execute("""
        CREATE TABLE saved_reports (
            id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES workspace_users,
            dataset_id varchar(64) NOT NULL, title varchar(100) NOT NULL,
            configuration jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
        )
    """)
    op.execute("CREATE INDEX ON saved_reports (owner_id, created_at DESC)")
    op.execute("""
        CREATE TABLE report_runs (
            id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES workspace_users,
            dataset_id varchar(64) NOT NULL, title varchar(100) NOT NULL,
            format text NOT NULL CHECK (format IN ('pdf', 'xlsx', 'csv', 'png')),
            filename text NOT NULL, artifact bytea NOT NULL,
            created_at timestamptz NOT NULL DEFAULT now()
        )
    """)
    op.execute("CREATE INDEX ON report_runs (owner_id, created_at DESC)")


def downgrade():
    raise RuntimeError(
        "Export workspace reports and migrate accounts before removing workspace access."
    )

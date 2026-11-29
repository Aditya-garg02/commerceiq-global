"""Add assistant history, saved questions, and restricted analytical reads."""

from alembic import op

from app.assistant.permissions import provision_reader

revision = "0007_assistant"
down_revision = "0006_global_sources"
branch_labels = None
depends_on = None


def upgrade():
    provision_reader(op.get_bind())
    op.execute("""
        CREATE TABLE assistant_turns (
            id uuid PRIMARY KEY,
            owner_id uuid NOT NULL REFERENCES workspace_users ON DELETE CASCADE,
            dataset_id varchar(64) NOT NULL,
            question varchar(500) NOT NULL,
            result jsonb NOT NULL,
            created_at timestamptz NOT NULL DEFAULT now()
        )
    """)
    op.execute("CREATE INDEX ON assistant_turns (owner_id, dataset_id, created_at DESC)")
    op.execute("""
        CREATE TABLE assistant_saved_questions (
            id uuid PRIMARY KEY,
            owner_id uuid NOT NULL REFERENCES workspace_users ON DELETE CASCADE,
            dataset_id varchar(64) NOT NULL,
            question varchar(500) NOT NULL,
            created_at timestamptz NOT NULL DEFAULT now(),
            UNIQUE (owner_id, dataset_id, question)
        )
    """)
    op.execute("CREATE INDEX ON assistant_saved_questions (owner_id, dataset_id, created_at DESC)")


def downgrade():
    raise RuntimeError("Export saved assistant questions before removing the assistant workspace.")

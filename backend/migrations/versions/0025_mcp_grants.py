"""Store the revocable, read-only OAuth authorization for ChatGPT."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0025_mcp_grants"
down_revision = "0024_comment_media"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "mcp_grants",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "membership_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("app.memberships.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("resource", sa.Text(), nullable=False),
        sa.Column("scope", sa.String(80), nullable=False),
        sa.Column("code_hash", sa.String(64), unique=True),
        sa.Column("challenge", sa.String(43)),
        sa.Column("access_hash", sa.String(64), unique=True),
        sa.Column("refresh_hash", sa.String(64), unique=True),
        sa.Column("access_expires_at", sa.DateTime(timezone=True)),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        schema="app",
    )
    op.create_index(
        "ix_app_mcp_grants_membership_id", "mcp_grants", ["membership_id"], schema="app"
    )


def downgrade() -> None:
    op.drop_table("mcp_grants", schema="app")

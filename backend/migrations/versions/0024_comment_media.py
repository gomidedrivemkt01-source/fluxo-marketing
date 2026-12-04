"""Link a card attachment to the comment that published it."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0024_comment_media"
down_revision = "0023_analytics_alerts"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.alter_column("comments", "content", schema="app", existing_type=sa.Text(), nullable=True)
    op.add_column(
        "demand_files", sa.Column("comment_id", postgresql.UUID(as_uuid=True)), schema="app"
    )
    op.create_foreign_key(
        "fk_demand_files_comment",
        "demand_files",
        "comments",
        ["comment_id"],
        ["id"],
        source_schema="app",
        referent_schema="app",
        ondelete="SET NULL",
    )
    op.create_index(
        "ix_demand_files_comment",
        "demand_files",
        ["comment_id"],
        schema="app",
        postgresql_where=sa.text("comment_id IS NOT NULL"),
    )


def downgrade() -> None:
    # The previous schema requires text, including for an image-only comment.
    op.execute("UPDATE app.comments SET content = 'Imagem anexada.' WHERE content IS NULL")
    op.alter_column("comments", "content", schema="app", existing_type=sa.Text(), nullable=False)
    op.drop_index("ix_demand_files_comment", table_name="demand_files", schema="app")
    op.drop_constraint("fk_demand_files_comment", "demand_files", schema="app", type_="foreignkey")
    op.drop_column("demand_files", "comment_id", schema="app")

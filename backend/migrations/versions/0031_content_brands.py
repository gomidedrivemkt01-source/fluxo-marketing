"""Add the publishing defaults of each brand and open the tab in Marketing."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0031_content_brands"
down_revision = "0030_departments"
branch_labels = None
depends_on = None

UUID = postgresql.UUID(as_uuid=True)
JSONB = postgresql.JSONB()


def upgrade() -> None:
    op.create_table(
        "content_brands",
        sa.Column(
            "department_id",
            UUID,
            sa.ForeignKey("app.departments.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column(
            "company_id",
            UUID,
            sa.ForeignKey("app.companies.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("channels", JSONB, nullable=False),
        sa.Column("signature", sa.Text(), nullable=False),
        sa.Column("labels", JSONB, nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        schema="app",
    )
    op.execute(
        "UPDATE app.departments SET tabs = tabs || '[\"brands\"]'::jsonb "
        "WHERE slug = 'marketing' AND NOT tabs ? 'brands'"
    )


def downgrade() -> None:
    op.drop_table("content_brands", schema="app")
    op.execute("UPDATE app.departments SET tabs = tabs - 'brands'")

"""Add departments, their members and the content publications of Marketing."""

import json
import uuid

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0030_departments"
down_revision = "0029_planning_email"
branch_labels = None
depends_on = None

UUID = postgresql.UUID(as_uuid=True)


def reference(name: str, target: str, ondelete: str, **kwargs: object) -> sa.Column:
    return sa.Column(name, UUID, sa.ForeignKey(target, ondelete=ondelete), **kwargs)


def upgrade() -> None:
    op.create_table(
        "departments",
        sa.Column("id", UUID, primary_key=True),
        reference("organization_id", "app.organizations.id", "CASCADE", nullable=False),
        sa.Column("slug", sa.String(60), nullable=False),
        sa.Column("name", sa.String(80), nullable=False),
        sa.Column("description", sa.String(300)),
        sa.Column("active", sa.Boolean(), nullable=False),
        sa.Column("tabs", postgresql.JSONB(), nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("organization_id", "slug", name="uq_department_org_slug"),
        schema="app",
    )
    op.create_table(
        "department_members",
        reference("department_id", "app.departments.id", "CASCADE", primary_key=True),
        reference("membership_id", "app.memberships.id", "CASCADE", primary_key=True),
        sa.Column("role", sa.String(10), nullable=False),
        schema="app",
    )
    op.create_table(
        "content_posts",
        sa.Column("id", UUID, primary_key=True),
        reference("organization_id", "app.organizations.id", "CASCADE", nullable=False),
        reference("department_id", "app.departments.id", "CASCADE", nullable=False),
        reference("company_id", "app.companies.id", "SET NULL"),
        reference("demand_id", "app.demands.id", "SET NULL"),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("channels", postgresql.JSONB(), nullable=False),
        sa.Column("format", sa.String(20), nullable=False),
        sa.Column("caption", sa.Text(), nullable=False),
        sa.Column("channel_captions", postgresql.JSONB(), nullable=False),
        sa.Column("first_comment", sa.Text(), nullable=False),
        sa.Column("labels", postgresql.JSONB(), nullable=False),
        sa.Column("media_file_ids", postgresql.JSONB(), nullable=False),
        sa.Column("scheduled_at", sa.DateTime(timezone=True)),
        sa.Column("status", sa.String(20), nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False),
        reference("created_by", "app.user_profiles.id", "SET NULL"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True)),
        schema="app",
    )
    op.create_index(
        "ix_content_posts_schedule",
        "content_posts",
        ["department_id", "scheduled_at"],
        schema="app",
    )
    op.create_table(
        "content_post_events",
        sa.Column("id", UUID, primary_key=True),
        reference("post_id", "app.content_posts.id", "CASCADE", nullable=False, index=True),
        reference("actor_id", "app.user_profiles.id", "SET NULL"),
        sa.Column("action", sa.String(20), nullable=False),
        sa.Column("note", sa.Text()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        schema="app",
    )

    # Every existing organization starts with Marketing; the administrator picks its people.
    connection = op.get_bind()
    for (organization_id,) in connection.execute(sa.text("SELECT id FROM app.organizations")):
        connection.execute(
            sa.text(
                "INSERT INTO app.departments (id, organization_id, slug, name, description, "
                "active, tabs, revision, created_at) VALUES (:id, :organization_id, "
                "'marketing', 'Marketing', 'Conteúdo, aprovações e publicações', true, "
                "CAST(:tabs AS jsonb), 1, now())"
            ),
            {
                "id": uuid.uuid4(),
                "organization_id": organization_id,
                "tabs": json.dumps(["calendar", "posts", "approvals"]),
            },
        )


def downgrade() -> None:
    op.drop_table("content_post_events", schema="app")
    op.drop_table("content_posts", schema="app")
    op.drop_table("department_members", schema="app")
    op.drop_table("departments", schema="app")

"""Make concurrent timers configurable per organization."""

import sqlalchemy as sa
from alembic import op

revision = "0026_timer_policy"
down_revision = "0025_mcp_grants"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("organizations", sa.Column("timer_limit", sa.Integer()), schema="app")
    op.add_column(
        "organizations",
        sa.Column("timer_policy_revision", sa.Integer(), nullable=False, server_default="0"),
        schema="app",
    )
    op.create_check_constraint(
        "ck_organization_timer_limit", "organizations", "timer_limit >= 1", schema="app"
    )
    op.drop_constraint("ck_timer_slot", "time_entries", schema="app", type_="check")
    op.create_check_constraint(
        "ck_timer_slot", "time_entries", "timer_slot >= 1", schema="app"
    )


def downgrade() -> None:
    # A downgrade must preserve timers that were opened in unlimited mode.
    op.execute("""
        DO $$ BEGIN
            IF EXISTS (SELECT 1 FROM app.time_entries WHERE timer_slot > 2) THEN
                RAISE EXCEPTION 'Existem apontamentos com vagas acima de 2. Preserve os dados e mantenha a migration 0026_timer_policy.';
            END IF;
        END $$;
    """)
    op.drop_constraint("ck_timer_slot", "time_entries", schema="app", type_="check")
    op.create_check_constraint(
        "ck_timer_slot", "time_entries", "timer_slot IN (1, 2)", schema="app"
    )
    op.drop_constraint(
        "ck_organization_timer_limit", "organizations", schema="app", type_="check"
    )
    op.drop_column("organizations", "timer_policy_revision", schema="app")
    op.drop_column("organizations", "timer_limit", schema="app")

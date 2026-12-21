"""Volta para aguardando os cards em andamento que nunca tiveram timer iniciado.

A partir da 6.4.6 uma demanda só fica em andamento depois de um timer iniciado.
Cada card ajustado ganha um registro no histórico (e o trigger de revisões guarda
o estado anterior), e o downgrade devolve exatamente esses cards ao estado anterior.
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0027_timer_start_rule"
down_revision: str | None = "0026_timer_policy"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

MARKER = "0027_timer_start_rule"


def upgrade() -> None:
    op.execute(
        f"""
        WITH affected AS (
            UPDATE app.demands AS demand
            SET status = 'WAITING_EXECUTION',
                revision = demand.revision + 1,
                updated_at = now()
            WHERE demand.status = 'IN_PROGRESS'
              AND demand.deleted_at IS NULL
              AND NOT EXISTS (
                  SELECT 1 FROM app.time_entries AS entry
                  WHERE entry.demand_id = demand.id
                    AND entry.organization_id = demand.organization_id
                    AND entry.source = 'TIMER'
                    AND entry.deleted_at IS NULL
              )
            RETURNING demand.id, demand.created_by
        )
        INSERT INTO app.demand_updates (id, demand_id, created_by, kind, summary, payload, created_at)
        SELECT gen_random_uuid(), affected.id, affected.created_by, 'DEMAND_UPDATED',
               'Status voltou para Aguardando execução: a demanda ainda não teve timer iniciado.',
               jsonb_build_object(
                   'before', jsonb_build_object('status', 'IN_PROGRESS'),
                   'after', jsonb_build_object('status', 'WAITING_EXECUTION'),
                   'automatic', true,
                   'migration', '{MARKER}'
               ),
               now()
        FROM affected
        """
    )


def downgrade() -> None:
    # Only cards still waiting return; a card someone already moved keeps its new status.
    op.execute(
        f"""
        WITH marked AS (
            DELETE FROM app.demand_updates
            WHERE payload->>'migration' = '{MARKER}'
            RETURNING demand_id
        )
        UPDATE app.demands AS demand
        SET status = 'IN_PROGRESS',
            revision = demand.revision + 1,
            updated_at = now()
        FROM marked
        WHERE demand.id = marked.demand_id
          AND demand.status = 'WAITING_EXECUTION'
        """
    )

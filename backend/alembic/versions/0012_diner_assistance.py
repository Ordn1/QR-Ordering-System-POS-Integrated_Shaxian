"""Persist phone drafts and preferences. Keep previous rule rows as archived history."""
from alembic import op

revision = "0012_diner_assistance"
down_revision = "0011_wallet_reference_suffix"
branch_labels = depends_on = None


def upgrade():
    op.execute("""ALTER TABLE session_devices
        ADD COLUMN language_used language_enum,
        ADD COLUMN easier boolean NOT NULL DEFAULT false,
        ADD COLUMN draft jsonb NOT NULL DEFAULT '[]',
        ADD COLUMN draft_version bigint NOT NULL DEFAULT 0,
        ADD COLUMN active_recipient bigint REFERENCES session_devices(device_id) ON DELETE SET NULL,
        ADD COLUMN food_hidden boolean NOT NULL DEFAULT false""")
    op.execute("""UPDATE session_devices d SET language_used = s.language_used
        FROM sessions s WHERE d.session_id = s.session_id""")
    op.execute("""ALTER TABLE session_devices ALTER COLUMN language_used SET DEFAULT 'en',
        ALTER COLUMN language_used SET NOT NULL""")
    op.execute("ALTER TABLE sessions ADD COLUMN is_test boolean NOT NULL DEFAULT false")
    # The legacy seed created closed sessions without an end reason and prefilled queue times.
    op.execute("""UPDATE sessions s SET is_test = true WHERE ended_at IS NOT NULL
        AND end_reason IS NULL AND EXISTS (
          SELECT 1 FROM transactions t JOIN kitchen_queue k USING (txn_id)
          WHERE t.session_id = s.session_id AND k.entered_queue_at = t.placed_at
          AND k.prep_started_at = t.placed_at + interval '1 minute'
          AND k.completed_at IS NOT NULL)""")
    op.execute("""ALTER TABLE apriori_rules ALTER COLUMN session_type DROP NOT NULL,
        ADD COLUMN basket_count bigint, ADD COLUMN is_test boolean NOT NULL DEFAULT false""")
    op.execute("CREATE INDEX idx_current_rules ON apriori_rules(is_test, lift DESC) WHERE basket_count IS NOT NULL")
    op.execute("""ALTER TABLE assistance_requests ADD COLUMN resolved_at timestamptz,
        ADD COLUMN cancelled_at timestamptz, ADD COLUMN txn_id bigint REFERENCES transactions(txn_id)""")
    op.execute("""UPDATE assistance_requests SET resolved_at = acknowledged_at
        WHERE acknowledged_at IS NOT NULL""")
    op.drop_index("idx_assistance_requests_open", table_name="assistance_requests")
    op.execute("""CREATE UNIQUE INDEX idx_assistance_requests_open ON assistance_requests(device_id)
        WHERE resolved_at IS NULL AND cancelled_at IS NULL""")
    op.execute("ALTER TABLE payments ADD COLUMN counter_choice varchar(4)")
    for event in ['recommendation_opened', 'assist_undone', 'nav_triggered', 'nav_shown', 'nav_dismissed', 'help_requested']:
        op.execute(f"ALTER TYPE event_type_enum ADD VALUE IF NOT EXISTS '{event}'")


def downgrade():
    raise RuntimeError("This migration preserves drafts and assistance history. Use a forward migration.")

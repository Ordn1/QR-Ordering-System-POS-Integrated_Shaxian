"""Release tickets on verified settlement."""
from alembic import op
import sqlalchemy as sa

revision = "0009_counter_verification"
down_revision = "0008_archive_menu_categories"
branch_labels = None
depends_on = None


def upgrade():
    op.execute("ALTER TYPE payment_method_enum ADD VALUE IF NOT EXISTS 'merchant_qr'")
    op.execute("ALTER TYPE payment_status_enum ADD VALUE IF NOT EXISTS 'pending_verification'")
    op.add_column("payments", sa.Column("merchant_reference", sa.String(64)))
    op.add_column("payments", sa.Column("confirmed_by", sa.String(8),
                                       sa.ForeignKey("staff_accounts.staff_id")))
    op.create_index("uq_payments_settled_reference", "payments", ["merchant_reference"],
                    unique=True, postgresql_where=sa.text(
                        "status = 'paid' AND merchant_reference IS NOT NULL"))
    # Withdraw only unstarted, unpaid slots. Keep orders, payments and preparation history.
    op.execute("""
        DELETE FROM kitchen_queue q USING transactions t
        WHERE q.txn_id = t.txn_id AND t.status = 'pending' AND q.prep_started_at IS NULL
          AND q.completed_at IS NULL AND (
            NOT EXISTS (SELECT FROM payments p WHERE p.txn_id = t.txn_id)
            OR EXISTS (SELECT FROM payments p WHERE p.txn_id = t.txn_id AND p.status <> 'paid'))
    """)
    # Legacy ID columns are intentionally unmapped by the app. Keep their
    # existing values during this upgrade so it does not erase historical data.


def downgrade():
    op.drop_index("uq_payments_settled_reference", table_name="payments")
    op.drop_column("payments", "confirmed_by")
    op.drop_column("payments", "merchant_reference")

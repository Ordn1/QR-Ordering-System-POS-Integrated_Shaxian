"""Distinguish submitted reference suffixes from full merchant references."""
import sqlalchemy as sa
from alembic import op

revision = "0011_wallet_reference_suffix"
down_revision = "0010_recommendation_trigger"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "payments",
        sa.Column("merchant_reference_is_suffix", sa.Boolean(), nullable=False,
                  server_default=sa.false()),
    )


def downgrade():
    op.drop_column("payments", "merchant_reference_is_suffix")

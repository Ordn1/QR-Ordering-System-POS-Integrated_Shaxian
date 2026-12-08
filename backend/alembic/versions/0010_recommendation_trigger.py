"""Persist the cooldown for both suggestions and follow-up assistance offers."""
from alembic import op

revision = "0010_recommendation_trigger"
down_revision = "0009_counter_verification"
branch_labels = None
depends_on = None


def upgrade():
    op.execute("ALTER TYPE event_type_enum ADD VALUE IF NOT EXISTS 'recommendation_trigger'")


def downgrade():
    # PostgreSQL enum values remain readable by historical analytics queries.
    pass

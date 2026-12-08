import sqlalchemy as sa

from alembic import op

revision = "0008_archive_menu_categories"
down_revision = "0007_ramyeonbar_rebrand"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "categories",
        sa.Column("is_archived", sa.Boolean(), nullable=False, server_default=sa.false()),
    )


def downgrade() -> None:
    op.drop_column("categories", "is_archived")

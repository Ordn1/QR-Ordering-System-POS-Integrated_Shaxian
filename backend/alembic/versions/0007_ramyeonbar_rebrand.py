import sqlalchemy as sa

from alembic import op

revision = "0007_ramyeonbar_rebrand"
down_revision = "0006_parallel_pos_lifecycle"
branch_labels = None
depends_on = None

EVENTS = (
    "dwell_timeout",
    "back_navigation",
    "cart_abandon",
    "category_revisit",
    "recommendation_shown",
    "recommendation_accepted",
    "recommendation_dismissed",
    "zoom_detected",
    "missed_tap",
    "assist_offered",
    "assist_accepted",
    "assist_declined",
    "display_changed",
    "crew_called",
)


def upgrade() -> None:
    op.drop_constraint("chk_menu_items_menu_code_format", "menu_items", type_="check")
    op.drop_constraint("uq_menu_items_menu_code", "menu_items", type_="unique")
    op.drop_column("menu_items", "menu_code")
    op.drop_column("menu_items", "model_filename")
    op.alter_column("menu_items", "name_zh", new_column_name="name_ko")

    op.execute("DELETE FROM analytics_events WHERE event_type::text = 'code_entered'")
    op.execute("ALTER TYPE event_type_enum RENAME TO event_type_enum_old")
    values = ", ".join(f"'{value}'" for value in EVENTS)
    op.execute(f"CREATE TYPE event_type_enum AS ENUM ({values})")
    op.execute(
        "ALTER TABLE analytics_events ALTER COLUMN event_type "
        "TYPE event_type_enum USING event_type::text::event_type_enum"
    )
    op.execute("DROP TYPE event_type_enum_old")


def downgrade() -> None:
    op.execute("ALTER TYPE event_type_enum ADD VALUE IF NOT EXISTS 'code_entered'")

    op.alter_column("menu_items", "name_ko", new_column_name="name_zh")
    op.add_column("menu_items", sa.Column("model_filename", sa.String(80)))
    op.add_column("menu_items", sa.Column("menu_code", sa.String(4)))
    op.create_unique_constraint("uq_menu_items_menu_code", "menu_items", ["menu_code"])
    op.create_check_constraint(
        "chk_menu_items_menu_code_format",
        "menu_items",
        "menu_code ~ '^[A-Z][0-9]{1,2}[a-z+]?$'",
    )

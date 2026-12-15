from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import BusinessRuleError, ConflictError, NotFoundError
from app.models import AuditLog, Category, MenuItem, Session, Transaction, TransactionItem
from app.models.enums import TxnStatus
from app.schemas.menu import CategoryWrite, MenuItemWrite

_FRONTEND_MENU_DIR = (
    Path(__file__).resolve().parents[3] / "frontend" / "public" / "menu"
)

# Keep retired dishes available for receipt and order-history joins.
_CATALOG_CATEGORIES = select(Category).where(Category.is_archived.is_(False))
_CATALOG_ITEMS = select(MenuItem).join(Category).where(Category.is_archived.is_(False))

POPULAR_LIMIT = 6


def bestseller_of(sales: list[tuple[str, int]]) -> str | None:
    """Name a bestseller only when one dish strictly outsold every other dish on the menu."""
    if not sales or (len(sales) > 1 and sales[0][1] <= sales[1][1]):
        return None
    return sales[0][0]


async def best_sellers(db: AsyncSession, limit: int = POPULAR_LIMIT) -> tuple[list[str], str | None]:
    """Rank the current menu by servings sold in completed, non-test orders.

    Retired dishes and hidden categories are not on the menu and are left out. Sold-out
    dishes still count toward the bestseller check, so no dish is called the bestseller
    while a sold-out dish outsold it. Only orderable dishes are returned.
    """
    units = func.sum(TransactionItem.quantity)
    orders = func.count(func.distinct(Transaction.txn_id))
    rows = await db.execute(
        select(TransactionItem.item_id, units, MenuItem.is_available)
        .join(Transaction, Transaction.txn_id == TransactionItem.txn_id)
        .join(Session, Session.session_id == Transaction.session_id)
        .join(MenuItem, MenuItem.item_id == TransactionItem.item_id)
        .join(Category, Category.cat_id == MenuItem.cat_id)
        .where(Transaction.status == TxnStatus.COMPLETED, Session.is_test.is_(False),
               Category.is_archived.is_(False), Category.is_active.is_(True))
        .group_by(TransactionItem.item_id, MenuItem.is_available)
        .order_by(units.desc(), orders.desc(), TransactionItem.item_id)
    )
    sales = [(item_id, int(total), available) for item_id, total, available in rows]
    leader = bestseller_of([(item_id, total) for item_id, total, _ in sales])
    ranked = [item_id for item_id, _, available in sales if available][:limit]
    return ranked, leader if leader in ranked else None


async def list_categories(db: AsyncSession, *, active_only: bool = False) -> list[Category]:
    statement = _CATALOG_CATEGORIES.order_by(Category.display_order, Category.cat_id)
    if active_only:
        statement = statement.where(Category.is_active.is_(True))
    return list(await db.scalars(statement))


async def get_category(db: AsyncSession, cat_id: str) -> Category:
    category = await db.scalar(_CATALOG_CATEGORIES.where(Category.cat_id == cat_id))
    if category is None:
        raise NotFoundError("That category no longer exists. Refresh the list.")
    return category


async def create_category(db: AsyncSession, payload: CategoryWrite) -> Category:
    """Create a category, rejecting a duplicate English name."""
    await guard_category_name(db, payload.name_en)

    category = Category(**payload.model_dump())
    db.add(category)
    await db.commit()
    await db.refresh(category)
    return category


async def update_category(db: AsyncSession, cat_id: str, payload: CategoryWrite) -> Category:
    category = await get_category(db, cat_id)
    await guard_category_name(db, payload.name_en, exclude=cat_id)

    for field, value in payload.model_dump().items():
        setattr(category, field, value)

    await db.commit()
    await db.refresh(category)
    return category


async def delete_category(db: AsyncSession, cat_id: str) -> None:
    """Delete a category, refusing while it still holds menu items."""
    category = await get_category(db, cat_id)

    held = await db.scalar(
        select(func.count()).select_from(MenuItem).where(MenuItem.cat_id == cat_id)
    )
    if held:
        raise BusinessRuleError(
            f"{category.name_en} still holds {held} menu "
            f"{'item' if held == 1 else 'items'}. Move or delete them first."
        )

    await db.delete(category)
    await db.commit()


async def guard_category_name(
    db: AsyncSession, name_en: str, *, exclude: str | None = None
) -> None:
    statement = _CATALOG_CATEGORIES.where(func.lower(Category.name_en) == name_en.lower())
    if exclude:
        statement = statement.where(Category.cat_id != exclude)

    if await db.scalar(statement):
        raise ConflictError(f"A category named '{name_en}' already exists.")


async def list_items(db: AsyncSession, *, available_only: bool = False) -> list[MenuItem]:
    statement = _CATALOG_ITEMS.order_by(MenuItem.item_id)
    if available_only:
        statement = statement.where(MenuItem.is_available.is_(True))
    return list(await db.scalars(statement))


async def get_item(db: AsyncSession, item_id: str) -> MenuItem:
    item = await db.scalar(_CATALOG_ITEMS.where(MenuItem.item_id == item_id))
    if item is None:
        raise NotFoundError("That menu item no longer exists. Refresh the list.")
    return item


async def create_item(db: AsyncSession, payload: MenuItemWrite) -> MenuItem:
    """Create a menu item, rejecting a duplicate English name."""
    await get_category(db, payload.cat_id)
    await guard_item_name(db, payload.name_en)
    await guard_pos_code(db, payload.pos_code)

    item = MenuItem(**payload.model_dump())
    db.add(item)
    await db.commit()
    await db.refresh(item)
    return item


# Update
async def update_item(
    db: AsyncSession, item_id: str, payload: MenuItemWrite, staff_id: str | None = None
) -> MenuItem:
    item = await get_item(db, item_id)
    await get_category(db, payload.cat_id)
    await guard_item_name(db, payload.name_en, exclude=item_id)
    await guard_pos_code(db, payload.pos_code, exclude=item_id)

    old_price = item.price
    old_avail = item.is_available

    for field, value in payload.model_dump().items():
        setattr(item, field, value)

    if old_price != item.price:
        db.add(
            AuditLog(
                staff_id=staff_id,
                action="price_change",
                entity_type="menu_item",
                entity_id=item.item_id,
                before_state={"price": f"{old_price:.2f}"},
                after_state={"price": f"{item.price:.2f}"},
            )
        )
    elif old_avail != item.is_available:
        db.add(
            AuditLog(
                staff_id=staff_id,
                action="availability_change",
                entity_type="menu_item",
                entity_id=item.item_id,
                before_state={"is_available": old_avail},
                after_state={"is_available": item.is_available},
            )
        )

    await db.commit()
    await db.refresh(item)
    return item


# Update
async def toggle_availability(
    db: AsyncSession, item_id: str, is_available: bool, staff_id: str | None = None
) -> MenuItem:
    """Flip an item between available and sold out immediately."""
    item = await get_item(db, item_id)
    old_avail = item.is_available
    item.is_available = is_available

    if old_avail != is_available:
        db.add(
            AuditLog(
                staff_id=staff_id,
                action="availability_change",
                entity_type="menu_item",
                entity_id=item.item_id,
                before_state={"is_available": old_avail},
                after_state={"is_available": is_available},
            )
        )

    await db.commit()
    await db.refresh(item)
    return item


# Read
def list_available_images() -> list[str]:
    if not _FRONTEND_MENU_DIR.exists():
        return []
    return sorted(
        file.name
        for file in _FRONTEND_MENU_DIR.iterdir()
        if file.is_file() and file.suffix.lower() in {".png", ".jpg", ".jpeg", ".webp"}
    )


async def delete_item(db: AsyncSession, item_id: str) -> None:
    """Delete a menu item, refusing once it appears in order history."""
    item = await get_item(db, item_id)

    ordered = await db.scalar(
        select(func.count()).select_from(TransactionItem).where(TransactionItem.item_id == item_id)
    )
    if ordered:
        raise BusinessRuleError(
            f"{item.name_en} appears in past orders and cannot be deleted. "
            "Mark it sold out instead."
        )

    await db.delete(item)
    await db.commit()


async def guard_item_name(db: AsyncSession, name_en: str, *, exclude: str | None = None) -> None:
    statement = _CATALOG_ITEMS.where(func.lower(MenuItem.name_en) == name_en.lower())
    if exclude:
        statement = statement.where(MenuItem.item_id != exclude)

    if await db.scalar(statement):
        raise ConflictError(f"A menu item named '{name_en}' already exists.")


async def guard_pos_code(
    db: AsyncSession, pos_code: str | None, *, exclude: str | None = None
) -> None:
    """Refuse a register code another dish already uses, ignoring case as the cashier would."""
    if pos_code is None:
        return
    statement = select(MenuItem.name_en).where(func.lower(MenuItem.pos_code) == pos_code.lower())
    if exclude:
        statement = statement.where(MenuItem.item_id != exclude)

    holder = await db.scalar(statement)
    if holder:
        raise ConflictError(f"Register code {pos_code} is already used by {holder}.")

"""Switch an existing demo catalog to Ramyeonbar 99 while preserving receipts and table QRs."""

import asyncio
from hashlib import sha256

from sqlalchemy import select, text, update

from app.database import SessionFactory, engine
from app.models import Category, MenuItem
from app.services.apriori import generate
from seeds.menu import seed_menu

# Sorted English category and dish names of the 60-dish catalog shipped before revision 0007.
RETIRED_CATALOG_SHA256 = "b3f2a37cf968803051994a09afbf9d3b6f398a114f71378bfc7b271d9bce2645"


async def main() -> None:
    try:
        async with SessionFactory() as db:
            await db.execute(text("LOCK TABLE categories, menu_items IN SHARE ROW EXCLUSIVE MODE"))
            rows = (await db.execute(
                select(Category.cat_id, Category.name_en, MenuItem.name_en)
                .outerjoin(MenuItem, MenuItem.cat_id == Category.cat_id)
                .where(Category.is_archived.is_(False))
            )).all()
            names = sorted(f"{category}\t{dish or ''}" for _, category, dish in rows)
            signature = sha256("\n".join(names).encode()).hexdigest()
            if signature != RETIRED_CATALOG_SHA256:
                print("The active catalog differs from the retired demo menu. Keeping the current menu.")
                return

            category_ids = {cat_id for cat_id, _, _ in rows}
            await db.execute(
                update(MenuItem).where(MenuItem.cat_id.in_(category_ids)).values(is_available=False)
            )
            await db.execute(
                update(Category).where(Category.cat_id.in_(category_ids))
                .values(is_archived=True, is_active=False)
            )
            items = await seed_menu(db)
            # generate commits the new catalog and its recommendation rules together.
            await generate(db)
            print(f"Ramyeonbar 99 menu is active with {len(items)} dishes.")
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())

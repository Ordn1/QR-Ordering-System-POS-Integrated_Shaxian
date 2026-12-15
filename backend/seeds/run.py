import asyncio
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import SessionFactory, engine
from app.models import Table
from seeds.menu import seed_menu
from seeds.staff import DEV_ACCOUNTS, seed_staff
from seeds.tables import seed_tables


async def populate(session: AsyncSession, qr_tokens: dict[int, UUID] | None = None) -> None:
    tables = await seed_tables(session, qr_tokens)
    await seed_staff(session)
    items = await seed_menu(session)
    await session.commit()
    report(tables, items)


async def main() -> None:
    async with SessionFactory() as session:
        existing = await session.scalar(select(func.count()).select_from(Table))
        if existing:
            raise SystemExit(
                "Tables already exist. Existing installations only need migrations."
            )

        await populate(session)

    await engine.dispose()


def report(tables, items) -> None:
    print(f"tables            {len(tables)}")
    print(f"staff accounts    {len(DEV_ACCOUNTS)}")
    print(f"menu items        {len(items)}")
    print("No orders or recommendations seeded. Use jobs.apriori for demo rules.")

    print("\nDev credentials — never real, never deployed:")
    for username, password, _, role in DEV_ACCOUNTS:
        print(f"  {role.value:13} {username:7} {password}")

    print("\nTable URLs for the demo:")
    for table in tables:
        print(f"  Table {table.table_number:2}  /t/{table.qr_token}")


if __name__ == "__main__":
    asyncio.run(main())

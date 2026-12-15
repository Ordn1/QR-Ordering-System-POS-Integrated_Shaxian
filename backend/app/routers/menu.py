from fastapi import APIRouter

from app.config import settings
from app.websocket.manager import manager
from app.core.deps import AdminStaff, AnyStaff, DbSession
from app.schemas.menu import (
    CategoryRead,
    CategoryWrite,
    MenuItemAvailabilityWrite,
    MenuItemRead,
    MenuItemStaffRead,
    MenuItemWrite,
    PopularDishes,
)
from app.services import menu as menu_service
from app.services.recommendation import recommend

router = APIRouter(prefix="/api/v1/menu", tags=["menu"])


@router.get("/categories", response_model=list[CategoryRead])
async def list_categories(db: DbSession, active_only: bool = False) -> list[CategoryRead]:
    categories = await menu_service.list_categories(db, active_only=active_only)
    return [CategoryRead.model_validate(category) for category in categories]


@router.post("/categories", response_model=CategoryRead, status_code=201)
async def create_category(
    payload: CategoryWrite, db: DbSession, staff: AdminStaff
) -> CategoryRead:
    category = await menu_service.create_category(db, payload)
    await manager.menu_changed()
    return CategoryRead.model_validate(category)


@router.patch("/categories/{cat_id}", response_model=CategoryRead)
async def update_category(
    cat_id: str, payload: CategoryWrite, db: DbSession, staff: AdminStaff
) -> CategoryRead:
    category = await menu_service.update_category(db, cat_id, payload)
    await manager.menu_changed()
    return CategoryRead.model_validate(category)


@router.delete("/categories/{cat_id}", status_code=204)
async def delete_category(cat_id: str, db: DbSession, staff: AdminStaff) -> None:
    await menu_service.delete_category(db, cat_id)
    await manager.menu_changed()


@router.get("/staff/items", response_model=list[MenuItemStaffRead])
async def staff_items(db: DbSession, staff: AnyStaff):
    return await menu_service.list_items(db)


@router.get("/items", response_model=list[MenuItemRead])
async def list_items(db: DbSession, available_only: bool = False) -> list[MenuItemRead]:
    items = await menu_service.list_items(db, available_only=available_only)
    return [MenuItemRead.model_validate(item) for item in items]


@router.get("/popular", response_model=PopularDishes)
async def popular_dishes(db: DbSession) -> PopularDishes:
    """Popular Picks ranks completed sales by servings sold. Ordinary menu browsing never
    consumes a behavioral assistance lookup. A demonstration database serves the labelled
    simulated ranking instead and names no bestseller."""
    if settings.DEMO_RECOMMENDATIONS:
        return PopularDishes(item_ids=await recommend(db, set(), set()), is_test=True)
    item_ids, bestseller = await menu_service.best_sellers(db)
    return PopularDishes(item_ids=item_ids, is_test=False, bestseller=bestseller)


@router.get("/images", response_model=list[str])
async def list_images(staff: AnyStaff) -> list[str]:
    return menu_service.list_available_images()


@router.post("/items", response_model=MenuItemStaffRead, status_code=201)
async def create_item(
    payload: MenuItemWrite, db: DbSession, staff: AdminStaff
) -> MenuItemStaffRead:
    item = await menu_service.create_item(db, payload)
    await manager.menu_changed()
    return MenuItemStaffRead.model_validate(item)


@router.patch("/items/{item_id}", response_model=MenuItemStaffRead)
async def update_item(
    item_id: str, payload: MenuItemWrite, db: DbSession, staff: AdminStaff
) -> MenuItemStaffRead:
    item = await menu_service.update_item(db, item_id, payload, staff_id=staff.staff_id)
    await manager.menu_changed()
    return MenuItemStaffRead.model_validate(item)


@router.patch("/items/{item_id}/availability", response_model=MenuItemStaffRead)
async def toggle_item_availability(
    item_id: str, payload: MenuItemAvailabilityWrite, db: DbSession, staff: AnyStaff
) -> MenuItemStaffRead:
    item = await menu_service.toggle_availability(
        db, item_id, payload.is_available, staff_id=staff.staff_id
    )
    await manager.menu_changed()
    return MenuItemStaffRead.model_validate(item)


@router.delete("/items/{item_id}", status_code=204)
async def delete_item(item_id: str, db: DbSession, staff: AdminStaff) -> None:
    await menu_service.delete_item(db, item_id)
    await manager.menu_changed()

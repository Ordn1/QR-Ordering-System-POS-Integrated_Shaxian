"""Staff-entered counter orders."""
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import BusinessRuleError, NotFoundError
from app.models import MenuItem, Payment, PriorityVerificationLog, Session, SessionDevice, Table, Transaction, TransactionItem
from app.models.enums import OccupancyStatus, PaymentMethod, PaymentStatus, PriorityStatus, Tender
from app.schemas.pos import PosOrderCreate, PosQuote
from app.services import order, queue, session


async def quote(db: AsyncSession, payload: PosQuote) -> order.PricedOrder:
    items = {item.item_id: item for item in await db.scalars(
        select(MenuItem).where(MenuItem.item_id.in_({line.item_id for line in payload.items}))
    )}
    discounted = payload.declared_priority_status in session.DISCOUNTABLE
    lines = []
    for line in payload.items:
        item = items.get(line.item_id)
        if item is None or not item.is_available:
            raise BusinessRuleError("An item on the POS ticket is no longer available.")
        lines.append(order.CartLine(item.item_id, line.quantity, item.price, discounted))
    return order.price_order(lines)


async def create_counter_order(db: AsyncSession, payload: PosOrderCreate, staff_id: str):
    table = await db.get(Table, payload.table_id, with_for_update=True)
    if table is None or not table.is_active:
        raise NotFoundError("Selected table was not found.")
    declared = payload.declared_priority_status
    discounted = declared in session.DISCOUNTABLE
    if discounted and not payload.id_confirmed:
        raise BusinessRuleError("Check the physical Senior/PWD ID before recording this sale.")

    priced = await quote(db, payload)
    if payload.expected_total != priced.net_amount:
        raise BusinessRuleError("The order total changed. Review the updated amount before charging.")
    tendered = priced.net_amount
    if payload.tender is Tender.CASH:
        if payload.cash_tendered is None or payload.cash_tendered < priced.net_amount:
            raise BusinessRuleError("Enter the full cash amount received.")
        tendered = payload.cash_tendered

    now = datetime.now(UTC)
    # Attribute this order to its table without adding an artificial phone to the diners' group.
    register_session = Session(
        table_id=table.table_id, started_at=now, ended_at=now,
        declared_priority_status=declared,
        session_type=session.resolve_session_type(declared, False),
    )
    db.add(register_session)
    await db.flush()
    device = SessionDevice(session_id=register_session.session_id, is_host=True, display_name="Counter POS")
    db.add(device)
    table.occupancy_status = OccupancyStatus.OCCUPIED
    await db.flush()

    if declared is not PriorityStatus.STANDARD:
        db.add(PriorityVerificationLog(
            session_id=register_session.session_id, device_id=device.device_id, declared_status=declared,
            id_presented=discounted, discount_eligible=discounted,
            verified_by=staff_id if discounted else None, verified_at=now if discounted else None,
        ))

    ticket = Transaction(
        session_id=register_session.session_id, queue_number=await order.next_queue_number(db),
        gross_amount=priced.gross_amount, vatable_sales=priced.vatable_sales,
        vat_exempt_sales=priced.vat_exempt_sales, vat_amount=priced.vat_amount,
        discount_amount=priced.discount_amount, net_amount=priced.net_amount,
        item_count=priced.item_count, is_priority=declared is not PriorityStatus.STANDARD,
    )
    db.add(ticket)
    await db.flush()
    db.add_all(TransactionItem(
        txn_id=ticket.txn_id, device_id=device.device_id, item_id=line.item_id, quantity=line.quantity,
        unit_price=line.unit_price, subtotal=line.subtotal, is_discounted=line.is_discounted,
        discount_amount=line.discount_amount,
    ) for line in priced.lines)
    db.add(Payment(
        txn_id=ticket.txn_id, device_id=device.device_id, method=PaymentMethod.CASHIER,
        tender=payload.tender, amount=priced.net_amount, discount_applied=priced.discount_amount,
        status=PaymentStatus.PAID, paid_at=now, confirmed_by=staff_id,
    ))
    await db.flush()
    await queue.place_in_queue(db, ticket)
    await db.commit()
    return ticket, table, tendered - priced.net_amount

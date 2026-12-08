from fastapi import APIRouter

from app.core.deps import AnyStaff, DbSession
from app.schemas.pos import PosOrderCreate, PosOrderRead, PosQuote, PosTotals
from app.services import pos
from app.websocket import events

router = APIRouter(prefix="/api/v1/pos", tags=["pos"])


@router.post("/quote", response_model=PosTotals)
async def quote(payload: PosQuote, db: DbSession, staff: AnyStaff):
    return await pos.quote(db, payload)


@router.post("/orders", response_model=PosOrderRead, status_code=201)
async def create_order(payload: PosOrderCreate, db: DbSession, staff: AnyStaff):
    ticket, table, change = await pos.create_counter_order(db, payload, staff.staff_id)
    await events.publish_kitchen_changed()
    await events.publish_table_changed(table.table_id)
    return PosOrderRead(txn_id=ticket.txn_id, queue_number=ticket.queue_number,
                        table_number=table.table_number, net_amount=ticket.net_amount, change_due=change)

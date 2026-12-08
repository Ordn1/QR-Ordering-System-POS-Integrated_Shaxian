from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.core.exceptions import BusinessRuleError, NotFoundError
from app.models import (
    KitchenQueue,
    Payment,
    Session,
    Transaction,
)
from app.models.enums import PaymentStatus, TxnStatus

QUEUE_LOCK_SQL = text("SELECT pg_advisory_xact_lock(hashtext('kitchen_queue'))")


NEXT_STATUS = {
    TxnStatus.PENDING: TxnStatus.PREPARING,
    TxnStatus.PREPARING: TxnStatus.READY,
    TxnStatus.READY: TxnStatus.COMPLETED,
}


@dataclass
class QueueEntry:
    slot: KitchenQueue
    transaction: Transaction

    @property
    def is_priority(self) -> bool:
        return self.transaction.is_priority

    @property
    def started(self) -> bool:
        return self.slot.prep_started_at is not None

    @property
    def protected(self) -> bool:
        return self.slot.priority_skips_used >= settings.MAX_PRIORITY_SKIPS


async def lock_queue(db: AsyncSession) -> None:
    """Serialise queue mutation for the whole transaction."""
    await db.execute(QUEUE_LOCK_SQL)


def fully_paid():
    has_share = select(Payment.payment_id).where(Payment.txn_id == Transaction.txn_id)
    return has_share.exists() & ~has_share.where(Payment.status != PaymentStatus.PAID).exists()


async def pending_entries(db: AsyncSession) -> list[QueueEntry]:
    rows = await db.execute(
        select(KitchenQueue, Transaction)
        .join(Transaction, Transaction.txn_id == KitchenQueue.txn_id)
        .where(KitchenQueue.completed_at.is_(None), fully_paid())
        .order_by(KitchenQueue.queue_position)
    )
    return [QueueEntry(slot=slot, transaction=txn) for slot, txn in rows]


async def place_in_queue(db: AsyncSession, transaction: Transaction) -> KitchenQueue:
    """Insert an order per Algorithms.md §2.3, with the three invariants held."""
    await lock_queue(db)
    queue = await pending_entries(db)

    slot = KitchenQueue(txn_id=transaction.txn_id, queue_position=max((entry.slot.queue_position for entry in queue), default=0) + 1)

    if not transaction.is_priority:
        db.add(slot)
        return slot

    # Insert after the last protected, started or earlier priority ticket.
    index = max((i + 1 for i, entry in enumerate(queue)
                 if entry.started or entry.is_priority or entry.protected), default=0)

    for entry in queue[index:]:
        if not entry.is_priority and not entry.started:
            entry.slot.priority_skips_used += 1

    db.add(slot)
    await db.flush()

    reordered = [*queue[:index], QueueEntry(slot=slot, transaction=transaction), *queue[index:]]
    for position, entry in enumerate(reordered, start=1):
        entry.slot.queue_position = position

    return slot


async def list_queue(db: AsyncSession) -> list[tuple[KitchenQueue, Transaction, Session]]:
    rows = await db.execute(
        select(KitchenQueue, Transaction, Session)
        .join(Transaction, Transaction.txn_id == KitchenQueue.txn_id)
        .join(Session, Session.session_id == Transaction.session_id)
        .where(KitchenQueue.completed_at.is_(None), fully_paid())
        .order_by(KitchenQueue.queue_position)
    )
    return [(slot, txn, session) for slot, txn, session in rows]


async def advance_status(
    db: AsyncSession, txn_id: int, target: TxnStatus, staff_id: str
) -> Transaction:
    """Move an order one step along pending -> preparing -> ready -> completed."""
    transaction = await db.get(Transaction, txn_id, with_for_update=True)
    if transaction is None:
        raise NotFoundError("That order no longer exists. Refresh the queue.")

    expected = NEXT_STATUS.get(transaction.status)
    if expected is None:
        raise BusinessRuleError(
            f"Order Q-{transaction.queue_number:03d} is already {transaction.status.value}."
        )
    if target is not expected:
        raise BusinessRuleError(
            f"Order Q-{transaction.queue_number:03d} moves to {expected.value} next, "
            f"not {target.value}."
        )

    await lock_queue(db)
    slot = await db.scalar(select(KitchenQueue).join(Transaction).where(
        KitchenQueue.txn_id == txn_id, KitchenQueue.completed_at.is_(None), fully_paid()
    ))
    if slot is None:
        raise BusinessRuleError("Every share must be settled before kitchen service.")

    now = datetime.now(UTC)

    transaction.status = target
    if slot is not None:
        slot.updated_by = staff_id
        if target is TxnStatus.PREPARING:
            slot.prep_started_at = now
        elif target is TxnStatus.COMPLETED:
            slot.completed_at = now

    if target is TxnStatus.COMPLETED:
        await db.flush()
        for position, entry in enumerate(await pending_entries(db), start=1):
            entry.slot.queue_position = position
    await db.commit()
    await db.refresh(transaction)
    return transaction

from app.models import Session, Transaction
from app.websocket.manager import manager


def order_status_event(transaction: Transaction) -> dict:
    return {
        "type": "order_status",
        "txn_id": transaction.txn_id,
        "queue_number": transaction.queue_number,
        "status": transaction.status.value,
    }


def queue_changed_event() -> dict:
    return {"type": "queue_changed"}


def session_changed_event(session_id: int) -> dict:
    return {
        "type": "session_changed",
        "session_id": session_id,
    }


def assistance_changed_event(session_id: int) -> dict:
    return {
        "type": "assistance_changed",
        "session_id": session_id,
    }


def cart_changed_event(session_id: int) -> dict:
    return {
        "type": "cart_changed",
        "session_id": session_id,
    }


def session_ended_event(session: Session) -> dict:
    return {
        "type": "session_ended",
        "session_id": session.session_id,
        "reason": session.end_reason.value if session.end_reason else None,
    }


def table_changed_event(table_id: str) -> dict:
    return {
        "type": "table_changed",
        "table_id": table_id,
    }


async def publish_status(transaction: Transaction) -> None:
    await manager.to_table(transaction.session_id, order_status_event(transaction))
    await manager.to_kitchen(queue_changed_event())


async def publish_submitted(transaction: Transaction, devices: set) -> None:
    await manager.to_table(transaction.session_id, {"type": "order_submitted",
                           "txn_id": transaction.txn_id, "device_ids": list(devices)})


async def publish_payment(transaction: Transaction) -> None:
    await manager.to_cashiers({"type": "payment_changed"})
    await manager.to_table(transaction.session_id, order_status_event(transaction))


async def publish_kitchen_changed() -> None:
    await manager.to_kitchen(queue_changed_event())


async def publish_session_changed(session_id: int) -> None:
    await manager.to_table(session_id, session_changed_event(session_id))


async def publish_cart_changed(session_id: int) -> None:
    await manager.to_table(session_id, cart_changed_event(session_id))


async def publish_session_ended(session: Session) -> None:
    await manager.to_table(session.session_id, session_ended_event(session))
    await manager.to_kitchen(table_changed_event(session.table_id))


async def publish_table_changed(table_id: str) -> None:
    await manager.to_kitchen(table_changed_event(table_id))

async def publish_assistance_changed(session_id: int) -> None:
    await manager.to_kitchen(assistance_changed_event(session_id))
    await manager.to_table(session_id, assistance_changed_event(session_id))

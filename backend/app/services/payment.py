"""Diner references and cashier verification, serialized per table session."""
from datetime import UTC, datetime

from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import BusinessRuleError, NotFoundError, PermissionError
from app.models import AuditLog, KitchenQueue, Payment, Transaction
from app.models.enums import PaymentMethod, PaymentStatus, Tender, TxnStatus
from app.services import queue, session, verification


def normalize_reference(value: str | None) -> str:
    ref = (value or "").strip().upper()
    if not ref or len(ref) > 64 or not all(c.isascii() and (c.isalnum() or c == "-") for c in ref):
        raise BusinessRuleError("Enter the wallet transaction reference using letters, digits or hyphens.")
    return ref


async def locked_share(db, txn_id, payment_id, session_id=None):
    ticket = await db.get(Transaction, txn_id)
    if ticket is None:
        raise NotFoundError("Ticket not found.")
    if session_id is not None and ticket.session_id != session_id:
        raise PermissionError("This ticket belongs to another table session.")
    await session.lock_session(db, ticket.session_id)
    await db.refresh(ticket, with_for_update=True)
    if ticket.status in (TxnStatus.VOIDED, TxnStatus.ABANDONED):
        raise BusinessRuleError("This ticket is closed.")
    shares = list(await db.scalars(select(Payment).where(Payment.txn_id == txn_id)
                                   .order_by(Payment.payment_id).with_for_update()))
    share = next((p for p in shares if p.payment_id == payment_id), None)
    if share is None:
        raise NotFoundError("This share does not belong to the ticket.")
    return ticket, shares, share


async def check_discount(db, ticket, shares, share):
    claims = (await verification.pending_checks(db, [ticket])).get(ticket.txn_id, [])
    if any(len(shares) == 1 or c.device_id == share.device_id for c in claims):
        raise BusinessRuleError("Visit the cashier for a physical ID check before paying this share.")


async def submit_choice(db, session_id, device, txn_id, payment_id, choice):
    ticket, shares, share = await locked_share(db, txn_id, payment_id, session_id)
    owners = {device.device_id} | await session.companion_ids(db, session_id, device.device_id)
    if share.device_id not in owners:
        raise PermissionError("Choose a payment method for your own share.")
    if share.status is PaymentStatus.PAID:
        raise BusinessRuleError("This share has already been paid.")
    ref = normalize_reference(choice.reference) if choice.reference is not None else None
    if share.status is PaymentStatus.VERIFYING:
        if (choice.method == share.method and ref == share.merchant_reference
                and choice.reference_is_suffix == share.merchant_reference_is_suffix):
            return ticket
        raise BusinessRuleError("The cashier is checking the submitted reference.")
    if ref:
        if choice.method != PaymentMethod.MERCHANT_QR:
            raise BusinessRuleError("Use Merchant QR to submit a wallet reference.")
        await check_discount(db, ticket, shares, share)
        if not choice.reference_is_suffix:
            await db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:ref))"), {"ref": ref})
        if not choice.reference_is_suffix and await db.scalar(select(Payment.payment_id).where(
            Payment.merchant_reference == ref, ~Payment.merchant_reference_is_suffix,
            Payment.payment_id != share.payment_id,
            Payment.status.in_([PaymentStatus.PAID, PaymentStatus.VERIFYING])
        )):
            raise BusinessRuleError("This reference is in use. Ask the cashier to check the transfer.")
    share.counter_choice = choice.counter_choice if choice.method == PaymentMethod.CASHIER else None
    share.method = choice.method
    share.merchant_reference = ref
    share.merchant_reference_is_suffix = choice.reference_is_suffix
    share.status = PaymentStatus.VERIFYING if ref else PaymentStatus.PENDING
    await db.commit()
    return ticket


async def reject_reference(db, txn_id, payment_id, staff_id, reference):
    ticket, _, share = await locked_share(db, txn_id, payment_id)
    if share.status != PaymentStatus.VERIFYING or share.merchant_reference != normalize_reference(reference):
        raise BusinessRuleError("Refresh the ticket to check its current reference.")
    share.status = PaymentStatus.FAILED
    db.add(AuditLog(staff_id=staff_id, action="reference_rejected", entity_type="payment",
                    entity_id=str(payment_id), after_state={"reference": share.merchant_reference}))
    await db.commit()
    return ticket


async def settle_at_counter(db: AsyncSession, txn_id, staff_id, settlement):
    ticket, shares, share = await locked_share(db, txn_id, settlement.payment_id)
    if settlement.tender == "cash":
        if settlement.amount < share.amount:
            raise BusinessRuleError("The cash received is less than the share amount.")
    elif settlement.amount != share.amount:
        raise BusinessRuleError("The amount must match this share exactly.")
    wallet = settlement.tender == "merchant_qr"
    if wallet:
        full_reference = normalize_reference(settlement.reference)
        submitted = share.merchant_reference
        matches = full_reference == submitted
        if share.merchant_reference_is_suffix and submitted:
            matches = len(full_reference) > len(submitted) and full_reference.endswith(submitted)
        if share.method != PaymentMethod.MERCHANT_QR or not matches:
            raise BusinessRuleError("The merchant record does not match the submitted reference.")
    elif share.method == PaymentMethod.MERCHANT_QR:
        raise BusinessRuleError("Verify the merchant payment or ask the diner to select Pay at Cashier.")
    tender = None if wallet else Tender(settlement.tender)
    if share.status == PaymentStatus.PAID:
        if share.tender != tender:
            raise BusinessRuleError("This share was already settled with another tender.")
        return ticket, False
    if wallet and share.status != PaymentStatus.VERIFYING:
        raise BusinessRuleError("A submitted wallet reference is required.")
    await check_discount(db, ticket, shares, share)
    share.confirmed_by = staff_id
    share.paid_at = datetime.now(UTC)
    if wallet:
        share.merchant_reference = full_reference
        share.merchant_reference_is_suffix = False
    else:
        share.method = PaymentMethod.CASHIER
    share.tender = tender
    share.status = PaymentStatus.PAID
    try:
        await db.flush()
    except IntegrityError as exc:
        await db.rollback()
        if getattr(exc.orig, "sqlstate", None) != "23505":
            raise
        raise BusinessRuleError("That merchant reference has already settled another share.") from exc
    released = all(p.status == PaymentStatus.PAID for p in shares)
    if released and not await db.scalar(select(KitchenQueue.queue_id).where(KitchenQueue.txn_id == txn_id)):
        await queue.place_in_queue(db, ticket)
    await db.commit()
    return ticket, released

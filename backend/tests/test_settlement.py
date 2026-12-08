"""Run against a migrated, seeded test database with RB99_TEST_DATABASE_URL set."""
import os
import unittest

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine

from app.core.exceptions import BusinessRuleError
from app.models import KitchenQueue, MenuItem, Session, SessionDevice, StaffAccount, Table
from app.models.enums import PaymentMethod, PaymentStatus, TxnStatus
from app.schemas.checkout import ShareChoice
from app.schemas.queue import SettlementWrite
from app.services import order, payment, queue


@unittest.skipUnless(os.getenv("RB99_TEST_DATABASE_URL"), "requires a seeded PostgreSQL test database")
class SettlementTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        engine = create_async_engine(os.environ["RB99_TEST_DATABASE_URL"])
        self.addAsyncCleanup(engine.dispose)
        connection = await engine.connect()
        self.addAsyncCleanup(connection.close)
        outer = await connection.begin()
        self.addAsyncCleanup(outer.rollback)
        self.db = AsyncSession(bind=connection, expire_on_commit=False, join_transaction_mode="create_savepoint")
        self.addAsyncCleanup(self.db.close)
        self.staff = await self.db.scalar(select(StaffAccount.staff_id).limit(1))
        self.item = await self.db.scalar(select(MenuItem.item_id).where(MenuItem.is_available).limit(1))
        self.session = Session(table_id=await self.db.scalar(select(Table.table_id).limit(1)))
        self.db.add(self.session)
        await self.db.flush()
        self.phone = SessionDevice(session_id=self.session.session_id, is_host=True)
        self.db.add(self.phone)
        await self.db.flush()

    async def ticket(self, method):
        return await order.place_order(self.db, self.session.session_id, self.phone,
                                       [(self.item, 1, None)], method)

    async def test_reference_requires_staff_and_settles_exactly_once(self):
        ticket, share = await self.ticket(PaymentMethod.MERCHANT_QR)
        ref = f"TEST-{ticket.txn_id}"
        choice = ShareChoice(method=PaymentMethod.MERCHANT_QR, reference=ref)
        await payment.submit_choice(self.db, self.session.session_id, self.phone,
                                    ticket.txn_id, share.payment_id, choice)
        self.assertEqual(share.status, PaymentStatus.VERIFYING)
        with self.assertRaises(BusinessRuleError):
            await queue.advance_status(self.db, ticket.txn_id, TxnStatus.PREPARING, self.staff)
        action = SettlementWrite(payment_id=share.payment_id, tender="merchant_qr",
                                 amount=share.amount, reference=ref)
        with self.assertRaises(BusinessRuleError):
            await payment.settle_at_counter(self.db, ticket.txn_id, self.staff,
                                            action.model_copy(update={"amount": share.amount + 1}))
        for expected_release in (True, False):
            _, released = await payment.settle_at_counter(self.db, ticket.txn_id, self.staff, action)
            self.assertEqual(released, expected_release)
        self.assertEqual(await self.db.scalar(select(func.count()).select_from(KitchenQueue)
                         .where(KitchenQueue.txn_id == ticket.txn_id)), 1)
        other, other_share = await self.ticket(PaymentMethod.MERCHANT_QR)
        with self.assertRaises(BusinessRuleError):
            await payment.submit_choice(self.db, self.session.session_id, self.phone,
                                        other.txn_id, other_share.payment_id, choice)

    async def test_cash_ticket_is_held_until_collected(self):
        ticket, share = await self.ticket(PaymentMethod.CASHIER)
        with self.assertRaises(BusinessRuleError):
            await queue.advance_status(self.db, ticket.txn_id, TxnStatus.PREPARING, self.staff)
        action = SettlementWrite(payment_id=share.payment_id, tender="cash", amount=share.amount + 20)
        with self.assertRaises(BusinessRuleError):
            await payment.settle_at_counter(self.db, ticket.txn_id, self.staff,
                                            action.model_copy(update={"amount": share.amount - 1}))
        await payment.settle_at_counter(self.db, ticket.txn_id, self.staff, action)
        for stage in (TxnStatus.PREPARING, TxnStatus.READY, TxnStatus.COMPLETED):
            await queue.advance_status(self.db, ticket.txn_id, stage, self.staff)
        await self.db.refresh(self.session)
        self.assertIsNone(self.session.ended_at)

    async def test_reference_suffix_requires_full_unique_merchant_reference(self):
        ticket, share = await self.ticket(PaymentMethod.MERCHANT_QR)
        other, other_share = await self.ticket(PaymentMethod.MERCHANT_QR)
        choice = ShareChoice(method=PaymentMethod.MERCHANT_QR, reference="1234", reference_is_suffix=True)
        for txn, row in ((ticket, share), (other, other_share)):
            await payment.submit_choice(self.db, self.session.session_id, self.phone,
                                        txn.txn_id, row.payment_id, choice)
        action = SettlementWrite(payment_id=share.payment_id, tender="merchant_qr",
                                 amount=share.amount, reference="1234")
        with self.assertRaises(BusinessRuleError):
            await payment.settle_at_counter(self.db, ticket.txn_id, self.staff, action)
        full_reference = f"TEST-{ticket.txn_id}-1234"
        action = action.model_copy(update={"reference": full_reference})
        await payment.settle_at_counter(self.db, ticket.txn_id, self.staff, action)
        self.assertEqual(share.merchant_reference, full_reference)
        self.assertFalse(share.merchant_reference_is_suffix)
        with self.assertRaisesRegex(BusinessRuleError, "already settled"):
            await payment.settle_at_counter(
                self.db, other.txn_id, self.staff, action.model_copy(update={
                    "payment_id": other_share.payment_id, "amount": other_share.amount,
                }),
            )

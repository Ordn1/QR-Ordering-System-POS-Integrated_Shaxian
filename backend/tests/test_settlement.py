"""Run against a migrated, seeded test database with RB99_TEST_DATABASE_URL set."""
import os
import unittest

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine

from app.core.exceptions import BusinessRuleError, ConflictError, PermissionError
from app.models import KitchenQueue, MenuItem, Session, SessionDevice, StaffAccount, Table
from app.models.enums import AssistanceReason, Language, MenuSize, PaymentMethod, PaymentStatus, PriorityStatus, TxnStatus
from app.models.enums import SessionEndReason
from app.routers.recommendations import recommend
from app.schemas.recommendation import RecommendationRequest
from app.schemas.checkout import ShareChoice
from app.schemas.queue import SettlementWrite
from app.services import analytics, apriori, assistance, order, payment, queue, session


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

    async def test_standard_order_protected_after_three_priority_skips(self):
        ids = []
        for index in range(5):
            ticket, share = await self.ticket(PaymentMethod.CASHIER)
            ids.append(ticket.txn_id)
            ticket.is_priority = index > 0
            await self.db.flush()
            await payment.settle_at_counter(self.db, ticket.txn_id, self.staff, SettlementWrite(
                payment_id=share.payment_id, tender="cash", amount=share.amount))
        slots = list(await self.db.scalars(select(KitchenQueue).where(
            KitchenQueue.txn_id.in_(ids)).order_by(KitchenQueue.queue_position)))
        self.assertEqual([s.txn_id for s in slots], [*ids[1:4], ids[0], ids[4]])
        self.assertEqual(slots[3].priority_skips_used, 3)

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

    async def test_resume_cannot_join_a_different_party(self):
        table = Table(table_number=await self.db.scalar(select(func.max(Table.table_number))) + 1)
        self.db.add(table)
        await self.db.flush()
        original = await session.open_session(self.db, table.qr_token, None)
        token = original.device.device_token
        restored = await session.open_session(self.db, table.qr_token, token, "resume")
        self.assertEqual(original.device.device_id, restored.device.device_id)
        await session.end_session(self.db, original.session, SessionEndReason.COMPLETED)
        await self.db.commit()
        new_party = await session.open_session(self.db, table.qr_token, None)
        old_receipt = await session.open_session(self.db, table.qr_token, token, "resume")
        self.assertEqual(old_receipt.session.session_id, original.session.session_id)
        await session.end_session(self.db, new_party.session, SessionEndReason.TIMEOUT)
        await self.db.commit()
        with self.assertRaises(PermissionError):
            await session.open_session(self.db, table.qr_token, new_party.device.device_token, "resume")
        with self.assertRaises(BusinessRuleError):
            await session.save_draft(self.db, original.session.session_id, original.device, [], 0)

    async def test_no_match_counts_once_and_stale_recipient_does_not(self):
        sid = self.session.session_id
        await session.save_draft(self.db, sid, self.phone, [(self.item, 1, None)], 0)
        item = await self.db.get(MenuItem, self.item)
        item.is_available = False
        await self.db.flush()
        payload = RecommendationRequest(cart=[self.item], signals={"revisit", "dwell"})
        stale = payload.model_copy(update={"for_device_id": self.phone.device_id + 1})
        self.assertIsNone((await recommend(sid, stale, self.db, self.phone)).offer_id)
        self.assertEqual((await analytics.trigger_history(self.db, sid, self.phone.device_id))[0], 0)
        result = await recommend(sid, payload, self.db, self.phone)
        self.assertIsNotNone(result.offer_id)
        self.assertEqual(result.suggestions, [])
        self.assertIsNone((await recommend(sid, payload, self.db, self.phone)).offer_id)
        self.assertEqual((await analytics.trigger_history(self.db, sid, self.phone.device_id))[0], 1)

    async def test_restored_draft_and_stale_tab(self):
        sid = self.session.session_id
        await session.save_draft(self.db, sid, self.phone, [(self.item, 2, None)], 0)
        self.db.expire_all()
        draft = await session.get_table_cart(self.db, sid, (await self.db.scalar(
            select(SessionDevice.device_id).where(SessionDevice.session_id == sid))))
        self.assertEqual(draft.shares[0].lines[0].quantity, 2)
        self.assertEqual(draft.draft_version, 1)
        with self.assertRaises(ConflictError):
            await session.save_draft(self.db, sid, self.phone, [], 0)

    async def test_companion_limit_and_entitlements(self):
        sid = self.session.session_id
        for nickname in ("A", "B", "C", "D"):
            await session.add_companion(self.db, sid, self.phone, nickname)
        with self.assertRaises(BusinessRuleError):
            await session.add_companion(self.db, sid, self.phone, "E")
        person, log, _ = (await session.managed_companions(self.db, sid, self.phone.device_id))[0]
        self.assertIsNone(log)
        await session.declare_priority(self.db, sid, person, PriorityStatus.SENIOR)
        self.assertEqual(person.menu_size, MenuSize.GRID)
        self.assertFalse(person.has_steady_taps)
        self.assertEqual(await session.discount_devices(self.db,sid), set())
        await session.set_preferences(self.db,sid,self.phone,Language.BIS,{"menu_size": MenuSize.LARGE}, "button")
        self.assertEqual(person.language_used, Language.EN)
        await session.save_draft(self.db,sid,self.phone,[(self.item,1,person.device_id)],0)
        with self.assertRaises(BusinessRuleError):
            await session.remove_companion(self.db,sid,self.phone,person.device_id)
        with self.assertRaises(PermissionError):
            await session.write_payer_carts(self.db,sid,self.phone,[(self.item,1,999999)])
        ticket,_ = await order.place_order(self.db,sid,self.phone,[],PaymentMethod.CASHIER)
        self.assertTrue(ticket.is_priority)
        self.assertEqual(ticket.discount_amount,0)

    async def test_concurrent_edits_and_immutable_ticket(self):
        sid = self.session.session_id
        await session.save_draft(self.db,sid,self.phone,[(self.item,1,None)],0)
        preview = await order.quote_order(self.db,sid,self.phone,[])
        signature = order.quote_id(preview,[], "single")
        await session.save_draft(self.db,sid,self.phone,[(self.item,2,None)],1)
        with self.assertRaises(ConflictError):
            await order.place_order(self.db,sid,self.phone,[],PaymentMethod.CASHIER,expected_quote=signature)
        signature = order.quote_id(await order.quote_order(self.db,sid,self.phone,[]),[], "single")
        for i in range(2):
            if i == 0:
                await order.place_order(self.db,sid,self.phone,[],PaymentMethod.CASHIER,expected_quote=signature)
            else:
                with self.assertRaises(BusinessRuleError):
                    await order.place_order(self.db,sid,self.phone,[(self.item,2,None)],PaymentMethod.CASHIER,expected_quote=signature)

    async def test_assistance_idempotence_and_cancellation(self):
        args = self.db, self.session.session_id, self.phone, AssistanceReason.ASKED
        first,created = await assistance.request_help(*args)
        self.assertTrue(created)
        duplicate,created = await assistance.request_help(*args)
        self.assertFalse(created)
        self.assertEqual(duplicate.request_id,first.request_id)
        cancelled = await assistance.close_request(self.db,first.request_id,self.phone)
        self.assertEqual(assistance.to_read(cancelled).status, "cancelled")
        second,_ = await assistance.request_help(*args)
        await assistance.acknowledge(self.db,second.request_id,self.staff)
        with self.assertRaises(ConflictError):
            await assistance.close_request(self.db,second.request_id,self.phone)
        done = await assistance.close_request(self.db,second.request_id)
        self.assertEqual(assistance.to_read(done).status,"resolved")

    async def test_whole_table_charged_once(self):
        sid = self.session.session_id
        self.session.group_mode = True
        other = SessionDevice(session_id=sid)
        self.db.add(other)
        await self.db.flush()
        for phone in [self.phone,other]:
            await session.save_draft(self.db,sid,phone,[(self.item,1,None)],0)
        ticket,_ = await order.place_order(self.db,sid,self.phone,[],PaymentMethod.CASHIER,"table")
        cart = await session.get_table_cart(self.db,sid,other.device_id)
        self.assertEqual(cart.table_total,ticket.net_amount)
        self.assertEqual(cart.my_share_total,0)
        self.assertTrue(all(s.lines for s in cart.shares))

    async def test_demo_never_mutates_sales_or_live_baskets(self):
        before = await analytics.headline(self.db)
        baskets = await apriori.baskets_for(self.db,False,0,0)
        reports = await apriori.generate(self.db, demo=True)
        self.assertEqual(reports[0].baskets,300)
        self.assertTrue(reports[0].rules)
        self.assertEqual(await analytics.headline(self.db),before)
        self.assertEqual(await apriori.baskets_for(self.db,False,0,0), baskets)

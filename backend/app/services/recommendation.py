"""Cheap lookups only. A returned item must belong to a currently sellable category."""

from sqlalchemy import func, select

from app.config import settings
from app.models import AprioriRule, AuditLog, Category, MenuItem, Session, Transaction, TransactionItem
from app.models.enums import TxnStatus
from app.services.apriori import MIN_LIFT, MIN_SUPPORT


def pairings(rules, cart, available, excluded):
    found = []
    for rule in rules:
        if not rule.antecedents or not set(rule.antecedents) <= cart or len(rule.consequents) != 1:
            continue
        item = rule.consequents[0]
        if item in available and item not in excluded and item not in cart and item not in found:
            found.append(item)
            if len(found) == 3:
                break
    return found


async def recommend(db, cart, excluded):
    demo = settings.DEMO_RECOMMENDATIONS
    rows = await db.execute(select(MenuItem.item_id, MenuItem.name_en, MenuItem.is_available,
                                  Category.is_active).join(Category).where(~Category.is_archived))
    catalog = rows.all()
    available = {i for i, _, stock, active in catalog if stock and active}
    if cart:
        if not cart <= available:
            return []
        rules = await db.scalars(select(AprioriRule).where(
            AprioriRule.is_test == demo, AprioriRule.basket_count > 0,
            AprioriRule.lift >= MIN_LIFT, AprioriRule.support >= MIN_SUPPORT
        ).order_by(AprioriRule.lift.desc(), AprioriRule.confidence.desc(),
                   AprioriRule.support.desc(), AprioriRule.rule_id))
        return pairings(rules, cart, available, excluded)
    if demo:
        # Serve the exact seed and count used by the last demo batch.
        report = await db.scalar(select(AuditLog.after_state).where(
            AuditLog.action == "apriori_batch_run",
            AuditLog.after_state["is_test"].as_boolean().is_(True)
        ).order_by(AuditLog.audit_id.desc()).limit(1))
        return [i for i in (report or {}).get("ranking", []) if i in available][:3]
    frequency = func.count(func.distinct(Transaction.txn_id))
    return list(await db.scalars(select(TransactionItem.item_id).join(Transaction)
        .join(Session, Session.session_id == Transaction.session_id)
        .where(Transaction.status == TxnStatus.COMPLETED, ~Session.is_test,
               TransactionItem.item_id.in_(available))
        .group_by(TransactionItem.item_id)
        .order_by(frequency.desc(), TransactionItem.item_id).limit(3)))

"""Restaurant-wide Apriori. Only scheduled, CLI or administrator jobs mine rules."""
import asyncio
from collections import Counter
from dataclasses import asdict, dataclass
from decimal import Decimal

import pandas as pd
from mlxtend.frequent_patterns import apriori, association_rules
from mlxtend.preprocessing import TransactionEncoder
from sqlalchemy import delete, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models import AprioriRule, AuditLog, Category, MenuItem, Session, Transaction, TransactionItem
from app.models.enums import TxnStatus
from seeds.history import simulate

MIN_SUPPORT = 0.08
MIN_LIFT = 1.05
MAX_RULES = 12


@dataclass(frozen=True)
class Report:
    is_test: bool
    baskets: int
    itemsets: int
    rules: int


def _mine(baskets):
    if not baskets:
        return 0, []
    encoder = TransactionEncoder()
    frame = pd.DataFrame(encoder.fit_transform(baskets), columns=encoder.columns_)
    frequent = apriori(frame, min_support=MIN_SUPPORT, use_colnames=True)
    if frequent.empty or not any(len(items) > 1 for items in frequent.itemsets):
        return len(frequent), []
    rules = association_rules(frequent, metric="lift", min_threshold=MIN_LIFT)
    rows = [
        dict(antecedents=sorted(row.antecedents), consequents=sorted(row.consequents),
             support=row.support, confidence=row.confidence, lift=row.lift)
        for row in rules.itertuples() if len(row.consequents) == 1
    ]
    rows.sort(key=lambda r: (-r["lift"], -r["confidence"], -r["support"],
                             r["antecedents"], r["consequents"]))
    return len(frequent), rows[:MAX_RULES]


async def baskets_for(db, demo, count, seed):
    if demo:
        rows = await db.execute(select(MenuItem.name_en, MenuItem.item_id)
            .join(Category).where(~Category.is_archived).order_by(MenuItem.item_id))
        return simulate(dict(rows.all()), count, seed)
    rows = await db.execute(
        select(Transaction.txn_id, TransactionItem.item_id)
        .join(TransactionItem, TransactionItem.txn_id == Transaction.txn_id)
        .join(Session, Session.session_id == Transaction.session_id)
        .join(MenuItem, MenuItem.item_id == TransactionItem.item_id)
        .join(Category, Category.cat_id == MenuItem.cat_id)
        .where(Transaction.status == TxnStatus.COMPLETED, ~Session.is_test, ~Category.is_archived)
        .distinct().order_by(Transaction.txn_id, TransactionItem.item_id)
    )
    groups = {}
    for txn, item in rows:
        groups.setdefault(txn, []).append(item)
    return list(groups.values())


async def generate(db: AsyncSession, staff_id=None, *, demo=None, count=None, seed=None):
    demo = settings.DEMO_RECOMMENDATIONS if demo is None else demo
    count = settings.DEMO_BASKETS if count is None else count
    seed = settings.DEMO_SEED if seed is None else seed
    await db.execute(text("SELECT pg_advisory_xact_lock(9947, :mode)"), {"mode": int(demo)})
    baskets = await baskets_for(db, demo, count, seed)
    sets, rows = await asyncio.to_thread(_mine, baskets)
    await db.execute(delete(AprioriRule).where(AprioriRule.is_test == demo,
                                               AprioriRule.basket_count.is_not(None)))
    for row in rows:
        metrics = {key: Decimal(str(row[key])).quantize(Decimal("0.0001"))
                   for key in ("support", "confidence", "lift")}
        db.add(AprioriRule(is_test=demo, basket_count=len(baskets), antecedents=row["antecedents"],
                           consequents=row["consequents"], **metrics))
    report = Report(demo, len(baskets), sets, len(rows))
    counts = Counter(item for basket in baskets for item in set(basket)) if demo else {}
    ranking = sorted(counts, key=lambda item: (-counts[item], item))
    db.add(AuditLog(staff_id=staff_id, action="apriori_batch_run", entity_type="apriori_rules",
                    after_state={**asdict(report), "min_support": MIN_SUPPORT, "min_lift": MIN_LIFT,
                                 "seed": seed if demo else None, "ranking": ranking}))
    await db.commit()
    return [report]

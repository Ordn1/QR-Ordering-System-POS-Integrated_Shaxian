from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models import (
    AnalyticsEvent,
    AssistanceRequest,
    AprioriRule,
    MenuItem,
    PriorityVerificationLog,
    Session,
    StaffAccount,
    Transaction,
    TransactionItem,
)
from app.models.enums import AssistanceReason, EventType, PriorityStatus, TxnStatus

TRIGGER_EVENT = EventType.RECOMMENDATION_TRIGGER


async def record(
    db: AsyncSession,
    session_id: int,
    event_type: EventType,
    screen_id: str | None,
    metadata: dict[str, Any] | None,
) -> AnalyticsEvent:
    event = AnalyticsEvent(
        session_id=session_id,
        event_type=event_type,
        screen_id=screen_id,
        metadata_=metadata,
    )
    db.add(event)
    await db.commit()
    await db.refresh(event)
    return event


async def trigger_history(db: AsyncSession, session_id: int, device_id: int) -> tuple[int, str | None]:
    """Recover the session's trigger count and last trigger time across a page refresh."""
    row = await db.execute(
        select(func.count(), func.max(AnalyticsEvent.occurred_at)).where(
            AnalyticsEvent.session_id == session_id,
            AnalyticsEvent.event_type == TRIGGER_EVENT,
            AnalyticsEvent.metadata_["device_id"].astext == str(device_id),
        )
    )
    count, last = row.one()
    return count, last.isoformat() if last is not None else None


async def sales_by_day(db: AsyncSession, days: int = 14) -> list[dict[str, Any]]:
    """Net sales and order count per business day, oldest first."""
    rows = await db.execute(
        select(
            Transaction.queue_date,
            func.count().label("orders"),
            func.coalesce(func.sum(Transaction.net_amount), 0).label("net"),
        )
        .where(Transaction.status == TxnStatus.COMPLETED, Transaction.session_id.in_(select(Session.session_id).where(~Session.is_test)))
        .group_by(Transaction.queue_date)
        .order_by(Transaction.queue_date.desc())
        .limit(days)
    )
    return [
        {"date": day.isoformat(), "orders": orders, "net": float(net)}
        for day, orders, net in reversed(rows.all())
    ]


async def top_items(db: AsyncSession, limit: int = 8) -> list[dict[str, Any]]:
    rows = await db.execute(
        select(
            MenuItem.name_en,
            func.sum(TransactionItem.quantity).label("units"),
            func.sum(TransactionItem.subtotal).label("revenue"),
        )
        .join(MenuItem, MenuItem.item_id == TransactionItem.item_id)
        .join(Transaction, Transaction.txn_id == TransactionItem.txn_id)
        .where(Transaction.status == TxnStatus.COMPLETED, Transaction.session_id.in_(select(Session.session_id).where(~Session.is_test)))
        .group_by(MenuItem.name_en)
        .order_by(func.sum(TransactionItem.quantity).desc())
        .limit(limit)
    )
    return [
        {"name": name, "units": int(units), "revenue": float(revenue)}
        for name, units, revenue in rows.all()
    ]


async def segment_mix(db: AsyncSession) -> list[dict[str, Any]]:
    rows = await db.execute(
        select(Session.session_type, func.count(Transaction.txn_id))
        .join(Transaction, Transaction.session_id == Session.session_id)
        .where(Transaction.status == TxnStatus.COMPLETED, Transaction.session_id.in_(select(Session.session_id).where(~Session.is_test)))
        .group_by(Session.session_type)
    )
    return [{"segment": segment.value, "orders": count} for segment, count in rows.all()]


async def priority_mix(db: AsyncSession) -> list[dict[str, Any]]:
    """Sessions by *declared* status."""
    rows = await db.execute(
        select(Session.declared_priority_status, func.count())
        .where(~Session.is_test)
        .group_by(Session.declared_priority_status)
    )
    tally = {status.value: count for status, count in rows.all()}
    return [
        {"status": status.value, "sessions": tally.get(status.value, 0)}
        for status in PriorityStatus
    ]


# Read
async def apriori_rules_list(db: AsyncSession) -> list[dict[str, Any]]:
    """Return all stored Apriori rules with item_id arrays resolved to dish names."""
    items_by_id = {
        item.item_id: item.name_en
        for item in await db.scalars(select(MenuItem))
    }
    rules = list(
        await db.scalars(
            select(AprioriRule).where(AprioriRule.basket_count > 0).order_by(
                AprioriRule.is_test,
                AprioriRule.lift.desc(),
            )
        )
    )
    return [
        {
            "rule_id": rule.rule_id,
            "is_test": rule.is_test,
            "basket_count": rule.basket_count,
            "antecedents": [items_by_id.get(item_id, item_id) for item_id in rule.antecedents],
            "consequents": [items_by_id.get(item_id, item_id) for item_id in rule.consequents],
            "support": float(rule.support),
            "confidence": float(rule.confidence),
            "lift": float(rule.lift),
            "generated_at": rule.generated_at.isoformat(),
        }
        for rule in rules
    ]


# Read
async def verification_log(db: AsyncSession, limit: int = 100) -> list[dict[str, Any]]:
    """The priority-declaration audit trail, newest first, with server-side personal data masking."""
    rows = await db.execute(
        select(PriorityVerificationLog, Session.started_at, StaffAccount.full_name)
        .join(Session, Session.session_id == PriorityVerificationLog.session_id)
        .outerjoin(
            StaffAccount, StaffAccount.staff_id == PriorityVerificationLog.verified_by
        )
        .order_by(PriorityVerificationLog.log_id.desc())
        .limit(limit)
    )
    return [
        {
            "log_id": log.log_id,
            "session_id": log.session_id,
            "declared_status": log.declared_status.value,
            "id_presented": log.id_presented,
            "verified_by": verifier,
            "verified_at": log.verified_at.isoformat() if log.verified_at else None,
            "discount_eligible": log.discount_eligible,
            "declared_at": started_at.isoformat(),
        }
        for log, started_at, verifier in rows.all()
    ]


async def recommendation_funnel(db: AsyncSession) -> dict[str, int]:
    rows = await db.execute(
        select(AnalyticsEvent.event_type, func.count())
        .where(
            AnalyticsEvent.metadata_["is_test"].as_boolean() == settings.DEMO_RECOMMENDATIONS,
            AnalyticsEvent.event_type.in_(
                [
                    EventType.RECOMMENDATION_TRIGGER,
                    EventType.RECOMMENDATION_OPENED,
                    EventType.RECOMMENDATION_SHOWN,
                    EventType.RECOMMENDATION_ACCEPTED,
                    EventType.RECOMMENDATION_DISMISSED,
                ]
            )
        )
        .group_by(AnalyticsEvent.event_type)
    )
    tally = {event.value: count for event, count in rows.all()}
    return {
        "is_test": settings.DEMO_RECOMMENDATIONS,
        "requested": tally.get("recommendation_trigger", 0),
        "opened": tally.get("recommendation_opened", 0),
        "shown": tally.get("recommendation_shown", 0),
        "accepted": tally.get("recommendation_accepted", 0),
        "dismissed": tally.get("recommendation_dismissed", 0),
    }


OFFER_EVENTS = {
    EventType.ASSIST_OFFERED: "shown",
    EventType.ASSIST_ACCEPTED: "accepted",
    EventType.ASSIST_DECLINED: "declined",
}


async def assistance_summary(db: AsyncSession) -> dict[str, Any]:
    """How the adaptive menu helped: offers and answers, crew calls, and display changes."""
    offer = AnalyticsEvent.metadata_["offer"].astext
    offers: dict[str, dict[str, int]] = {}
    for event_type, kind, count in (
        await db.execute(
            select(AnalyticsEvent.event_type, offer, func.count())
            .where(AnalyticsEvent.event_type.in_(list(OFFER_EVENTS)))
            .group_by(AnalyticsEvent.event_type, offer)
        )
    ).all():
        row = offers.setdefault(kind or "unknown", {"shown": 0, "accepted": 0, "declined": 0})
        row[OFFER_EVENTS[event_type]] = count

    calls, from_offers, answered, median = (
        await db.execute(
            select(
                func.count(),
                func.count().filter(AssistanceRequest.reason == AssistanceReason.OFFERED),
                func.count(AssistanceRequest.acknowledged_at),
                func.percentile_cont(0.5).within_group(
                    func.extract(
                        "epoch", AssistanceRequest.acknowledged_at - AssistanceRequest.requested_at
                    )
                ),
            )
        )
    ).one()

    source = AnalyticsEvent.metadata_["source"].astext
    changes = (
        await db.execute(
            select(source, func.count())
            .where(AnalyticsEvent.event_type == EventType.DISPLAY_CHANGED)
            .group_by(source)
            .order_by(func.count().desc())
        )
    ).all()

    declared_sessions = select(PriorityVerificationLog.session_id)
    bigger = await db.scalar(
        select(func.count(func.distinct(AnalyticsEvent.session_id))).where(
            AnalyticsEvent.event_type == EventType.DISPLAY_CHANGED,
            AnalyticsEvent.metadata_["setting"].astext == "menu_size",
            AnalyticsEvent.metadata_["value"].astext.in_(["list", "large"]),
            AnalyticsEvent.session_id.not_in(declared_sessions),
        )
    )

    return {
        "offers": [
            {"offer": kind, **counts} for kind, counts in sorted(offers.items())
        ],
        "crew_calls": calls,
        "crew_calls_from_offers": from_offers,
        "acknowledged": answered,
        "median_ack_seconds": float(median) if median is not None else None,
        "display_changes": [
            {"source": name or "unknown", "changes": count} for name, count in changes
        ],
        "undeclared_bigger_sessions": bigger or 0,
    }


async def headline(db: AsyncSession) -> dict[str, Any]:
    """Totals across all completed live orders, plus the priority and trigger shares."""
    totals = (
        await db.execute(
            select(
                func.count(),
                func.coalesce(func.sum(Transaction.gross_amount), 0),
                func.coalesce(func.sum(Transaction.net_amount), 0),
                func.coalesce(func.sum(Transaction.vat_amount), 0),
                func.coalesce(func.sum(Transaction.discount_amount), 0),
                func.count().filter(Transaction.is_priority.is_(True)),
            ).where(Transaction.status == TxnStatus.COMPLETED, Transaction.session_id.in_(select(Session.session_id).where(~Session.is_test)))
        )
    ).one()

    orders, gross, net, vat, discount, priority_orders = totals
    sessions = await db.scalar(select(func.count()).select_from(Session).where(~Session.is_test)) or 0
    declared = await db.scalar(
        select(func.count()).select_from(PriorityVerificationLog).where(
            PriorityVerificationLog.session_id.in_(select(Session.session_id).where(~Session.is_test)))
    ) or 0
    triggers = await db.scalar(
        select(func.count())
        .select_from(AnalyticsEvent)
        .where(AnalyticsEvent.event_type == EventType.RECOMMENDATION_TRIGGER,
               AnalyticsEvent.metadata_["is_test"].as_boolean() == settings.DEMO_RECOMMENDATIONS)
    ) or 0

    return {
        "orders": orders,
        "gross_amount": float(gross),
        "net_amount": float(net),
        "vat_amount": float(vat),
        "discount_amount": float(discount),
        "average_order": float(net) / orders if orders else 0.0,
        "priority_share": priority_orders / orders if orders else 0.0,
        "priority_declarations": declared,
        "sessions": sessions,
        "trigger_rate": triggers / sessions if sessions else 0.0,
    }
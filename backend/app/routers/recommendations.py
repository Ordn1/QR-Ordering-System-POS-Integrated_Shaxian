from datetime import UTC, datetime

from uuid import uuid4
from sqlalchemy import select
from fastapi import APIRouter

from app.core.exceptions import ConflictError
from app.models import AnalyticsEvent
from app.models.enums import EventType

from app.config import settings
from app.core.customer import CurrentDevice
from app.core.deps import AdminStaff, DbSession
from app.schemas.analytics import (
    AnalyticsSummary,
    AprioriRunRead,
    BatchReportRead,
    VerificationRow,
)
from app.schemas.recommendation import (
    EventWrite,
    RecommendationRequest,
    RecommendationResponse,
)
from app.services import analytics as analytics_service
from app.services import apriori as apriori_service
from app.services import recommendation as recommendation_service
from app.services import session as session_service

router = APIRouter(prefix="/api/v1", tags=["recommendations"])


@router.post("/recommendations/{session_id}", response_model=RecommendationResponse)
async def recommend(
    session_id: int,
    payload: RecommendationRequest,
    db: DbSession,
    device: CurrentDevice,
) -> RecommendationResponse:
    await session_service.lock_session(db, session_id)
    await db.refresh(device)
    session = await session_service.get_session(db, session_id)
    response = RecommendationResponse(is_test=settings.DEMO_RECOMMENDATIONS)
    if session.ended_at or device.food_hidden or payload.for_device_id != device.active_recipient:
        return response
    count, last = await analytics_service.trigger_history(db, session_id, device.device_id)
    if count >= settings.CONFUSION_MAX_PER_SESSION or (
        last and (datetime.now(UTC) - datetime.fromisoformat(last)).total_seconds()
        < settings.CONFUSION_COOLDOWN_SEC
    ):
        return response
    owner = device.active_recipient or device.device_id
    lines = await session_service.draft_lines(db, session_id)
    cart = {item for item, _, diner in lines if diner == owner}
    if set(payload.cart) != cart:
        return response
    response.offer_id = uuid4()
    response.suggestions = await recommendation_service.recommend(
        db, cart, {item for item, _, _ in lines}
    )
    await analytics_service.record(db, session_id, analytics_service.TRIGGER_EVENT, "menu", {
        "signals": sorted(payload.signals), "device_id": device.device_id,
        "offer_id": str(response.offer_id), "is_test": response.is_test,
    })
    return response


@router.get("/analytics/summary", response_model=AnalyticsSummary)
async def analytics_summary(db: DbSession, staff: AdminStaff) -> AnalyticsSummary:
    return AnalyticsSummary(
        headline=await analytics_service.headline(db),
        sales_by_day=await analytics_service.sales_by_day(db),
        top_items=await analytics_service.top_items(db),
        segment_mix=await analytics_service.segment_mix(db),
        priority_mix=await analytics_service.priority_mix(db),
        recommendation_funnel=await analytics_service.recommendation_funnel(db),
        assistance=await analytics_service.assistance_summary(db),
        apriori_rules=await analytics_service.apriori_rules_list(db),
    )


@router.post("/analytics/apriori/run", response_model=AprioriRunRead)
async def run_apriori(db: DbSession, staff: AdminStaff) -> AprioriRunRead:
    """Run the Apriori batch job on demand — the same routine as `python -m jobs.apriori`."""
    reports = await apriori_service.generate(db, staff_id=staff.staff_id)
    return AprioriRunRead(
        min_support=apriori_service.MIN_SUPPORT,
        min_lift=apriori_service.MIN_LIFT,
        generated_at=datetime.now(UTC).isoformat(),
        batches=[BatchReportRead(**vars(report)) for report in reports],
    )


@router.get("/analytics/verifications", response_model=list[VerificationRow])
async def verification_audit(db: DbSession, staff: AdminStaff) -> list[VerificationRow]:
    """The priority-declaration audit trail (masked by default). Admin only, per Security.md §5.7."""
    return await analytics_service.verification_log(db)


@router.post("/analytics/{session_id}/events", status_code=204)
async def record_event(
    session_id: int, payload: EventWrite, db: DbSession, device: CurrentDevice
) -> None:
    metadata = payload.model_dump(
        mode="json", exclude={"event_type", "screen_id"}, exclude_none=True
    )
    metadata["device_id"] = device.device_id
    if payload.event_type.value.startswith("recommendation_"):
        trigger = await db.scalar(select(AnalyticsEvent).where(
            AnalyticsEvent.session_id == session_id,
            AnalyticsEvent.event_type == EventType.RECOMMENDATION_TRIGGER,
            AnalyticsEvent.metadata_["device_id"].astext == str(device.device_id),
            AnalyticsEvent.metadata_["offer_id"].astext == str(payload.offer_id),
        ))
        if not trigger:
            raise ConflictError("This offer is no longer active.")
        metadata["is_test"] = trigger.metadata_["is_test"]
        if payload.event_type == EventType.RECOMMENDATION_DISMISSED:
            device.food_hidden = True
    await analytics_service.record(
        db, session_id, payload.event_type, payload.screen_id, metadata
    )
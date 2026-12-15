from uuid import UUID
from typing import Literal

from pydantic import BaseModel, Field, model_validator

from app.models.enums import EventType, Language
from app.schemas.fields import SmallNonNegative

Signal = Literal["dwell", "back", "abandon", "revisit", "zoom", "missed_tap"]
Offer = Literal["display", "taps", "crew"]

SERVER_ONLY = {EventType.RECOMMENDATION_TRIGGER, EventType.DISPLAY_CHANGED, EventType.CREW_CALLED}
REQUIRED_DETAIL: dict[EventType, tuple[str, ...]] = {
    EventType.ZOOM_DETECTED: ("zoom_scale",),
    EventType.MISSED_TAP: ("target",),
    EventType.ASSIST_OFFERED: ("offer",),
    EventType.ASSIST_ACCEPTED: ("offer",),
    EventType.ASSIST_UNDONE: ("offer",),
    EventType.ASSIST_DECLINED: ("offer",),
}


class RecommendationRequest(BaseModel):
    signals: set[Literal["dwell", "back", "abandon", "revisit"]] = Field(min_length=2)
    for_device_id: int | None = None
    cart: list[str] = Field(default_factory=list, max_length=50)
    language: Language = Language.EN


class RecommendationResponse(BaseModel):
    offer_id: UUID | None = None
    is_test: bool = False
    suggestions: list[str] = Field(default_factory=list)


class EventWrite(BaseModel):
    event_type: EventType
    screen_id: Literal["welcome", "menu", "dish", "search", "cart", "checkout", "receipt", "status", "split"] | None = None
    offer_id: UUID | None = None
    rule_id: str | None = Field(default=None, pattern=r"^3\.(10|[1-9])[A-F]$")
    item_id: str | None = Field(default=None, pattern=r"^MNU-[0-9]{4}$")
    dwell_seconds: SmallNonNegative | None = None
    signals: list[Signal] | None = Field(default=None, max_length=8)
    zoom_scale: float | None = Field(default=None, ge=1, le=10)
    target: Literal["add", "cart", "checkout", "place", "back", "share", "status", "search", "display"] | None = None
    distance_px: int | None = Field(default=None, ge=0, le=500)
    offer: Offer | None = None

    @model_validator(mode="after")
    def check_detail(self) -> "EventWrite":
        if self.event_type in SERVER_ONLY:
            raise ValueError("That event is recorded by the server.")
        if self.event_type.value.startswith("recommendation_") and not self.offer_id:
            raise ValueError("An offer identifier is required.")
        missing = [
            field
            for field in REQUIRED_DETAIL.get(self.event_type, ())
            if getattr(self, field) is None
        ]
        if missing:
            raise ValueError(f"{self.event_type.value} needs {', '.join(missing)}.")
        return self

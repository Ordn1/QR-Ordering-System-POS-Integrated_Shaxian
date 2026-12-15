from datetime import datetime
from typing import Literal

from pydantic import BaseModel

from app.models.enums import AssistanceReason


class AssistanceWrite(BaseModel):
    txn_id: int | None = None
    reason: AssistanceReason = AssistanceReason.ASKED


class AssistanceRead(BaseModel):
    request_id: int
    reason: AssistanceReason
    status: Literal["open", "acknowledged", "cancelled", "resolved"]
    requested_at: datetime
    acknowledged_at: datetime | None = None
    retry_after_seconds: int = 0


class AssistanceQueueRead(BaseModel):
    txn_id: int | None = None
    acknowledged: bool
    request_id: int
    session_id: int
    table_number: int
    device_id: int
    device_number: int | None = None
    display_name: str | None = None
    reason: AssistanceReason
    requested_at: datetime

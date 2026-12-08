from decimal import Decimal

from pydantic import BaseModel, Field

from app.models.enums import PriorityStatus, Tender
from app.schemas.fields import SmallPositive


class PosLine(BaseModel):
    item_id: str = Field(pattern=r"^MNU-[0-9]{4}$")
    quantity: SmallPositive


class PosQuote(BaseModel):
    items: list[PosLine] = Field(min_length=1)
    declared_priority_status: PriorityStatus = PriorityStatus.STANDARD


class PosOrderCreate(PosQuote):
    table_id: str = Field(pattern=r"^TBL-[0-9]{4}$")
    id_confirmed: bool = False
    tender: Tender
    expected_total: Decimal = Field(gt=0, max_digits=10, decimal_places=2)
    cash_tendered: Decimal | None = Field(default=None, ge=0, max_digits=10, decimal_places=2)


class PosTotals(BaseModel):
    gross_amount: Decimal
    vatable_sales: Decimal
    vat_exempt_sales: Decimal
    vat_amount: Decimal
    discount_amount: Decimal
    net_amount: Decimal


class PosOrderRead(BaseModel):
    txn_id: int
    queue_number: int
    table_number: int
    net_amount: Decimal
    change_due: Decimal

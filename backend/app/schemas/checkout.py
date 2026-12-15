from datetime import date, datetime
from decimal import Decimal

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.models.enums import Language, PaymentMethod, PaymentStatus, TxnStatus
from app.schemas.fields import SmallPositive
from app.schemas.session import DiscountStatus


class OrderLineWrite(BaseModel):
    item_id: str = Field(min_length=8, max_length=8, pattern=r"^MNU-[0-9]{4}$")
    quantity: SmallPositive
    for_device_id: int | None = Field(default=None, ge=1)


class OrderCreate(BaseModel):
    quote_id: str = Field(pattern="^[a-f0-9]{64}$")
    counter_choice: Literal["cash", "card"] | None = None
    items: list[OrderLineWrite] = Field(default_factory=list)
    payment_method: Literal[PaymentMethod.MERCHANT_QR, PaymentMethod.CASHIER]
    language: Language = Language.EN
    checkout_scope: str = Field(default="single", pattern=r"^(single|table|split)$")


class QuoteCreate(BaseModel):
    """A cart priced for preview. No payment method — nothing is recorded."""

    items: list[OrderLineWrite] = Field(default_factory=list)
    checkout_scope: str = Field(default="single", pattern=r"^(single|table|split)$")


class QuoteRead(BaseModel):
    quote_id: str
    gross_amount: Decimal
    vatable_sales: Decimal
    vat_exempt_sales: Decimal
    vat_amount: Decimal
    discount_amount: Decimal
    net_amount: Decimal
    item_count: int
    discount_applied: bool
    discount_status: DiscountStatus = "none"
    my_net_amount: Decimal = Decimal("0.00")
    shares: list["QuoteShareRead"] = Field(default_factory=list)


class QuoteShareRead(BaseModel):
    device_id: int
    device_number: int | None
    display_name: str | None = None
    is_me: bool
    is_companion: bool
    managed_by_me: bool
    net_amount: Decimal
    discount_amount: Decimal
    pays_at_cashier: bool


class ReceiptLine(BaseModel):
    item_id: str
    name: str
    quantity: int
    unit_price: Decimal
    subtotal: Decimal
    discount_amount: Decimal
    device_id: int | None = None


class PaymentShareRead(BaseModel):
    counter_choice: str | None = None
    payment_id: int
    device_id: int | None
    device_number: int | None
    is_host: bool
    is_me: bool
    display_name: str | None = None
    is_companion: bool = False
    managed_by_me: bool = False
    amount: Decimal
    discount_status: DiscountStatus = "none"
    method: PaymentMethod
    status: PaymentStatus


class ReceiptRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    txn_id: int
    queue_date: date
    queue_number: int
    placed_at: datetime
    status: TxnStatus
    is_priority: bool
    item_count: int
    gross_amount: Decimal
    vatable_sales: Decimal
    vat_exempt_sales: Decimal
    vat_amount: Decimal
    discount_amount: Decimal
    net_amount: Decimal
    payment_method: PaymentMethod
    payment_status: PaymentStatus
    discount_status: DiscountStatus = "none"
    lines: list[ReceiptLine]
    shares: list[PaymentShareRead] = Field(default_factory=list)


class ShareChoice(BaseModel):
    counter_choice: Literal["cash", "card"] | None = None
    method: Literal[PaymentMethod.CASHIER, PaymentMethod.MERCHANT_QR]
    reference: str | None = Field(default=None, min_length=1, max_length=64)
    reference_is_suffix: bool = False

    @model_validator(mode="after")
    def validate_suffix(self):
        if self.reference_is_suffix:
            suffix = (self.reference or "").strip()
            if not 4 <= len(suffix) <= 6 or not suffix.isascii() or not suffix.isdigit():
                raise ValueError("Enter the last 4 to 6 digits of the reference.")
        return self

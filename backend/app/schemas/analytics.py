from pydantic import BaseModel


class DayPoint(BaseModel):
    date: str
    orders: int
    net: float


class ItemPoint(BaseModel):
    name: str
    units: int
    revenue: float


class SegmentPoint(BaseModel):
    segment: str
    orders: int


class PriorityPoint(BaseModel):
    status: str
    sessions: int


class VerificationRow(BaseModel):
    log_id: int
    session_id: int
    declared_status: str
    id_presented: bool
    verified_by: str | None
    verified_at: str | None
    discount_eligible: bool
    declared_at: str


class BatchReportRead(BaseModel):
    is_test: bool
    baskets: int
    itemsets: int
    rules: int


class AprioriRunRead(BaseModel):
    min_support: float
    min_lift: float
    generated_at: str
    batches: list[BatchReportRead]


class AprioriRuleRow(BaseModel):
    rule_id: str
    is_test: bool
    basket_count: int
    antecedents: list[str]
    consequents: list[str]
    support: float
    confidence: float
    lift: float
    generated_at: str


class Funnel(BaseModel):
    requested: int
    opened: int
    is_test: bool
    shown: int
    accepted: int
    dismissed: int


class OfferPoint(BaseModel):
    offer: str
    shown: int
    accepted: int
    declined: int


class SourcePoint(BaseModel):
    source: str
    changes: int


class AssistanceSummary(BaseModel):
    offers: list[OfferPoint]
    crew_calls: int
    crew_calls_from_offers: int
    acknowledged: int
    median_ack_seconds: float | None = None
    display_changes: list[SourcePoint]
    undeclared_bigger_sessions: int


class Headline(BaseModel):
    orders: int
    gross_amount: float
    net_amount: float
    vat_amount: float
    discount_amount: float
    average_order: float
    priority_share: float
    priority_declarations: int
    sessions: int
    trigger_rate: float


class AnalyticsSummary(BaseModel):
    headline: Headline
    sales_by_day: list[DayPoint]
    top_items: list[ItemPoint]
    segment_mix: list[SegmentPoint]
    priority_mix: list[PriorityPoint]
    recommendation_funnel: Funnel
    assistance: AssistanceSummary
    apriori_rules: list[AprioriRuleRow] = []
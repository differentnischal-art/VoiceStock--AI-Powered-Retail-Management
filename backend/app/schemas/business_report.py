from datetime import datetime
from typing import Literal
from pydantic import BaseModel
from app.schemas.product import ProductResponse
from app.schemas.transaction import BestSellerItem


class PeriodSalesSummary(BaseModel):
    period: Literal["daily", "weekly", "monthly"]
    start_date: str
    end_date: str
    revenue: float
    cogs: float
    gross_profit: float
    profit_margin_pct: float
    damaged_loss_value: float
    net_profit: float
    transactions: int
    average_order_value: float
    previous_start_date: str
    previous_end_date: str
    previous_revenue: float
    previous_gross_profit: float
    previous_transactions: int
    revenue_change_pct: float | None
    profit_change_pct: float | None
    transactions_change_pct: float | None


class ProductProfitabilityItem(BaseModel):
    product_id: int | None
    product_name: str
    category: str
    purchase_cost: float
    selling_price: float
    quantity_sold: int
    revenue: float
    cogs: float
    gross_profit: float
    profit_margin_pct: float


class TimeBucketSalesPoint(BaseModel):
    date: str
    label: str
    revenue: float
    gross_profit: float
    transactions: int


class HourlySalesPoint(BaseModel):
    hour: int
    label: str
    revenue: float
    transactions: int


class CCTVReportSummary(BaseModel):
    unique_visitors: int
    line_crossings: int
    entries: int
    exits: int
    transactions: int
    estimated_matches: int
    visits_without_transactions: int
    transactions_without_visits: int
    conversion_rate_pct: float | None
    avg_visit_duration_seconds: float
    peak_hours: list[str]
    disclaimer: str


class InventoryLossItem(BaseModel):
    id: int
    product_name: str
    quantity: int
    reason: str
    unit_cost: float
    loss_value: float
    notes: str | None
    created_at: datetime


class InventoryHealthSummary(BaseModel):
    total_products: int
    total_stock_units: int
    inventory_cost_value: float
    potential_retail_value: float
    low_stock_count: int
    out_of_stock_count: int
    damaged_units: int
    damaged_loss_value: float
    low_stock_products: list[ProductResponse]
    loss_records: list[InventoryLossItem]


class AIFeedbackItem(BaseModel):
    category: Literal[
        "top_performer", "low_margin", "restock", "loss", "cctv_conversion"
    ]
    severity: Literal["positive", "warning", "info"]
    title: str
    detail: str
    recommendation: str


class BusinessReportResponse(BaseModel):
    generated_at: datetime
    sales_summary: PeriodSalesSummary
    best_sellers: list[BestSellerItem]
    product_profitability: list[ProductProfitabilityItem]
    sales_trend: list[TimeBucketSalesPoint]
    hourly_sales: list[HourlySalesPoint]
    cctv_summary: CCTVReportSummary
    inventory_health: InventoryHealthSummary
    ai_feedback: list[AIFeedbackItem]

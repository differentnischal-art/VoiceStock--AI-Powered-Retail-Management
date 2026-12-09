from datetime import datetime
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field
from app.schemas.product import ProductResponse


class CheckoutItemInput(BaseModel):
    product_id: int
    quantity: int = Field(..., gt=0)


class CheckoutRequest(BaseModel):
    items: list[CheckoutItemInput] = Field(..., min_length=1)
    payment_method: Literal["Cash", "UPI", "Card"] = "Cash"


class TransactionItemResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    product_id: int | None
    product_name: str
    quantity: int
    unit_price: float


class TransactionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    created_at: datetime
    total: float
    payment_method: str
    items: list[TransactionItemResponse]


class BestSellerItem(BaseModel):
    product_name: str
    quantity_sold: int
    revenue: float


class DailySalesPoint(BaseModel):
    date: str
    label: str
    revenue: float
    transactions: int


class DailyReportResponse(BaseModel):
    date: str
    today_revenue: float
    today_transactions: int
    total_revenue: float
    total_transactions: int
    average_order_value: float
    best_sellers: list[BestSellerItem]
    daily_trend: list[DailySalesPoint]
    low_stock_products: list[ProductResponse]


class VoiceParseResponse(BaseModel):
    action: Literal["add", "remove", "unknown"]
    quantity: int
    query: str
    matches: list[ProductResponse]

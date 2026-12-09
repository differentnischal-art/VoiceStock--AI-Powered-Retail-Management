from datetime import datetime
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, field_validator


def _clean_required_str(value: str, field_name: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise ValueError(f"{field_name} cannot be empty")
    return cleaned


def _clean_optional_barcode(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned if cleaned else None


class ProductBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    category: str = Field(..., min_length=1, max_length=80)
    barcode: str | None = Field(default=None, max_length=80)
    purchase_price: float = Field(..., ge=0)
    selling_price: float = Field(..., ge=0)
    stock: int = Field(..., ge=0)
    low_stock_threshold: int = Field(default=5, ge=0)

    @field_validator("name")
    @classmethod
    def validate_name(cls, v: str) -> str:
        return _clean_required_str(v, "Product name")

    @field_validator("category")
    @classmethod
    def validate_category(cls, v: str) -> str:
        return _clean_required_str(v, "Category")

    @field_validator("barcode")
    @classmethod
    def validate_barcode(cls, v: str | None) -> str | None:
        return _clean_optional_barcode(v)


class ProductCreate(ProductBase):
    pass


class ProductUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    category: str | None = Field(default=None, min_length=1, max_length=80)
    barcode: str | None = Field(default=None, max_length=80)
    purchase_price: float | None = Field(default=None, ge=0)
    selling_price: float | None = Field(default=None, ge=0)
    stock: int | None = Field(default=None, ge=0)
    low_stock_threshold: int | None = Field(default=None, ge=0)

    @field_validator("name")
    @classmethod
    def validate_name(cls, v: str | None) -> str | None:
        return None if v is None else _clean_required_str(v, "Product name")

    @field_validator("category")
    @classmethod
    def validate_category(cls, v: str | None) -> str | None:
        return None if v is None else _clean_required_str(v, "Category")

    @field_validator("barcode")
    @classmethod
    def validate_barcode(cls, v: str | None) -> str | None:
        return _clean_optional_barcode(v)


class StockAdjustmentRequest(BaseModel):
    operation: Literal["in", "out"]
    quantity: int = Field(..., gt=0, description="Quantity must be greater than zero")
    reason: Literal["restock", "damaged", "expired", "shrinkage", "adjustment"] = (
        "adjustment"
    )
    notes: str | None = Field(default=None, max_length=250)


class ProductResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    category: str
    barcode: str | None
    purchase_price: float
    selling_price: float
    stock: int
    low_stock_threshold: int
    is_low_stock: bool
    created_at: datetime
    updated_at: datetime


class CategoryBreakdownItem(BaseModel):
    category: str
    product_count: int
    stock_units: int
    inventory_value: float


class InventorySummaryResponse(BaseModel):
    total_products: int
    total_stock_units: int
    total_inventory_value: float
    potential_retail_value: float
    low_stock_count: int
    out_of_stock_count: int
    categories: list[str]
    category_breakdown: list[CategoryBreakdownItem]

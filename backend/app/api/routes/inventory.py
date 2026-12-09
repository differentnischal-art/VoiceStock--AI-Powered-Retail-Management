from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session
from app.database.connection import get_db
from app.schemas.product import (
    InventorySummaryResponse,
    ProductCreate,
    ProductResponse,
    ProductUpdate,
    StockAdjustmentRequest,
)
from app.services.inventory_service import InventoryService

router = APIRouter(prefix="/api", tags=["inventory"])


def get_inventory_service(db: Session = Depends(get_db)) -> InventoryService:
    return InventoryService(db)


@router.get("/products", response_model=list[ProductResponse])
def list_products(
    search: str | None = Query(default=None),
    category: str | None = Query(default=None),
    low_stock_only: bool = Query(default=False),
    service: InventoryService = Depends(get_inventory_service),
) -> list[ProductResponse]:
    return service.list_products(
        search=search,
        category=category,
        low_stock_only=low_stock_only,
    )


@router.get("/inventory/summary", response_model=InventorySummaryResponse)
def get_inventory_summary(
    service: InventoryService = Depends(get_inventory_service),
) -> InventorySummaryResponse:
    return service.get_summary()


@router.get("/products/{product_id}", response_model=ProductResponse)
def get_product(
    product_id: int,
    service: InventoryService = Depends(get_inventory_service),
) -> ProductResponse:
    return service.get_product(product_id)


@router.post("/products", response_model=ProductResponse, status_code=status.HTTP_201_CREATED)
def create_product(
    payload: ProductCreate,
    service: InventoryService = Depends(get_inventory_service),
) -> ProductResponse:
    return service.create_product(payload)


@router.put("/products/{product_id}", response_model=ProductResponse)
def update_product(
    product_id: int,
    payload: ProductUpdate,
    service: InventoryService = Depends(get_inventory_service),
) -> ProductResponse:
    return service.update_product(product_id, payload)


@router.post("/products/{product_id}/stock", response_model=ProductResponse)
def adjust_product_stock(
    product_id: int,
    payload: StockAdjustmentRequest,
    service: InventoryService = Depends(get_inventory_service),
) -> ProductResponse:
    return service.adjust_stock(product_id, payload)


@router.delete("/products/{product_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_product(
    product_id: int,
    service: InventoryService = Depends(get_inventory_service),
) -> None:
    service.delete_product(product_id)

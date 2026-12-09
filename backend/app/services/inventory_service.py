from fastapi import HTTPException, status
from sqlalchemy.orm import Session
from app.models.product import Product
from app.models.stock_movement import StockMovement
from app.repositories.product_repository import ProductRepository
from app.schemas.product import (
    CategoryBreakdownItem,
    InventorySummaryResponse,
    ProductCreate,
    ProductUpdate,
    StockAdjustmentRequest,
)


class InventoryService:
    """Business logic for inventory CRUD, stock adjustments, and reporting summary."""

    def __init__(self, db: Session) -> None:
        self.repo = ProductRepository(db)

    def list_products(
        self,
        search: str | None = None,
        category: str | None = None,
        low_stock_only: bool = False,
    ) -> list[Product]:
        return self.repo.list_products(
            search=search,
            category=category,
            low_stock_only=low_stock_only,
        )

    def get_product(self, product_id: int) -> Product:
        product = self.repo.get_by_id(product_id)
        if product is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Product {product_id} not found.",
            )
        return product

    def create_product(self, payload: ProductCreate) -> Product:
        if payload.barcode:
            existing = self.repo.get_by_barcode(payload.barcode)
            if existing is not None:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"A product with barcode '{payload.barcode}' already exists.",
                )
        return self.repo.create(payload.model_dump())

    def update_product(self, product_id: int, payload: ProductUpdate) -> Product:
        product = self.get_product(product_id)
        updates = payload.model_dump(exclude_unset=True)

        if "barcode" in updates and updates["barcode"]:
            existing = self.repo.get_by_barcode(updates["barcode"])
            if existing is not None and existing.id != product_id:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"A product with barcode '{updates['barcode']}' already exists.",
                )

        if not updates:
            return product
        return self.repo.update(product, updates)

    def delete_product(self, product_id: int) -> None:
        product = self.get_product(product_id)
        self.repo.delete(product)

    def adjust_stock(self, product_id: int, payload: StockAdjustmentRequest) -> Product:
        product = self.get_product(product_id)
        if payload.operation == "in":
            new_stock = product.stock + payload.quantity
            reason = payload.reason if payload.reason != "adjustment" else "restock"
            loss_value = 0.0
        else:
            if payload.quantity > product.stock:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=(
                        f"Insufficient stock for '{product.name}': "
                        f"requested {payload.quantity}, available {product.stock}."
                    ),
                )
            new_stock = product.stock - payload.quantity
            reason = payload.reason
            loss_value = (
                round(payload.quantity * product.purchase_price, 2)
                if reason in ("damaged", "expired", "shrinkage")
                else 0.0
            )

        movement = StockMovement(
            product_id=product.id,
            product_name=product.name,
            operation=payload.operation,
            quantity=payload.quantity,
            reason=reason,
            unit_cost=product.purchase_price,
            loss_value=loss_value,
            notes=payload.notes.strip() if payload.notes else None,
        )
        self.repo.db.add(movement)
        return self.repo.update(product, {"stock": new_stock})

    def get_summary(self) -> InventorySummaryResponse:
        products = self.repo.list_products()
        total_products = len(products)
        total_stock_units = sum(p.stock for p in products)
        total_inventory_value = round(sum(p.stock * p.purchase_price for p in products), 2)
        potential_retail_value = round(sum(p.stock * p.selling_price for p in products), 2)
        low_stock_count = sum(1 for p in products if p.is_low_stock)
        out_of_stock_count = sum(1 for p in products if p.stock == 0)
        categories = self.repo.list_categories()

        cat_map: dict[str, dict] = {}
        for p in products:
            entry = cat_map.setdefault(
                p.category,
                {"product_count": 0, "stock_units": 0, "inventory_value": 0.0},
            )
            entry["product_count"] += 1
            entry["stock_units"] += p.stock
            entry["inventory_value"] += p.stock * p.purchase_price

        category_breakdown = [
            CategoryBreakdownItem(
                category=cat,
                product_count=cat_map[cat]["product_count"],
                stock_units=cat_map[cat]["stock_units"],
                inventory_value=round(cat_map[cat]["inventory_value"], 2),
            )
            for cat in categories
            if cat in cat_map
        ]

        return InventorySummaryResponse(
            total_products=total_products,
            total_stock_units=total_stock_units,
            total_inventory_value=total_inventory_value,
            potential_retail_value=potential_retail_value,
            low_stock_count=low_stock_count,
            out_of_stock_count=out_of_stock_count,
            categories=categories,
            category_breakdown=category_breakdown,
        )

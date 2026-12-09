from sqlalchemy import or_, select
from sqlalchemy.orm import Session
from app.models.product import Product


class ProductRepository:
    """Data-access layer for inventory products."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def list_products(
        self,
        search: str | None = None,
        category: str | None = None,
        low_stock_only: bool = False,
    ) -> list[Product]:
        stmt = select(Product)

        if search:
            pattern = f"%{search.strip()}%"
            stmt = stmt.where(
                or_(
                    Product.name.ilike(pattern),
                    Product.category.ilike(pattern),
                    Product.barcode.ilike(pattern),
                )
            )

        if category and category.strip() and category.strip().lower() != "all":
            stmt = stmt.where(Product.category == category.strip())

        if low_stock_only:
            stmt = stmt.where(Product.stock <= Product.low_stock_threshold)

        stmt = stmt.order_by(Product.name.asc(), Product.id.asc())
        return list(self.db.scalars(stmt).all())

    def get_by_id(self, product_id: int) -> Product | None:
        return self.db.get(Product, product_id)

    def get_by_barcode(self, barcode: str) -> Product | None:
        stmt = select(Product).where(Product.barcode == barcode)
        return self.db.scalar(stmt)

    def list_categories(self) -> list[str]:
        stmt = select(Product.category).distinct().order_by(Product.category.asc())
        return list(self.db.scalars(stmt).all())

    def create(self, data: dict) -> Product:
        product = Product(**data)
        self.db.add(product)
        self.db.commit()
        self.db.refresh(product)
        return product

    def update(self, product: Product, updates: dict) -> Product:
        for key, value in updates.items():
            setattr(product, key, value)
        self.db.commit()
        self.db.refresh(product)
        return product

    def delete(self, product: Product) -> None:
        self.db.delete(product)
        self.db.commit()

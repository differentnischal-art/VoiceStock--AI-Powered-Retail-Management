from collections import defaultdict
from datetime import datetime, timedelta, timezone
from fastapi import HTTPException, status
from sqlalchemy.orm import Session
from app.models.product import Product
from app.models.transaction import Transaction, TransactionItem
from app.repositories.product_repository import ProductRepository
from app.repositories.transaction_repository import TransactionRepository
from app.schemas.transaction import (
    BestSellerItem,
    CheckoutRequest,
    DailyReportResponse,
    DailySalesPoint,
)


class BillingService:
    """Handles checkout, transaction persistence, and database-driven sales reports."""

    def __init__(self, db: Session) -> None:
        self.db = db
        self.product_repo = ProductRepository(db)
        self.tx_repo = TransactionRepository(db)

    def checkout(self, payload: CheckoutRequest) -> Transaction:
        # Aggregate requested quantities per product so duplicate line items cannot exceed stock
        requested_qty: dict[int, int] = defaultdict(int)
        for item in payload.items:
            requested_qty[item.product_id] += item.quantity

        products_by_id: dict[int, Product] = {}
        for product_id, qty in requested_qty.items():
            product = self.product_repo.get_by_id(product_id)
            if product is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Product {product_id} not found.",
                )
            if product.stock < qty:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=(
                        f"Insufficient stock for '{product.name}': "
                        f"requested {qty}, available {product.stock}."
                    ),
                )
            products_by_id[product_id] = product

        total = 0.0
        tx_items: list[TransactionItem] = []

        for product_id, qty in requested_qty.items():
            product = products_by_id[product_id]
            product.stock -= qty
            line_total = product.selling_price * qty
            total += line_total
            tx_items.append(
                TransactionItem(
                    product_id=product.id,
                    product_name=product.name,
                    quantity=qty,
                    unit_price=product.selling_price,
                    unit_cost=product.purchase_price,
                )
            )

        tx = Transaction(
            total=round(total, 2),
            payment_method=payload.payment_method,
            items=tx_items,
        )
        self.db.add(tx)
        self.db.commit()
        self.db.refresh(tx)
        return tx

    def list_transactions(self, limit: int | None = None) -> list[Transaction]:
        return self.tx_repo.list_transactions(limit=limit)

    def get_daily_report(self) -> DailyReportResponse:
        now_utc = datetime.now(timezone.utc)
        today = now_utc.date()
        transactions = self.tx_repo.list_transactions()

        today_revenue = 0.0
        today_transactions = 0
        total_revenue = 0.0

        day_buckets: dict[str, dict] = {}
        for offset in range(6, -1, -1):
            day = today - timedelta(days=offset)
            iso = day.isoformat()
            day_buckets[iso] = {
                "date": iso,
                "label": day.strftime("%d %b"),
                "revenue": 0.0,
                "transactions": 0,
            }

        best_seller_map: dict[str, dict] = {}

        for tx in transactions:
            created = tx.created_at
            if created.tzinfo is None:
                created = created.replace(tzinfo=timezone.utc)
            tx_date = created.astimezone(timezone.utc).date()
            tx_iso = tx_date.isoformat()

            total_revenue += tx.total
            if tx_date == today:
                today_revenue += tx.total
                today_transactions += 1

            if tx_iso in day_buckets:
                day_buckets[tx_iso]["revenue"] += tx.total
                day_buckets[tx_iso]["transactions"] += 1

            for item in tx.items:
                entry = best_seller_map.setdefault(
                    item.product_name,
                    {"quantity_sold": 0, "revenue": 0.0},
                )
                entry["quantity_sold"] += item.quantity
                entry["revenue"] += item.quantity * item.unit_price

        total_transactions = len(transactions)
        avg_order_value = (
            round(total_revenue / total_transactions, 2)
            if total_transactions > 0
            else 0.0
        )

        best_sellers = [
            BestSellerItem(
                product_name=name,
                quantity_sold=stats["quantity_sold"],
                revenue=round(stats["revenue"], 2),
            )
            for name, stats in sorted(
                best_seller_map.items(),
                key=lambda kv: (kv[1]["quantity_sold"], kv[1]["revenue"]),
                reverse=True,
            )[:5]
        ]

        daily_trend = [
            DailySalesPoint(
                date=bucket["date"],
                label=bucket["label"],
                revenue=round(bucket["revenue"], 2),
                transactions=bucket["transactions"],
            )
            for bucket in day_buckets.values()
        ]

        low_stock_products = self.product_repo.list_products(low_stock_only=True)

        return DailyReportResponse(
            date=today.isoformat(),
            today_revenue=round(today_revenue, 2),
            today_transactions=today_transactions,
            total_revenue=round(total_revenue, 2),
            total_transactions=total_transactions,
            average_order_value=avg_order_value,
            best_sellers=best_sellers,
            daily_trend=daily_trend,
            low_stock_products=low_stock_products,
        )

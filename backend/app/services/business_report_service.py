from collections import defaultdict
from datetime import date as date_type, datetime, timedelta, timezone
from typing import Literal
from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.models.stock_movement import StockMovement
from app.repositories.cctv_repository import CCTVRepository
from app.repositories.product_repository import ProductRepository
from app.repositories.transaction_repository import TransactionRepository
from app.schemas.business_report import (
    AIFeedbackItem,
    BusinessReportResponse,
    CCTVReportSummary,
    HourlySalesPoint,
    InventoryHealthSummary,
    InventoryLossItem,
    PeriodSalesSummary,
    ProductProfitabilityItem,
    TimeBucketSalesPoint,
)
from app.schemas.product import ProductResponse
from app.schemas.transaction import BestSellerItem
from app.services.cctv_service import CCTVService


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _parse_date(date_str: str | None) -> date_type:
    if not date_str:
        return datetime.now(timezone.utc).date()
    try:
        return date_type.fromisoformat(date_str)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid date format. Expected YYYY-MM-DD.",
        ) from exc


def _pct_change(current: float, previous: float) -> float | None:
    if previous <= 0:
        return None
    return round(((current - previous) / previous) * 100.0, 1)


class BusinessReportService:
    """Computes genuine shopkeeper Business Intelligence from DB sales, inventory, loss, and CCTV data."""

    def __init__(self, db: Session) -> None:
        self.db = db
        self.product_repo = ProductRepository(db)
        self.tx_repo = TransactionRepository(db)
        self.cctv_repo = CCTVRepository(db)
        self.cctv_service = CCTVService(db)

    def _period_bounds(
        self, period: Literal["daily", "weekly", "monthly"], ref_date: date_type
    ) -> tuple[date_type, date_type, date_type, date_type]:
        if period == "daily":
            start = ref_date
            end = ref_date
            prev_end = start - timedelta(days=1)
            prev_start = prev_end
        elif period == "weekly":
            end = ref_date
            start = ref_date - timedelta(days=6)
            prev_end = start - timedelta(days=1)
            prev_start = prev_end - timedelta(days=6)
        else:
            # Monthly: 30-day rolling window ending on ref_date (or calendar month if preferred)
            end = ref_date
            start = ref_date - timedelta(days=29)
            prev_end = start - timedelta(days=1)
            prev_start = prev_end - timedelta(days=29)
        return start, end, prev_start, prev_end

    def get_business_report(
        self,
        period: Literal["daily", "weekly", "monthly"] = "daily",
        date_str: str | None = None,
        window_minutes: int = 15,
    ) -> BusinessReportResponse:
        ref_date = _parse_date(date_str)
        start_date, end_date, prev_start, prev_end = self._period_bounds(
            period, ref_date
        )

        products = self.product_repo.list_products()
        products_by_id = {p.id: p for p in products}
        products_by_name = {p.name.lower(): p for p in products}

        all_txs = self.tx_repo.list_transactions()
        period_txs = [
            tx
            for tx in all_txs
            if start_date <= _as_utc(tx.created_at).date() <= end_date
        ]
        prev_txs = [
            tx
            for tx in all_txs
            if prev_start <= _as_utc(tx.created_at).date() <= prev_end
        ]

        # Stock losses in period
        stmt_losses = (
            select(StockMovement)
            .where(StockMovement.operation == "out")
            .where(StockMovement.reason.in_(["damaged", "expired", "shrinkage"]))
            .order_by(StockMovement.created_at.desc())
        )
        all_losses = list(self.db.scalars(stmt_losses).all())
        period_losses = [
            m
            for m in all_losses
            if start_date <= _as_utc(m.created_at).date() <= end_date
        ]
        damaged_units = sum(m.quantity for m in period_losses)
        damaged_loss_value = round(sum(m.loss_value for m in period_losses), 2)

        def _item_cost(item) -> float:
            if item.unit_cost is not None:
                return float(item.unit_cost)
            prod = products_by_id.get(item.product_id) if item.product_id else None
            if prod is None:
                prod = products_by_name.get(item.product_name.lower())
            return float(prod.purchase_price) if prod is not None else float(item.unit_price)

        def _compute_tx_totals(tx_list) -> tuple[float, float, float]:
            rev = 0.0
            cogs = 0.0
            for tx in tx_list:
                rev += tx.total
                for item in tx.items:
                    cogs += _item_cost(item) * item.quantity
            gross = rev - cogs
            return round(rev, 2), round(cogs, 2), round(gross, 2)

        revenue, cogs, gross_profit = _compute_tx_totals(period_txs)
        prev_revenue, _, prev_gross_profit = _compute_tx_totals(prev_txs)

        profit_margin_pct = (
            round((gross_profit / revenue) * 100.0, 1) if revenue > 0 else 0.0
        )
        net_profit = round(gross_profit - damaged_loss_value, 2)
        tx_count = len(period_txs)
        prev_tx_count = len(prev_txs)
        avg_order_value = round(revenue / tx_count, 2) if tx_count > 0 else 0.0

        sales_summary = PeriodSalesSummary(
            period=period,
            start_date=start_date.isoformat(),
            end_date=end_date.isoformat(),
            revenue=revenue,
            cogs=cogs,
            gross_profit=gross_profit,
            profit_margin_pct=profit_margin_pct,
            damaged_loss_value=damaged_loss_value,
            net_profit=net_profit,
            transactions=tx_count,
            average_order_value=avg_order_value,
            previous_start_date=prev_start.isoformat(),
            previous_end_date=prev_end.isoformat(),
            previous_revenue=prev_revenue,
            previous_gross_profit=prev_gross_profit,
            previous_transactions=prev_tx_count,
            revenue_change_pct=_pct_change(revenue, prev_revenue),
            profit_change_pct=_pct_change(gross_profit, prev_gross_profit),
            transactions_change_pct=_pct_change(float(tx_count), float(prev_tx_count)),
        )

        # Product-wise profitability & best sellers
        prod_stats: dict[str, dict] = {}
        hourly_rev: dict[int, float] = defaultdict(float)
        hourly_txs: dict[int, int] = defaultdict(int)
        daily_buckets: dict[str, dict] = {}

        # Build date buckets for trend chart (daily -> 7 days ending end_date so chart has context; weekly -> 7 days; monthly -> 30 days)
        trend_start = (
            end_date - timedelta(days=6) if period == "daily" else start_date
        )
        cur_day = trend_start
        while cur_day <= end_date:
            iso = cur_day.isoformat()
            daily_buckets[iso] = {
                "date": iso,
                "label": cur_day.strftime("%d %b"),
                "revenue": 0.0,
                "gross_profit": 0.0,
                "transactions": 0,
            }
            cur_day += timedelta(days=1)

        for tx in all_txs:
            tx_dt = _as_utc(tx.created_at)
            tx_date = tx_dt.date()
            tx_iso = tx_date.isoformat()
            if tx_iso in daily_buckets:
                tx_cogs = sum(_item_cost(it) * it.quantity for it in tx.items)
                daily_buckets[tx_iso]["revenue"] += tx.total
                daily_buckets[tx_iso]["gross_profit"] += tx.total - tx_cogs
                daily_buckets[tx_iso]["transactions"] += 1

        for tx in period_txs:
            tx_dt = _as_utc(tx.created_at)
            hourly_rev[tx_dt.hour] += tx.total
            hourly_txs[tx_dt.hour] += 1
            for item in tx.items:
                cost = _item_cost(item)
                prod = products_by_id.get(item.product_id) if item.product_id else None
                cat = prod.category if prod else "General"
                key = item.product_name
                entry = prod_stats.setdefault(
                    key,
                    {
                        "product_id": item.product_id,
                        "product_name": item.product_name,
                        "category": cat,
                        "purchase_cost": cost,
                        "selling_price": float(item.unit_price),
                        "quantity_sold": 0,
                        "revenue": 0.0,
                        "cogs": 0.0,
                    },
                )
                entry["quantity_sold"] += item.quantity
                entry["revenue"] += item.unit_price * item.quantity
                entry["cogs"] += cost * item.quantity

        product_profitability: list[ProductProfitabilityItem] = []
        for s in sorted(
            prod_stats.values(),
            key=lambda x: (x["revenue"] - x["cogs"], x["revenue"]),
            reverse=True,
        ):
            rev = round(s["revenue"], 2)
            item_cogs = round(s["cogs"], 2)
            gp = round(rev - item_cogs, 2)
            margin = round((gp / rev) * 100.0, 1) if rev > 0 else 0.0
            product_profitability.append(
                ProductProfitabilityItem(
                    product_id=s["product_id"],
                    product_name=s["product_name"],
                    category=s["category"],
                    purchase_cost=round(s["purchase_cost"], 2),
                    selling_price=round(s["selling_price"], 2),
                    quantity_sold=s["quantity_sold"],
                    revenue=rev,
                    cogs=item_cogs,
                    gross_profit=gp,
                    profit_margin_pct=margin,
                )
            )

        best_sellers = [
            BestSellerItem(
                product_name=item.product_name,
                quantity_sold=item.quantity_sold,
                revenue=item.revenue,
            )
            for item in sorted(
                product_profitability,
                key=lambda x: (x.quantity_sold, x.revenue),
                reverse=True,
            )[:5]
        ]

        sales_trend = [
            TimeBucketSalesPoint(
                date=b["date"],
                label=b["label"],
                revenue=round(b["revenue"], 2),
                gross_profit=round(b["gross_profit"], 2),
                transactions=b["transactions"],
            )
            for b in daily_buckets.values()
        ]

        hourly_sales = [
            HourlySalesPoint(
                hour=hr,
                label=f"{hr:02d}:00",
                revenue=round(hourly_rev[hr], 2),
                transactions=hourly_txs[hr],
            )
            for hr in range(24)
        ]

        # CCTV Analytics across [start_date, end_date]
        all_visits = self.cctv_repo.list_visits()
        period_visits = [
            v
            for v in all_visits
            if start_date <= _as_utc(v.entered_at).date() <= end_date
        ]
        entries = sum(1 for v in period_visits if v.direction in ("entry", "both"))
        exits = sum(1 for v in period_visits if v.direction in ("exit", "both"))
        line_crossings = sum(1 for v in period_visits if v.crossed_entry_line)
        avg_dur = (
            round(
                sum(v.duration_seconds for v in period_visits) / len(period_visits),
                2,
            )
            if period_visits
            else 0.0
        )

        hr_visitors: dict[int, int] = defaultdict(int)
        for v in period_visits:
            hr_visitors[_as_utc(v.entered_at).hour] += 1
        max_hr_v = max(hr_visitors.values(), default=0)
        peak_hours = (
            [
                f"{hr:02d}:00–{hr:02d}:59"
                for hr, cnt in sorted(hr_visitors.items())
                if cnt == max_hr_v
            ]
            if max_hr_v > 0
            else []
        )

        # Match visitors to transactions across the selected period
        window_sec = window_minutes * 60
        candidates: list[tuple[int, int, int]] = []
        for v_idx, visit in enumerate(period_visits):
            v_ts = _as_utc(visit.entered_at)
            for t_idx, tx in enumerate(period_txs):
                diff = abs(int((_as_utc(tx.created_at) - v_ts).total_seconds()))
                if diff <= window_sec:
                    candidates.append((diff, v_idx, t_idx))
        candidates.sort(key=lambda item: item[0])
        used_v: set[int] = set()
        used_t: set[int] = set()
        for _, v_idx, t_idx in candidates:
            if v_idx in used_v or t_idx in used_t:
                continue
            used_v.add(v_idx)
            used_t.add(t_idx)

        est_matches = len(used_v)
        conversion_pct = (
            round((est_matches / len(period_visits)) * 100.0, 1)
            if period_visits
            else None
        )

        cctv_summary = CCTVReportSummary(
            unique_visitors=len(period_visits),
            line_crossings=line_crossings,
            entries=entries,
            exits=exits,
            transactions=tx_count,
            estimated_matches=est_matches,
            visits_without_transactions=len(period_visits) - est_matches,
            transactions_without_visits=tx_count - est_matches,
            conversion_rate_pct=conversion_pct,
            avg_visit_duration_seconds=avg_dur,
            peak_hours=peak_hours,
            disclaimer=(
                "Estimated matches are based on proximity between anonymous visitor timestamps "
                "and billing timestamps; they do not confirm buyer identity."
            ),
        )

        # Inventory & Loss Health
        low_stock_products = [
            ProductResponse.model_validate(p) for p in products if p.is_low_stock
        ]
        inventory_health = InventoryHealthSummary(
            total_products=len(products),
            total_stock_units=sum(p.stock for p in products),
            inventory_cost_value=round(
                sum(p.stock * p.purchase_price for p in products), 2
            ),
            potential_retail_value=round(
                sum(p.stock * p.selling_price for p in products), 2
            ),
            low_stock_count=len(low_stock_products),
            out_of_stock_count=sum(1 for p in products if p.stock == 0),
            damaged_units=damaged_units,
            damaged_loss_value=damaged_loss_value,
            low_stock_products=low_stock_products,
            loss_records=[
                InventoryLossItem(
                    id=m.id,
                    product_name=m.product_name,
                    quantity=m.quantity,
                    reason=m.reason,
                    unit_cost=m.unit_cost,
                    loss_value=m.loss_value,
                    notes=m.notes,
                    created_at=m.created_at,
                )
                for m in period_losses[:20]
            ],
        )

        ai_feedback = self._generate_ai_feedback(
            sales_summary=sales_summary,
            product_profitability=product_profitability,
            products=products,
            inventory_health=inventory_health,
            cctv_summary=cctv_summary,
        )

        return BusinessReportResponse(
            generated_at=datetime.now(timezone.utc),
            sales_summary=sales_summary,
            best_sellers=best_sellers,
            product_profitability=product_profitability,
            sales_trend=sales_trend,
            hourly_sales=hourly_sales,
            cctv_summary=cctv_summary,
            inventory_health=inventory_health,
            ai_feedback=ai_feedback,
        )

    def _generate_ai_feedback(
        self,
        sales_summary: PeriodSalesSummary,
        product_profitability: list[ProductProfitabilityItem],
        products: list,
        inventory_health: InventoryHealthSummary,
        cctv_summary: CCTVReportSummary,
    ) -> list[AIFeedbackItem]:
        feedback: list[AIFeedbackItem] = []

        # 1. Top Performing Product
        if product_profitability:
            top = product_profitability[0]
            feedback.append(
                AIFeedbackItem(
                    category="top_performer",
                    severity="positive",
                    title=f"Top Profit Driver: {top.product_name}",
                    detail=(
                        f"Generated ₹{top.revenue:.2f} in revenue and ₹{top.gross_profit:.2f} "
                        f"in gross profit ({top.profit_margin_pct}% margin) across {top.quantity_sold} units sold."
                    ),
                    recommendation=(
                        f"Keep '{top.product_name}' well stocked at eye-level and bundle it with complementary items."
                    ),
                )
            )
        else:
            feedback.append(
                AIFeedbackItem(
                    category="top_performer",
                    severity="info",
                    title="No Sales Recorded in Selected Period",
                    detail=(
                        f"0 transactions were completed between {sales_summary.start_date} and {sales_summary.end_date}."
                    ),
                    recommendation="Record customer bills in Billing to unlock product-level profit and margin analytics.",
                )
            )

        # 2. Low-Margin Products (< 15% margin in catalog or sold items)
        low_margin_catalog = [
            p
            for p in products
            if p.selling_price > 0
            and ((p.selling_price - p.purchase_price) / p.selling_price) * 100.0 < 15.0
        ]
        if low_margin_catalog:
            sample = low_margin_catalog[:3]
            names = ", ".join(
                f"{p.name} ({((p.selling_price - p.purchase_price) / p.selling_price) * 100:.1f}%)"
                for p in sample
            )
            feedback.append(
                AIFeedbackItem(
                    category="low_margin",
                    severity="warning",
                    title=f"{len(low_margin_catalog)} Low-Margin Product(s) (<15%)",
                    detail=f"Items with thin unit margins include: {names}.",
                    recommendation="Review supplier purchase costs or adjust retail pricing/multipack offers to improve gross margin.",
                )
            )

        # 3. Restocking Needs
        if inventory_health.out_of_stock_count > 0 or inventory_health.low_stock_count > 0:
            urgent = sorted(
                inventory_health.low_stock_products, key=lambda p: p.stock
            )[:4]
            urgent_names = ", ".join(f"{p.name} ({p.stock} left)" for p in urgent)
            feedback.append(
                AIFeedbackItem(
                    category="restock",
                    severity="warning",
                    title=(
                        f"Restock Alert: {inventory_health.out_of_stock_count} Out of Stock, "
                        f"{inventory_health.low_stock_count} Low Stock"
                    ),
                    detail=f"Immediate restock candidates: {urgent_names}.",
                    recommendation="Raise purchase orders for out-of-stock SKUs first to avoid lost walk-in sales.",
                )
            )
        else:
            feedback.append(
                AIFeedbackItem(
                    category="restock",
                    severity="positive",
                    title="Healthy Stock Coverage",
                    detail="All active SKUs are currently above their low-stock thresholds.",
                    recommendation="Continue routine weekly stock counts.",
                )
            )

        # 4. Damaged / Shrinkage Loss
        if inventory_health.damaged_loss_value > 0:
            feedback.append(
                AIFeedbackItem(
                    category="loss",
                    severity="warning",
                    title=f"Inventory Loss Recorded: ₹{inventory_health.damaged_loss_value:.2f}",
                    detail=(
                        f"{inventory_health.damaged_units} unit(s) were written off as damaged, expired, or shrinkage, "
                        f"reducing net profit from ₹{sales_summary.gross_profit:.2f} to ₹{sales_summary.net_profit:.2f}."
                    ),
                    recommendation="Inspect storage conditions and rotate near-expiry stock with promotional discounts before write-off.",
                )
            )

        # 5. CCTV Footfall vs Billing Conversion
        if cctv_summary.unique_visitors > 0:
            conv = cctv_summary.conversion_rate_pct or 0.0
            peak_txt = (
                f" Peak footfall occurred around {', '.join(cctv_summary.peak_hours)}."
                if cctv_summary.peak_hours
                else ""
            )
            feedback.append(
                AIFeedbackItem(
                    category="cctv_conversion",
                    severity="info" if conv < 40.0 else "positive",
                    title=f"Footfall & Conversion: {cctv_summary.estimated_matches}/{cctv_summary.unique_visitors} Estimated Matches ({conv}%)",
                    detail=(
                        f"CCTV recorded {cctv_summary.unique_visitors} unique visitor(s) ({cctv_summary.line_crossings} line crossings) "
                        f"and {cctv_summary.visits_without_transactions} visit(s) without a nearby bill.{peak_txt}"
                    ),
                    recommendation=(
                        "Ensure counter staffing during peak hours and verify high-demand items are visible near the entrance."
                        if conv < 40.0
                        else "Strong visitor-to-bill alignment during observed hours."
                    ),
                )
            )

        return feedback

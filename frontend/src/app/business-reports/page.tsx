"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  BriefcaseBusiness,
  IndianRupee,
  Plus,
  Printer,
  RefreshCw,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import { StockAdjustModal } from "../../components/shared/StockAdjustModal";
import { useToast } from "../../components/shared/ToastProvider";
import { TopHeader } from "../../components/shared/TopHeader";
import { EmptyState } from "../../components/ui/EmptyState";
import {
  HourlySalesChart,
  ProfitVsRevenueChart,
} from "../../components/ui/MiniCharts";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { SummaryCard } from "../../components/ui/SummaryCard";
import {
  adjustProductStock,
  formatCurrency,
  formatDateTime,
  getBusinessReport,
  getProducts,
} from "../../lib/api";
import type {
  BusinessReport,
  Product,
  ReportPeriod,
  StockAdjustmentReason,
  StockOperation,
} from "../../lib/types";

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function formatDelta(pct: number | null, label: string): string {
  if (pct === null) return `No ${label} baseline`;
  const sign = pct > 0 ? "+" : "";
  return `${sign}${pct}% vs prev ${label}`;
}

export default function BusinessReportsPage() {
  const { showToast } = useToast();

  const [period, setPeriod] = useState<ReportPeriod>("daily");
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [windowMinutes, setWindowMinutes] = useState<number>(15);

  const [report, setReport] = useState<BusinessReport | null>(null);
  const [catalog, setCatalog] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [lossPickerOpen, setLossPickerOpen] = useState(false);
  const [selectedLossProductId, setSelectedLossProductId] = useState<string>("");
  const [lossModalProduct, setLossModalProduct] = useState<Product | null>(null);
  const [submittingLoss, setSubmittingLoss] = useState(false);

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [rep, prods] = await Promise.all([
        getBusinessReport(period, selectedDate, windowMinutes),
        getProducts(),
      ]);
      setReport(rep);
      setCatalog(prods);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load business report."
      );
    } finally {
      setLoading(false);
    }
  }, [period, selectedDate, windowMinutes]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  const handleOpenLossModal = () => {
    const firstWithStock = catalog.find((p) => p.stock > 0) ?? catalog[0];
    if (!firstWithStock) {
      showToast("No products found in inventory.", "info");
      return;
    }
    setSelectedLossProductId(String(firstWithStock.id));
    setLossPickerOpen(true);
  };

  const handleConfirmLossProduct = () => {
    const chosen = catalog.find((p) => p.id === Number(selectedLossProductId));
    if (!chosen) return;
    setLossPickerOpen(false);
    setLossModalProduct(chosen);
  };

  const handleSubmitLoss = async (
    productId: number,
    operation: StockOperation,
    quantity: number,
    reason?: StockAdjustmentReason,
    notes?: string
  ) => {
    setSubmittingLoss(true);
    try {
      await adjustProductStock(productId, {
        operation,
        quantity,
        reason: reason ?? (operation === "out" ? "damaged" : "restock"),
        notes,
      });
      showToast("Inventory adjustment recorded in database.", "success");
      await loadReport();
    } finally {
      setSubmittingLoss(false);
    }
  };

  const sales = report?.sales_summary;
  const cctv = report?.cctv_summary;
  const inv = report?.inventory_health;

  return (
    <div className="page-enter" style={{ display: "flex", flexDirection: "column", gap: "22px" }}>
      <div className="print-only-header">
        <h1 style={{ margin: 0 }}>Samita Retail — Business Intelligence Report</h1>
        <p style={{ margin: "4px 0 0", fontSize: "13px" }}>
          Period: {period.toUpperCase()} ({sales?.start_date} to {sales?.end_date})
          · Generated: {report ? formatDateTime(report.generated_at) : ""}
        </p>
      </div>

      <TopHeader
        title="Business Reports"
        subtitle="Track real sales, gross profit, damaged stock losses, visitor matches, and AI feedback."
        icon={BriefcaseBusiness}
        iconTone="emerald"
        actions={
          <>
            <select
              className="select"
              style={{ width: "auto" }}
              value={period}
              onChange={(e) => setPeriod(e.target.value as ReportPeriod)}
              aria-label="Report period"
            >
              <option value="daily">Daily</option>
              <option value="weekly">Weekly (7d)</option>
              <option value="monthly">Monthly (30d)</option>
            </select>
            <input
              type="date"
              className="input"
              style={{ width: "auto" }}
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              aria-label="Reference date"
            />
            <select
              className="select"
              style={{ width: "auto" }}
              value={windowMinutes}
              onChange={(e) => setWindowMinutes(Number(e.target.value))}
              aria-label="CCTV match window"
            >
              <option value={5}>±5m CCTV</option>
              <option value={15}>±15m CCTV</option>
              <option value={30}>±30m CCTV</option>
            </select>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={handleOpenLossModal}
            >
              <Plus size={15} />
              Log Damaged
            </button>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => void loadReport()}
              disabled={loading}
            >
              <RefreshCw size={15} />
              {loading ? "Refreshing..." : "Refresh"}
            </button>
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => window.print()}
            >
              <Printer size={15} />
              Export PDF
            </button>
          </>
        }
      />

      {error ? (
        <div className="alert alert--error">
          <span>{error}</span>
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => void loadReport()}
          >
            Retry
          </button>
        </div>
      ) : null}

      {/* Top KPI Cards */}
      <section className="summary-grid" aria-label="Financial and operational KPIs">
        <SummaryCard
          label="Total Revenue"
          value={sales ? formatCurrency(sales.revenue) : "..."}
          subtext={
            sales
              ? `${sales.transactions} bills · ${formatDelta(sales.revenue_change_pct, period)}`
              : undefined
          }
          icon={IndianRupee}
          tone="accent"
        />
        <SummaryCard
          label="Gross Profit (Margin)"
          value={
            sales
              ? `${formatCurrency(sales.gross_profit)} (${sales.profit_margin_pct}%)`
              : "..."
          }
          subtext={
            sales
              ? `COGS: ${formatCurrency(sales.cogs)} · ${formatDelta(sales.profit_change_pct, period)}`
              : undefined
          }
          icon={TrendingUp}
          tone="success"
        />
        <SummaryCard
          label="Net Profit (After Loss)"
          value={sales ? formatCurrency(sales.net_profit) : "..."}
          subtext={
            sales
              ? `Damaged/Shrinkage Loss: ${formatCurrency(sales.damaged_loss_value)}`
              : undefined
          }
          icon={sales && sales.damaged_loss_value > 0 ? AlertTriangle : Wallet}
          tone={sales && sales.damaged_loss_value > 0 ? "warning" : "default"}
        />
        <SummaryCard
          label="Visitors & Est. Matches"
          value={
            cctv
              ? `${cctv.unique_visitors} / ${cctv.estimated_matches}`
              : "..."
          }
          subtext={
            cctv
              ? cctv.conversion_rate_pct !== null
                ? `${cctv.conversion_rate_pct}% est. match rate · ${cctv.line_crossings} crossings`
                : "No CCTV visits in range"
              : undefined
          }
          icon={Users}
        />
      </section>

      {/* AI Business Feedback */}
      <section className="card" aria-label="AI Business Feedback">
        <div className="card-title-row">
          <div>
            <h2>AI Business Feedback & Actionable Insights</h2>
            <p className="muted-text">
              Generated strictly from your real sales, margins, inventory levels, losses, and CCTV traffic.
            </p>
          </div>
          {sales ? (
            <span className="muted-text">
              Window: {sales.start_date} → {sales.end_date}
            </span>
          ) : null}
        </div>

        {!report || report.ai_feedback.length === 0 ? (
          <div className="table-empty">Analyzing business metrics...</div>
        ) : (
          <div className="feedback-grid">
            {report.ai_feedback.map((item, idx) => (
              <div
                key={`${item.category}-${idx}`}
                className={`feedback-card feedback-card--${item.severity}`}
              >
                <h3>{item.title}</h3>
                <p>{item.detail}</p>
                <span className="feedback-rec">Next step: {item.recommendation}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Charts */}
      <section className="two-col-grid">
        <div className="card">
          <div className="card-title-row">
            <h2>Revenue vs. Gross Profit Trend</h2>
            {sales ? (
              <span className="muted-text">
                Prev period: {formatCurrency(sales.previous_revenue)} rev
              </span>
            ) : null}
          </div>
          {report ? (
            <ProfitVsRevenueChart points={report.sales_trend} />
          ) : (
            <div className="table-empty">Loading sales & profit chart...</div>
          )}
        </div>

        <div className="card">
          <div className="card-title-row">
            <h2>Hourly Sales Trend</h2>
            {sales ? (
              <span className="muted-text">
                Avg order: {formatCurrency(sales.average_order_value)}
              </span>
            ) : null}
          </div>
          {report ? (
            <HourlySalesChart points={report.hourly_sales} />
          ) : (
            <div className="table-empty">Loading hourly sales...</div>
          )}
        </div>
      </section>

      {/* Product Profitability Table */}
      <section className="card table-card" aria-label="Product profitability">
        <div className="table-header-bar">
          <h2>
            Product-Wise Profitability (
            {report ? report.product_profitability.length : 0})
          </h2>
          <span className="muted-text">
            Revenue vs. Purchase Cost (COGS) & Gross Profit Margin
          </span>
        </div>

        <div className="table-scroll">
          {!report || report.product_profitability.length === 0 ? (
            <EmptyState
              icon={TrendingUp}
              tone="sky"
              title="No product sales in this period"
              description={`No bills were recorded between ${sales?.start_date ?? ""} and ${sales?.end_date ?? ""}.`}
            />
          ) : (
            <table className="inventory-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Category</th>
                  <th className="num-col">Purchase Cost</th>
                  <th className="num-col">Selling Price</th>
                  <th className="num-col">Qty Sold</th>
                  <th className="num-col">Revenue</th>
                  <th className="num-col">Gross Profit</th>
                  <th className="num-col">Margin %</th>
                </tr>
              </thead>
              <tbody>
                {report.product_profitability.map((row) => (
                  <tr key={row.product_name}>
                    <td>
                      <div className="product-cell-name">{row.product_name}</div>
                    </td>
                    <td>
                      <span className="category-pill">{row.category}</span>
                    </td>
                    <td className="num-col">{formatCurrency(row.purchase_cost)}</td>
                    <td className="num-col">{formatCurrency(row.selling_price)}</td>
                    <td className="num-col">{row.quantity_sold}</td>
                    <td className="num-col">{formatCurrency(row.revenue)}</td>
                    <td className="num-col">
                      <strong
                        className={
                          row.gross_profit >= 0 ? "text-success" : "text-danger"
                        }
                      >
                        {formatCurrency(row.gross_profit)}
                      </strong>
                    </td>
                    <td className="num-col">{row.profit_margin_pct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* CCTV & Inventory Loss Split */}
      <section className="two-col-grid">
        <div className="card">
          <div className="card-title-row">
            <h2>CCTV & Transaction Correlation</h2>
            <span className="muted-text">±{windowMinutes}m window</span>
          </div>

          {cctv ? (
            <>
              <div className="stock-stats-row">
                <div>
                  <span className="muted-text">Unique Visitors</span>
                  <strong>{cctv.unique_visitors}</strong>
                </div>
                <div>
                  <span className="muted-text">Line Crossings</span>
                  <strong>
                    {cctv.line_crossings} ({cctv.entries} in / {cctv.exits} out)
                  </strong>
                </div>
                <div>
                  <span className="muted-text">Est. Matches</span>
                  <strong>
                    {cctv.estimated_matches} / {cctv.transactions} bills
                  </strong>
                </div>
              </div>

              <div className="dashboard-list" style={{ marginTop: "12px" }}>
                <div className="dashboard-list-item">
                  <span>Avg Visit Duration</span>
                  <strong>{cctv.avg_visit_duration_seconds}s</strong>
                </div>
                <div className="dashboard-list-item">
                  <span>Peak Visitor Hours</span>
                  <strong>
                    {cctv.peak_hours.length > 0
                      ? cctv.peak_hours.join(", ")
                      : "None recorded"}
                  </strong>
                </div>
                <div className="dashboard-list-item">
                  <span>Visits Without Nearby Bill</span>
                  <strong>{cctv.visits_without_transactions}</strong>
                </div>
              </div>

              <div className="alert alert--warning" style={{ marginTop: "12px" }}>
                {cctv.disclaimer}
              </div>
            </>
          ) : (
            <div className="table-empty">Loading CCTV summary...</div>
          )}
        </div>

        <div className="card">
          <div className="card-title-row">
            <h2>Inventory Valuation & Losses</h2>
            <button
              type="button"
              className="btn btn--secondary btn--sm no-print"
              onClick={handleOpenLossModal}
            >
              + Log Damaged
            </button>
          </div>

          {inv ? (
            <>
              <div className="stock-stats-row">
                <div>
                  <span className="muted-text">Stock Units</span>
                  <strong>
                    {inv.total_stock_units} ({inv.total_products} SKUs)
                  </strong>
                </div>
                <div>
                  <span className="muted-text">Cost Valuation</span>
                  <strong>{formatCurrency(inv.inventory_cost_value)}</strong>
                </div>
                <div>
                  <span className="muted-text">Damaged Loss</span>
                  <strong className="text-danger">
                    {formatCurrency(inv.damaged_loss_value)} ({inv.damaged_units}{" "}
                    units)
                  </strong>
                </div>
              </div>

              <div style={{ marginTop: "14px" }}>
                <strong style={{ fontSize: "13px" }}>
                  Low-Stock Items ({inv.low_stock_count})
                </strong>
                {inv.low_stock_products.length === 0 ? (
                  <p className="muted-text" style={{ marginTop: "6px" }}>
                    All products are above low-stock thresholds.
                  </p>
                ) : (
                  <div className="dashboard-list">
                    {inv.low_stock_products.slice(0, 5).map((p) => (
                      <div key={p.id} className="dashboard-list-item">
                        <span>
                          {p.name} ({p.stock} left)
                        </span>
                        <StatusBadge
                          stock={p.stock}
                          lowStockThreshold={p.low_stock_threshold}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div style={{ marginTop: "14px" }}>
                <strong style={{ fontSize: "13px" }}>
                  Damaged / Loss Records in Period ({inv.loss_records.length})
                </strong>
                {inv.loss_records.length === 0 ? (
                  <p className="muted-text" style={{ marginTop: "6px" }}>
                    No damaged or shrinkage losses recorded in this period.
                  </p>
                ) : (
                  <div className="dashboard-list">
                    {inv.loss_records.slice(0, 5).map((loss) => (
                      <div key={loss.id} className="dashboard-list-item">
                        <div>
                          <div className="product-cell-name">
                            {loss.product_name} ({loss.quantity} × {loss.reason})
                          </div>
                          <div className="muted-text">
                            {loss.notes || formatDateTime(loss.created_at)}
                          </div>
                        </div>
                        <strong className="text-danger">
                          −{formatCurrency(loss.loss_value)}
                        </strong>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="table-empty">Loading inventory health...</div>
          )}
        </div>
      </section>

      {/* Product picker for logging damaged stock */}
      {lossPickerOpen ? (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card modal-card--compact">
            <div className="modal-header">
              <div>
                <h2>Log Damaged / Loss Stock</h2>
                <p className="muted-text">
                  Select a product to record damaged, expired, or shrinkage write-off.
                </p>
              </div>
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => setLossPickerOpen(false)}
              >
                ✕
              </button>
            </div>
            <label className="form-field">
              <span>Product</span>
              <select
                className="select"
                value={selectedLossProductId}
                onChange={(e) => setSelectedLossProductId(e.target.value)}
              >
                {catalog.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.stock} in stock)
                  </option>
                ))}
              </select>
            </label>
            <div className="modal-actions" style={{ marginTop: "16px" }}>
              <button
                type="button"
                className="btn btn--secondary"
                onClick={() => setLossPickerOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn--primary"
                onClick={handleConfirmLossProduct}
              >
                Continue
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <StockAdjustModal
        open={lossModalProduct !== null}
        product={lossModalProduct}
        initialOperation="out"
        submitting={submittingLoss}
        onClose={() => setLossModalProduct(null)}
        onSubmit={handleSubmitLoss}
      />
    </div>
  );
}

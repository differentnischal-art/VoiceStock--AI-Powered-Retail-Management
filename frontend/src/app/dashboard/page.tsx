"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  IndianRupee,
  LayoutDashboard,
  Package,
  Plus,
  ReceiptText,
  RefreshCw,
  ShoppingCart,
  TrendingUp,
} from "lucide-react";
import { StockAdjustModal } from "../../components/shared/StockAdjustModal";
import { useToast } from "../../components/shared/ToastProvider";
import { TopHeader } from "../../components/shared/TopHeader";
import { EmptyState } from "../../components/ui/EmptyState";
import {
  CategoryBreakdownChart,
  RevenueTrendChart,
} from "../../components/ui/MiniCharts";
import { SkeletonRows } from "../../components/ui/Skeleton";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { SummaryCard } from "../../components/ui/SummaryCard";
import {
  adjustProductStock,
  formatCurrency,
  formatDateTime,
  getDailyReport,
  getInventorySummary,
  getTransactions,
} from "../../lib/api";
import type {
  DailyReport,
  InventorySummary,
  Product,
  StockAdjustmentReason,
  StockOperation,
  Transaction,
} from "../../lib/types";

export default function DashboardPage() {
  const { showToast } = useToast();
  const [summary, setSummary] = useState<InventorySummary | null>(null);
  const [report, setReport] = useState<DailyReport | null>(null);
  const [recentTxs, setRecentTxs] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [restockTarget, setRestockTarget] = useState<Product | null>(null);
  const [restocking, setRestocking] = useState(false);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [summaryData, reportData, txData] = await Promise.all([
        getInventorySummary(),
        getDailyReport(),
        getTransactions(5),
      ]);
      setSummary(summaryData);
      setReport(reportData);
      setRecentTxs(txData);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load dashboard data."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const handleQuickRestock = async (
    productId: number,
    operation: StockOperation,
    quantity: number,
    reason?: StockAdjustmentReason,
    notes?: string
  ) => {
    setRestocking(true);
    try {
      await adjustProductStock(productId, {
        operation,
        quantity,
        reason,
        notes,
      });
      showToast(
        `Updated stock (${operation === "in" ? "+" : "−"}${quantity} units).`,
        "success"
      );
      await loadDashboard();
    } finally {
      setRestocking(false);
    }
  };

  const lowStockItems = report?.low_stock_products.slice(0, 6) ?? [];

  return (
    <div className="page-enter" style={{ display: "flex", flexDirection: "column", gap: "22px" }}>
      <TopHeader
        title="Store Dashboard"
        subtitle="Your live daily snapshot of sales, stock health, and recent customer bills."
        icon={LayoutDashboard}
        iconTone="emerald"
        actions={
          <>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => void loadDashboard()}
              disabled={loading}
            >
              <RefreshCw size={15} />
              {loading ? "Refreshing..." : "Refresh"}
            </button>
            <Link href="/billing" className="btn btn--secondary">
              <ShoppingCart size={15} />
              New Sale
            </Link>
            <Link href="/inventory" className="btn btn--primary">
              <Package size={15} />
              Manage Inventory
            </Link>
          </>
        }
      />

      {error ? (
        <div className="alert alert--error">
          <span>{error}</span>
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => void loadDashboard()}
          >
            Retry
          </button>
        </div>
      ) : null}

      <section className="summary-grid" aria-label="Store KPIs">
        <SummaryCard
          label="Today's Sales"
          value={report ? formatCurrency(report.today_revenue) : loading ? "..." : "₹0"}
          subtext={
            report
              ? `All-time total: ${formatCurrency(report.total_revenue)}`
              : undefined
          }
          icon={IndianRupee}
          tone="success"
        />
        <SummaryCard
          label="Bills Today"
          value={report ? report.today_transactions : loading ? "..." : "0"}
          subtext={
            report
              ? `${report.total_transactions} total · Avg ${formatCurrency(report.average_order_value)}`
              : undefined
          }
          icon={TrendingUp}
          tone="accent"
        />
        <SummaryCard
          label="Stock Value (Cost)"
          value={
            summary
              ? formatCurrency(summary.total_inventory_value)
              : loading
                ? "..."
                : "₹0"
          }
          subtext={
            summary
              ? `${summary.total_products} items · ${summary.total_stock_units} units`
              : undefined
          }
          icon={Package}
        />
        <SummaryCard
          label="Low Stock Alerts"
          value={summary ? summary.low_stock_count : loading ? "..." : "0"}
          subtext={
            summary
              ? `${summary.out_of_stock_count} out of stock`
              : "Items needing restock"
          }
          icon={AlertTriangle}
          tone={summary && summary.low_stock_count > 0 ? "warning" : "default"}
        />
      </section>

      <section className="two-col-grid" aria-label="Analytics charts">
        <div className="card">
          <div className="card-title-row">
            <h2>7-Day Sales Trend</h2>
            <Link href="/business-reports" className="btn btn--secondary btn--sm">
              Full Report
            </Link>
          </div>
          {loading && !report ? (
            <SkeletonRows count={3} />
          ) : report ? (
            <RevenueTrendChart points={report.daily_trend} />
          ) : (
            <EmptyState
              icon={TrendingUp}
              title="No sales data yet"
              description="Complete a bill in Billing & POS to see your 7-day sales chart."
            />
          )}
        </div>

        <div className="card">
          <div className="card-title-row">
            <h2>Stock Value by Category</h2>
            <Link href="/inventory" className="btn btn--secondary btn--sm">
              View Catalog
            </Link>
          </div>
          {loading && !summary ? (
            <SkeletonRows count={3} />
          ) : summary ? (
            <CategoryBreakdownChart items={summary.category_breakdown} />
          ) : (
            <EmptyState
              icon={Package}
              title="No categories found"
              description="Add products to Inventory to view category stock values."
            />
          )}
        </div>
      </section>

      <section className="two-col-grid" aria-label="Recent activity and alerts">
        <div className="card">
          <div className="card-title-row">
            <div>
              <h2>Recent Bills</h2>
              <p className="muted-text">Latest customer checkouts saved in your store.</p>
            </div>
            <Link href="/transactions" className="btn btn--secondary btn--sm">
              All Bills
            </Link>
          </div>

          {loading && recentTxs.length === 0 ? (
            <SkeletonRows count={3} />
          ) : recentTxs.length === 0 ? (
            <EmptyState
              icon={ReceiptText}
              tone="sky"
              title="No bills yet today"
              description="Create your first customer bill in Billing & POS."
              action={
                <Link href="/billing" className="btn btn--primary btn--sm">
                  <Plus size={14} />
                  Create First Bill
                </Link>
              }
            />
          ) : (
            <div className="dashboard-list">
              {recentTxs.map((tx) => (
                <div key={tx.id} className="dashboard-list-item">
                  <div>
                    <div className="product-cell-name">
                      Bill #{tx.id} · {tx.payment_method}
                    </div>
                    <div className="muted-text">
                      {tx.items.length} item{tx.items.length === 1 ? "" : "s"} ·{" "}
                      {formatDateTime(tx.created_at)}
                    </div>
                  </div>
                  <strong className="num-col">
                    {formatCurrency(tx.total)}
                  </strong>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-title-row">
            <div>
              <h2>Low Stock Attention</h2>
              <p className="muted-text">
                Items at or below your restock alert level.
              </p>
            </div>
            <Link href="/inventory" className="btn btn--secondary btn--sm">
              Open Inventory
            </Link>
          </div>

          {loading && !report ? (
            <SkeletonRows count={3} />
          ) : lowStockItems.length === 0 ? (
            <EmptyState
              icon={Package}
              tone="emerald"
              title="All stock levels look good"
              description="No products are currently below their low-stock threshold."
            />
          ) : (
            <div className="dashboard-list">
              {lowStockItems.map((item) => (
                <div key={item.id} className="dashboard-list-item">
                  <div>
                    <div className="product-cell-name">{item.name}</div>
                    <div className="muted-text">
                      {item.category} · {item.stock} left (min{" "}
                      {item.low_stock_threshold})
                    </div>
                  </div>
                  <div className="dashboard-list-right">
                    <StatusBadge
                      stock={item.stock}
                      lowStockThreshold={item.low_stock_threshold}
                    />
                    <button
                      type="button"
                      className="btn btn--sm btn--stock-in"
                      onClick={() => setRestockTarget(item)}
                    >
                      <Plus size={13} />
                      Restock
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <StockAdjustModal
        open={restockTarget !== null}
        product={restockTarget}
        initialOperation="in"
        submitting={restocking}
        onClose={() => setRestockTarget(null)}
        onSubmit={handleQuickRestock}
      />
    </div>
  );
}

"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { StockAdjustModal } from "../../components/shared/StockAdjustModal";
import { useToast } from "../../components/shared/ToastProvider";
import { TopHeader } from "../../components/shared/TopHeader";
import {
  CategoryBreakdownChart,
  RevenueTrendChart,
} from "../../components/ui/MiniCharts";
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
    quantity: number
  ) => {
    setRestocking(true);
    try {
      await adjustProductStock(productId, { operation, quantity });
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
    <>
      <TopHeader
        title="Dashboard"
        subtitle="Live database-driven overview of revenue, sales, and inventory health."
        actions={
          <>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => void loadDashboard()}
              disabled={loading}
            >
              {loading ? "Refreshing..." : "Refresh"}
            </button>
            <Link href="/billing" className="btn btn--secondary">
              New Sale
            </Link>
            <Link href="/inventory" className="btn btn--primary">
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
          label="Today's Revenue"
          value={report ? formatCurrency(report.today_revenue) : loading ? "..." : "₹0"}
          subtext={
            report
              ? `All-time revenue: ${formatCurrency(report.total_revenue)}`
              : undefined
          }
          tone="success"
        />
        <SummaryCard
          label="Sales Transactions"
          value={report ? report.today_transactions : loading ? "..." : "0"}
          subtext={
            report
              ? `${report.total_transactions} total · Avg ${formatCurrency(report.average_order_value)}`
              : undefined
          }
          tone="accent"
        />
        <SummaryCard
          label="Inventory Cost Value"
          value={
            summary
              ? formatCurrency(summary.total_inventory_value)
              : loading
                ? "..."
                : "₹0"
          }
          subtext={
            summary
              ? `${summary.total_products} products · ${summary.total_stock_units} units`
              : undefined
          }
        />
        <SummaryCard
          label="Low Stock Alerts"
          value={summary ? summary.low_stock_count : loading ? "..." : "0"}
          subtext={
            summary
              ? `${summary.out_of_stock_count} out of stock`
              : "Items at or below threshold"
          }
          tone={summary && summary.low_stock_count > 0 ? "warning" : "default"}
        />
      </section>

      <section className="two-col-grid" aria-label="Analytics charts">
        <div className="card">
          <div className="card-title-row">
            <h2>7-Day Revenue Trend</h2>
            <Link href="/reports" className="btn btn--secondary btn--sm">
              Full Report
            </Link>
          </div>
          {report ? (
            <RevenueTrendChart points={report.daily_trend} />
          ) : (
            <div className="table-empty">Loading sales chart...</div>
          )}
        </div>

        <div className="card">
          <div className="card-title-row">
            <h2>Inventory Value by Category</h2>
            <Link href="/inventory" className="btn btn--secondary btn--sm">
              View Catalog
            </Link>
          </div>
          {summary ? (
            <CategoryBreakdownChart items={summary.category_breakdown} />
          ) : (
            <div className="table-empty">Loading category breakdown...</div>
          )}
        </div>
      </section>

      <section className="two-col-grid" aria-label="Recent activity and alerts">
        <div className="card">
          <div className="card-title-row">
            <div>
              <h2>Recent Transactions</h2>
              <p className="muted-text">Latest completed bills saved in SQLite.</p>
            </div>
            <Link href="/transactions" className="btn btn--secondary btn--sm">
              All Transactions
            </Link>
          </div>

          {loading && recentTxs.length === 0 ? (
            <div className="table-empty">Loading transactions...</div>
          ) : recentTxs.length === 0 ? (
            <div className="table-empty">
              <p style={{ margin: "0 0 12px" }}>
                No transactions recorded yet.
              </p>
              <Link href="/billing" className="btn btn--primary btn--sm">
                Create First Sale
              </Link>
            </div>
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
              <h2>Low Stock Alerts</h2>
              <p className="muted-text">
                Products at or below their configured restock threshold.
              </p>
            </div>
            <Link href="/inventory" className="btn btn--secondary btn--sm">
              Open Inventory
            </Link>
          </div>

          {lowStockItems.length === 0 ? (
            <div className="table-empty">
              {loading
                ? "Checking stock levels..."
                : "All products are healthy and above their thresholds."}
            </div>
          ) : (
            <div className="dashboard-list">
              {lowStockItems.map((item) => (
                <div key={item.id} className="dashboard-list-item">
                  <div>
                    <div className="product-cell-name">{item.name}</div>
                    <div className="muted-text">
                      {item.category} · {item.stock} left (threshold{" "}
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
                      + Restock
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
    </>
  );
}

"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  IndianRupee,
  Package,
  ReceiptText,
  RefreshCw,
  TrendingUp,
} from "lucide-react";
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
  formatCurrency,
  getDailyReport,
  getInventorySummary,
} from "../../lib/api";
import type { DailyReport, InventorySummary } from "../../lib/types";

export default function ReportsPage() {
  const [report, setReport] = useState<DailyReport | null>(null);
  const [summary, setSummary] = useState<InventorySummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [reportData, summaryData] = await Promise.all([
        getDailyReport(),
        getInventorySummary(),
      ]);
      setReport(reportData);
      setSummary(summaryData);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load daily reports."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  return (
    <div className="page-enter" style={{ display: "flex", flexDirection: "column", gap: "22px" }}>
      <TopHeader
        title="Daily Summary"
        subtitle="Today's sales, best-selling products, and inventory status."
        icon={BarChart3}
        iconTone="emerald"
        actions={
          <>
            <Link href="/business-reports" className="btn btn--primary">
              Open Full Business Reports
            </Link>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => void loadReports()}
              disabled={loading}
            >
              <RefreshCw size={15} />
              {loading ? "Refreshing..." : "Refresh"}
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
            onClick={() => void loadReports()}
          >
            Retry
          </button>
        </div>
      ) : null}

      <section className="summary-grid">
        <SummaryCard
          label="Today's Sales"
          value={report ? formatCurrency(report.today_revenue) : "..."}
          subtext={report ? `${report.today_transactions} bills today` : undefined}
          icon={IndianRupee}
          tone="success"
        />
        <SummaryCard
          label="All-Time Revenue"
          value={report ? formatCurrency(report.total_revenue) : "..."}
          subtext={report ? `${report.total_transactions} total bills` : undefined}
          icon={TrendingUp}
          tone="accent"
        />
        <SummaryCard
          label="Average Bill Value"
          value={report ? formatCurrency(report.average_order_value) : "..."}
          icon={ReceiptText}
        />
        <SummaryCard
          label="Low Stock Items"
          value={report ? report.low_stock_products.length : "..."}
          icon={AlertTriangle}
          tone={
            report && report.low_stock_products.length > 0
              ? "warning"
              : "default"
          }
        />
      </section>

      <section className="two-col-grid">
        <div className="card">
          <div className="card-title-row">
            <h2>7-Day Sales Revenue</h2>
          </div>
          {loading && !report ? (
            <SkeletonRows count={3} />
          ) : report ? (
            <RevenueTrendChart points={report.daily_trend} />
          ) : (
            <EmptyState
              icon={BarChart3}
              title="No revenue chart data"
              description="Sales trend will appear here once transactions are recorded."
            />
          )}
        </div>

        <div className="card">
          <div className="card-title-row">
            <h2>Inventory Distribution</h2>
          </div>
          {loading && !summary ? (
            <SkeletonRows count={3} />
          ) : summary ? (
            <CategoryBreakdownChart items={summary.category_breakdown} />
          ) : (
            <EmptyState
              icon={Package}
              title="No category data"
              description="Add products to view category distribution."
            />
          )}
        </div>
      </section>

      <section className="two-col-grid">
        <div className="card">
          <div className="card-title-row">
            <h2>Best-Selling Products</h2>
            <Link href="/billing" className="btn btn--secondary btn--sm">
              Open Billing
            </Link>
          </div>
          {!report || report.best_sellers.length === 0 ? (
            <EmptyState
              icon={TrendingUp}
              tone="sky"
              title="No best sellers yet"
              description="Complete a sale in Billing & POS to rank your top products."
            />
          ) : (
            <div className="dashboard-list">
              {report.best_sellers.map((item) => (
                <div key={item.product_name} className="dashboard-list-item">
                  <div>
                    <div className="product-cell-name">{item.product_name}</div>
                    <div className="muted-text">
                      {item.quantity_sold} units sold
                    </div>
                  </div>
                  <strong>{formatCurrency(item.revenue)}</strong>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-title-row">
            <h2>Low-Stock Products</h2>
            <Link href="/inventory" className="btn btn--secondary btn--sm">
              Restock in Inventory
            </Link>
          </div>
          {!report || report.low_stock_products.length === 0 ? (
            <EmptyState
              icon={Package}
              tone="emerald"
              title="No low-stock items"
              description="All products are comfortably above their thresholds."
            />
          ) : (
            <div className="dashboard-list">
              {report.low_stock_products.map((item) => (
                <div key={item.id} className="dashboard-list-item">
                  <div>
                    <div className="product-cell-name">{item.name}</div>
                    <div className="muted-text">
                      {item.stock} remaining (min {item.low_stock_threshold})
                    </div>
                  </div>
                  <StatusBadge
                    stock={item.stock}
                    lowStockThreshold={item.low_stock_threshold}
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

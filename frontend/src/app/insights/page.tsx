"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Mic,
  Package,
  RefreshCw,
  ShoppingCart,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { TopHeader } from "../../components/shared/TopHeader";
import { EmptyState } from "../../components/ui/EmptyState";
import { SkeletonRows } from "../../components/ui/Skeleton";
import { SummaryCard } from "../../components/ui/SummaryCard";
import { formatCurrency, getBusinessReport } from "../../lib/api";
import type { BusinessReport, ReportPeriod } from "../../lib/types";

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export default function InsightsPage() {
  const [period, setPeriod] = useState<ReportPeriod>("weekly");
  const [report, setReport] = useState<BusinessReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadInsights = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getBusinessReport(period, todayIso(), 15);
      setReport(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load AI insights."
      );
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    void loadInsights();
  }, [loadInsights]);

  const sales = report?.sales_summary;
  const inv = report?.inventory_health;

  return (
    <div className="page-enter" style={{ display: "flex", flexDirection: "column", gap: "22px" }}>
      <TopHeader
        title="AI Store Insights"
        subtitle="Smart recommendations generated from your real sales, margins, stock alerts, and CCTV traffic."
        icon={Sparkles}
        iconTone="violet"
        actions={
          <>
            <select
              className="select"
              style={{ width: "auto" }}
              value={period}
              onChange={(e) => setPeriod(e.target.value as ReportPeriod)}
              aria-label="Insights period"
            >
              <option value="daily">Today</option>
              <option value="weekly">Last 7 Days</option>
              <option value="monthly">Last 30 Days</option>
            </select>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => void loadInsights()}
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
            onClick={() => void loadInsights()}
          >
            Retry
          </button>
        </div>
      ) : null}

      <section className="summary-grid">
        <SummaryCard
          label="Gross Profit"
          value={sales ? formatCurrency(sales.gross_profit) : "..."}
          subtext={sales ? `${sales.profit_margin_pct}% margin` : undefined}
          icon={TrendingUp}
          tone="success"
        />
        <SummaryCard
          label="Items Needing Restock"
          value={inv ? inv.low_stock_count : "..."}
          subtext={inv ? `${inv.out_of_stock_count} out of stock` : undefined}
          icon={AlertTriangle}
          tone={inv && inv.low_stock_count > 0 ? "warning" : "default"}
        />
        <SummaryCard
          label="Active Products"
          value={inv ? inv.total_products : "..."}
          subtext={inv ? `${inv.total_stock_units} units in store` : undefined}
          icon={Package}
          tone="accent"
        />
        <SummaryCard
          label="Insights Generated"
          value={report ? report.ai_feedback.length : "..."}
          subtext="Based on live SQLite records"
          icon={Sparkles}
        />
      </section>

      <section className="card">
        <div className="card-title-row">
          <h2>Actionable Store Recommendations</h2>
          <Link href="/business-reports" className="btn btn--secondary btn--sm">
            Open Full Business Report
          </Link>
        </div>

        {loading && !report ? (
          <SkeletonRows count={4} />
        ) : !report || report.ai_feedback.length === 0 ? (
          <EmptyState
            icon={Sparkles}
            tone="violet"
            title="No insights available yet"
            description="Add products or record sales in Billing & POS to see AI recommendations."
          />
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

      <section className="card">
        <div className="card-title-row">
          <div>
            <h2>Voice Billing Assistant Tips</h2>
            <p className="muted-text">
              Speed up counter checkouts using natural speech in Billing & POS.
            </p>
          </div>
          <Link href="/billing" className="btn btn--primary btn--sm">
            <ShoppingCart size={14} />
            Open Billing & POS
          </Link>
        </div>
        <div className="dashboard-list">
          <div className="dashboard-list-item">
            <span style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
              <Mic size={15} className="text-success" />
              &ldquo;Add 2 chocolates&rdquo;
            </span>
            <span className="muted-text">Finds matching chocolates to pick or adds directly</span>
          </div>
          <div className="dashboard-list-item">
            <span style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
              <Mic size={15} className="text-success" />
              &ldquo;Give me 3 water&rdquo;
            </span>
            <span className="muted-text">Adds 3 units of Mineral Water to the bill</span>
          </div>
          <div className="dashboard-list-item">
            <span style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
              <Mic size={15} className="text-success" />
              &ldquo;Remove 1 chips&rdquo;
            </span>
            <span className="muted-text">Reduces item quantity from the current bill</span>
          </div>
        </div>
      </section>
    </div>
  );
}

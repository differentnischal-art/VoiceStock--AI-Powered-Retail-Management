"use client";

import { formatCurrency } from "../../lib/api";
import type {
  CategoryBreakdownItem,
  DailySalesPoint,
  HourlyComparisonPoint,
  HourlySalesPoint,
  TimeBucketSalesPoint,
} from "../../lib/types";

export function RevenueTrendChart({ points }: { points: DailySalesPoint[] }) {
  const maxRevenue = Math.max(...points.map((p) => p.revenue), 0);
  const hasAnySales = maxRevenue > 0;

  return (
    <div className="chart-wrap">
      {!hasAnySales ? (
        <div className="chart-empty-note">
          No completed sales recorded in the last 7 days yet. Complete a sale in
          Billing to see real daily revenue bars here.
        </div>
      ) : null}

      <div className="bar-chart" role="img" aria-label="7-day revenue trend">
        {points.map((pt) => {
          const heightPct =
            maxRevenue > 0 ? Math.max((pt.revenue / maxRevenue) * 100, pt.revenue > 0 ? 8 : 0) : 0;
          return (
            <div key={pt.date} className="bar-col">
              <div className="bar-value-label">
                {pt.revenue > 0 ? formatCurrency(pt.revenue) : "₹0"}
              </div>
              <div className="bar-track">
                <div
                  className="bar-fill"
                  style={{ height: `${heightPct}%` }}
                  title={`${pt.label}: ${formatCurrency(pt.revenue)} (${pt.transactions} tx)`}
                />
              </div>
              <div className="bar-day-label">{pt.label}</div>
              <div className="bar-tx-label">{pt.transactions} tx</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function CategoryBreakdownChart({
  items,
}: {
  items: CategoryBreakdownItem[];
}) {
  if (items.length === 0) {
    return (
      <div className="chart-empty-note">
        No category inventory data available yet.
      </div>
    );
  }

  const maxValue = Math.max(...items.map((item) => item.inventory_value), 1);

  return (
    <div className="category-chart">
      {items.map((item) => {
        const widthPct = Math.max((item.inventory_value / maxValue) * 100, 4);
        return (
          <div key={item.category} className="category-bar-row">
            <div className="category-bar-meta">
              <span className="category-bar-name">{item.category}</span>
              <span className="muted-text">
                {item.product_count} items · {item.stock_units} units ·{" "}
                <strong>{formatCurrency(item.inventory_value)}</strong>
              </span>
            </div>
            <div className="category-bar-track">
              <div
                className="category-bar-fill"
                style={{ width: `${widthPct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function HourlyComparisonChart({
  points,
}: {
  points: HourlyComparisonPoint[];
}) {
  const activePoints = points.filter(
    (p) => p.visitors > 0 || p.transactions > 0 || (p.hour >= 8 && p.hour <= 22)
  );
  const maxCount = Math.max(
    ...activePoints.map((p) => Math.max(p.visitors, p.transactions)),
    0
  );

  if (maxCount === 0) {
    return (
      <div className="chart-empty-note">
        No hourly visitor or transaction activity recorded for the selected date.
      </div>
    );
  }

  return (
    <div className="chart-wrap">
      <div className="legend-row">
        <span className="legend-item">
          <span className="legend-swatch legend-swatch--visitors" />
          Visitors
        </span>
        <span className="legend-item">
          <span className="legend-swatch legend-swatch--tx" />
          Transactions
        </span>
      </div>
      <div
        className="hourly-chart"
        role="img"
        aria-label="Hourly visitor and transaction activity"
      >
        {activePoints.map((pt) => {
          const vPct = Math.round((pt.visitors / maxCount) * 100);
          const tPct = Math.round((pt.transactions / maxCount) * 100);
          return (
            <div key={pt.hour} className="hourly-col">
              <div className="hourly-bars">
                <div
                  className="hourly-bar hourly-bar--visitors"
                  style={{ height: `${Math.max(vPct, pt.visitors > 0 ? 10 : 0)}%` }}
                  title={`${pt.label}: ${pt.visitors} visitor(s)`}
                />
                <div
                  className="hourly-bar hourly-bar--tx"
                  style={{ height: `${Math.max(tPct, pt.transactions > 0 ? 10 : 0)}%` }}
                  title={`${pt.label}: ${pt.transactions} transaction(s)`}
                />
              </div>
              <div className="bar-day-label">{pt.label.slice(0, 2)}h</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function ProfitVsRevenueChart({
  points,
}: {
  points: TimeBucketSalesPoint[];
}) {
  const displayPoints = points.slice(-14);
  const maxVal = Math.max(
    ...displayPoints.map((p) => Math.max(p.revenue, p.gross_profit, 0)),
    0
  );

  if (maxVal === 0) {
    return (
      <div className="chart-empty-note">
        No sales revenue or profit recorded in this period yet.
      </div>
    );
  }

  return (
    <div className="chart-wrap">
      <div className="legend-row">
        <span className="legend-item">
          <span className="legend-swatch legend-swatch--visitors" />
          Revenue
        </span>
        <span className="legend-item">
          <span className="legend-swatch legend-swatch--tx" />
          Gross Profit
        </span>
      </div>
      <div className="hourly-chart" role="img" aria-label="Revenue vs Gross Profit">
        {displayPoints.map((pt) => {
          const rPct = Math.round((pt.revenue / maxVal) * 100);
          const pPct = Math.round((Math.max(0, pt.gross_profit) / maxVal) * 100);
          return (
            <div key={pt.date} className="hourly-col" style={{ minWidth: "38px" }}>
              <div className="hourly-bars">
                <div
                  className="hourly-bar hourly-bar--visitors"
                  style={{ height: `${Math.max(rPct, pt.revenue > 0 ? 8 : 0)}%` }}
                  title={`${pt.label}: Revenue ${formatCurrency(pt.revenue)}`}
                />
                <div
                  className="hourly-bar hourly-bar--tx"
                  style={{
                    height: `${Math.max(pPct, pt.gross_profit > 0 ? 8 : 0)}%`,
                  }}
                  title={`${pt.label}: Profit ${formatCurrency(pt.gross_profit)}`}
                />
              </div>
              <div className="bar-day-label">{pt.label}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function HourlySalesChart({ points }: { points: HourlySalesPoint[] }) {
  const active = points.filter(
    (p) => p.revenue > 0 || (p.hour >= 8 && p.hour <= 22)
  );
  const maxRev = Math.max(...active.map((p) => p.revenue), 0);

  if (maxRev === 0) {
    return (
      <div className="chart-empty-note">
        No hourly sales activity recorded for the selected period.
      </div>
    );
  }

  return (
    <div className="hourly-chart" role="img" aria-label="Hourly sales trend">
      {active.map((pt) => {
        const pct = Math.round((pt.revenue / maxRev) * 100);
        return (
          <div key={pt.hour} className="hourly-col">
            <div className="hourly-bars">
              <div
                className="hourly-bar hourly-bar--tx"
                style={{ height: `${Math.max(pct, pt.revenue > 0 ? 10 : 0)}%` }}
                title={`${pt.label}: ${formatCurrency(pt.revenue)} (${pt.transactions} bills)`}
              />
            </div>
            <div className="bar-day-label">{pt.label.slice(0, 2)}h</div>
          </div>
        );
      })}
    </div>
  );
}

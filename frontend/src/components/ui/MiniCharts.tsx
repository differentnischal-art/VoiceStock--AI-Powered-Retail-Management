"use client";

import { formatCurrency } from "../../lib/api";
import type { CategoryBreakdownItem, DailySalesPoint } from "../../lib/types";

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

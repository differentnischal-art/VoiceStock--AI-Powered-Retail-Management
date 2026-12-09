"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { TopHeader } from "../../components/shared/TopHeader";
import { SummaryCard } from "../../components/ui/SummaryCard";
import {
  formatCurrency,
  formatDateTime,
  getTransactions,
} from "../../lib/api";
import type { Transaction } from "../../lib/types";

export default function TransactionsPage() {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadTransactions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getTransactions();
      setTransactions(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load transactions."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTransactions();
  }, [loadTransactions]);

  const totalRevenue = transactions.reduce((sum, tx) => sum + tx.total, 0);
  const totalItemsSold = transactions.reduce(
    (sum, tx) => sum + tx.items.reduce((s, item) => s + item.quantity, 0),
    0
  );

  return (
    <>
      <TopHeader
        title="Transactions"
        subtitle="Persisted billing history recorded in the retail database."
        actions={
          <>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => void loadTransactions()}
              disabled={loading}
            >
              {loading ? "Refreshing..." : "Refresh"}
            </button>
            <Link href="/billing" className="btn btn--primary">
              + New Sale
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
            onClick={() => void loadTransactions()}
          >
            Retry
          </button>
        </div>
      ) : null}

      <section className="grid">
        <SummaryCard
          label="Total Transactions"
          value={transactions.length}
          tone="accent"
        />
        <SummaryCard
          label="Total Revenue"
          value={formatCurrency(totalRevenue)}
          tone="success"
        />
        <SummaryCard label="Total Units Sold" value={totalItemsSold} />
      </section>

      <section className="card table-card">
        <div className="table-header-bar">
          <h2>Completed Bills ({transactions.length})</h2>
          <span className="muted-text">Ordered newest first.</span>
        </div>

        <div className="table-scroll">
          {loading && transactions.length === 0 ? (
            <div className="table-empty">Loading transactions...</div>
          ) : transactions.length === 0 ? (
            <div className="table-empty">
              <p style={{ margin: "0 0 12px" }}>
                No transactions have been completed yet.
              </p>
              <Link href="/billing" className="btn btn--primary btn--sm">
                Go to Billing
              </Link>
            </div>
          ) : (
            <table className="inventory-table">
              <thead>
                <tr>
                  <th>Bill ID</th>
                  <th>Date & Time</th>
                  <th>Payment</th>
                  <th>Items</th>
                  <th className="num-col">Total</th>
                </tr>
              </thead>
              <tbody>
                {transactions.map((tx) => (
                  <tr key={tx.id}>
                    <td>
                      <strong>#{tx.id}</strong>
                    </td>
                    <td>{formatDateTime(tx.created_at)}</td>
                    <td>
                      <span className="category-pill">{tx.payment_method}</span>
                    </td>
                    <td>
                      {tx.items
                        .map((i) => `${i.product_name} × ${i.quantity}`)
                        .join(", ")}
                    </td>
                    <td className="num-col">
                      <strong>{formatCurrency(tx.total)}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </>
  );
}

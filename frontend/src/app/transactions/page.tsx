"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  IndianRupee,
  Package,
  Plus,
  ReceiptText,
  RefreshCw,
} from "lucide-react";
import { TopHeader } from "../../components/shared/TopHeader";
import { EmptyState } from "../../components/ui/EmptyState";
import { SkeletonRows } from "../../components/ui/Skeleton";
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
    <div className="page-enter" style={{ display: "flex", flexDirection: "column", gap: "22px" }}>
      <TopHeader
        title="Transaction History"
        subtitle="Every completed customer bill saved in your store database."
        icon={ReceiptText}
        iconTone="sky"
        actions={
          <>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => void loadTransactions()}
              disabled={loading}
            >
              <RefreshCw size={15} />
              {loading ? "Refreshing..." : "Refresh"}
            </button>
            <Link href="/billing" className="btn btn--primary">
              <Plus size={15} />
              New Sale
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
          label="Total Bills"
          value={transactions.length}
          icon={ReceiptText}
          tone="accent"
        />
        <SummaryCard
          label="Total Sales Revenue"
          value={formatCurrency(totalRevenue)}
          icon={IndianRupee}
          tone="success"
        />
        <SummaryCard
          label="Total Units Sold"
          value={totalItemsSold}
          icon={Package}
        />
      </section>

      <section className="card table-card">
        <div className="table-header-bar">
          <h2>Completed Bills ({transactions.length})</h2>
          <span className="muted-text">Newest bills appear first.</span>
        </div>

        <div className="table-scroll">
          {loading && transactions.length === 0 ? (
            <SkeletonRows count={4} />
          ) : transactions.length === 0 ? (
            <EmptyState
              icon={ReceiptText}
              tone="sky"
              title="No transactions recorded yet"
              description="Complete a checkout in Billing & POS to see your transaction history here."
              action={
                <Link href="/billing" className="btn btn--primary btn--sm">
                  <Plus size={14} />
                  Go to Billing
                </Link>
              }
            />
          ) : (
            <table className="inventory-table">
              <thead>
                <tr>
                  <th>Bill ID</th>
                  <th>Date & Time</th>
                  <th>Payment</th>
                  <th>Items Purchased</th>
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
    </div>
  );
}

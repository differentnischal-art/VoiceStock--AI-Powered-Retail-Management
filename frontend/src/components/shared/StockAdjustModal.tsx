"use client";

import React, { useEffect, useState } from "react";
import type {
  Product,
  StockAdjustmentReason,
  StockOperation,
} from "../../lib/types";

interface StockAdjustModalProps {
  open: boolean;
  product: Product | null;
  initialOperation: StockOperation;
  submitting: boolean;
  onClose: () => void;
  onSubmit: (
    productId: number,
    operation: StockOperation,
    quantity: number,
    reason?: StockAdjustmentReason,
    notes?: string
  ) => Promise<void>;
}

export function StockAdjustModal({
  open,
  product,
  initialOperation,
  submitting,
  onClose,
  onSubmit,
}: StockAdjustModalProps) {
  const [operation, setOperation] = useState<StockOperation>(initialOperation);
  const [quantity, setQuantity] = useState("1");
  const [reason, setReason] = useState<StockAdjustmentReason>("adjustment");
  const [notes, setNotes] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setOperation(initialOperation);
    setQuantity("1");
    setReason(initialOperation === "in" ? "restock" : "adjustment");
    setNotes("");
    setFormError(null);
  }, [open, initialOperation, product]);

  if (!open || !product) return null;

  const parsedQty = Number(quantity);
  const isValidInt = Number.isInteger(parsedQty) && parsedQty > 0;
  const projectedStock = isValidInt
    ? operation === "in"
      ? product.stock + parsedQty
      : product.stock - parsedQty
    : product.stock;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!isValidInt) {
      setFormError("Please enter a whole quantity greater than 0.");
      return;
    }

    if (operation === "out" && parsedQty > product.stock) {
      setFormError(
        `Cannot remove ${parsedQty} units. Only ${product.stock} units available.`
      );
      return;
    }

    try {
      await onSubmit(
        product.id,
        operation,
        parsedQty,
        reason,
        notes.trim() || undefined
      );
      onClose();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Failed to update stock."
      );
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-card modal-card--compact">
        <div className="modal-header">
          <div>
            <h2>Adjust Stock</h2>
            <p className="muted-text">
              {product.name} · {product.category}
            </p>
          </div>
          <button
            type="button"
            className="btn btn--ghost"
            onClick={onClose}
            aria-label="Close modal"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-form">
          {formError ? <div className="alert alert--error">{formError}</div> : null}

          <div className="stock-stats-row">
            <div>
              <span className="muted-text">Current Stock</span>
              <strong>{product.stock} units</strong>
            </div>
            <div>
              <span className="muted-text">Low Threshold</span>
              <strong>{product.low_stock_threshold} units</strong>
            </div>
            <div>
              <span className="muted-text">After Update</span>
              <strong className={projectedStock < 0 ? "text-danger" : ""}>
                {projectedStock} units
              </strong>
            </div>
          </div>

          <div className="segmented-control">
            <button
              type="button"
              className={
                operation === "in"
                  ? "segmented-btn segmented-btn--in-active"
                  : "segmented-btn"
              }
              onClick={() => {
                setOperation("in");
                setFormError(null);
              }}
            >
              + Stock In (Restock)
            </button>
            <button
              type="button"
              className={
                operation === "out"
                  ? "segmented-btn segmented-btn--out-active"
                  : "segmented-btn"
              }
              onClick={() => {
                setOperation("out");
                setFormError(null);
              }}
            >
              − Stock Out (Deduct)
            </button>
          </div>

          <label className="form-field">
            <span>Quantity (units) *</span>
            <input
              type="number"
              step="1"
              min="1"
              value={quantity}
              onChange={(e) => {
                setQuantity(e.target.value);
                setFormError(null);
              }}
              required
            />
          </label>

          <div className="preset-row">
            {[1, 5, 10, 25].map((preset) => (
              <button
                key={preset}
                type="button"
                className="btn btn--chip"
                onClick={() => setQuantity(String(preset))}
              >
                {preset}
              </button>
            ))}
          </div>

          <div className="form-grid">
            <label className="form-field">
              <span>Reason</span>
              <select
                className="select"
                value={reason}
                onChange={(e) =>
                  setReason(e.target.value as StockAdjustmentReason)
                }
              >
                {operation === "in" ? (
                  <>
                    <option value="restock">Restock</option>
                    <option value="adjustment">Adjustment</option>
                  </>
                ) : (
                  <>
                    <option value="adjustment">Manual Adjustment</option>
                    <option value="damaged">Damaged (Loss)</option>
                    <option value="expired">Expired (Loss)</option>
                    <option value="shrinkage">Shrinkage (Loss)</option>
                  </>
                )}
              </select>
            </label>

            <label className="form-field">
              <span>Notes (Optional)</span>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g., Torn pack"
              />
            </label>
          </div>

          <div className="modal-actions">
            <button
              type="button"
              className="btn btn--secondary"
              onClick={onClose}
              disabled={submitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              className={
                operation === "in" ? "btn btn--primary" : "btn btn--danger"
              }
              disabled={submitting}
            >
              {submitting
                ? "Updating..."
                : operation === "in"
                  ? "Confirm Stock In"
                  : "Confirm Stock Out"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

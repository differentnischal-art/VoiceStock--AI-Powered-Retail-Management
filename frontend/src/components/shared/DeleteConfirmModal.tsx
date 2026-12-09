"use client";

import type { Product } from "../../lib/types";

interface DeleteConfirmModalProps {
  open: boolean;
  product: Product | null;
  submitting: boolean;
  onClose: () => void;
  onConfirm: (productId: number) => Promise<void>;
}

export function DeleteConfirmModal({
  open,
  product,
  submitting,
  onClose,
  onConfirm,
}: DeleteConfirmModalProps) {
  if (!open || !product) return null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-card modal-card--compact">
        <div className="modal-header">
          <div>
            <h2>Delete Product</h2>
            <p className="muted-text">This action removes the product from inventory.</p>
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

        <p className="confirm-copy">
          Are you sure you want to delete <strong>{product.name}</strong> (
          {product.stock} units currently in stock)?
        </p>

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
            type="button"
            className="btn btn--danger"
            disabled={submitting}
            onClick={() => void onConfirm(product.id).then(onClose)}
          >
            {submitting ? "Deleting..." : "Delete Product"}
          </button>
        </div>
      </div>
    </div>
  );
}

"use client";

import React, { useEffect, useState } from "react";
import { formatCurrency } from "../../lib/api";
import type { Product, ProductPayload } from "../../lib/types";

const DEFAULT_CATEGORIES = [
  "Chocolates",
  "Beverages",
  "Snacks",
  "Groceries",
  "Stationery",
  "General Store",
];

interface ProductFormModalProps {
  open: boolean;
  product: Product | null;
  categories: string[];
  submitting: boolean;
  onClose: () => void;
  onSubmit: (payload: ProductPayload, productId?: number) => Promise<void>;
}

export function ProductFormModal({
  open,
  product,
  categories,
  submitting,
  onClose,
  onSubmit,
}: ProductFormModalProps) {
  const [name, setName] = useState("");
  const [category, setCategory] = useState("Chocolates");
  const [barcode, setBarcode] = useState("");
  const [purchasePrice, setPurchasePrice] = useState("");
  const [sellingPrice, setSellingPrice] = useState("");
  const [stock, setStock] = useState("0");
  const [lowStockThreshold, setLowStockThreshold] = useState("5");
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    if (product) {
      setName(product.name);
      setCategory(product.category);
      setBarcode(product.barcode ?? "");
      setPurchasePrice(String(product.purchase_price));
      setSellingPrice(String(product.selling_price));
      setStock(String(product.stock));
      setLowStockThreshold(String(product.low_stock_threshold));
    } else {
      setName("");
      setCategory(categories[0] || "Chocolates");
      setBarcode("");
      setPurchasePrice("");
      setSellingPrice("");
      setStock("0");
      setLowStockThreshold("5");
    }
  }, [open, product, categories]);

  if (!open) return null;

  const mergedCategories = Array.from(
    new Set([...DEFAULT_CATEGORIES, ...categories])
  ).sort();

  const parsedPurchase = Number(purchasePrice);
  const parsedSelling = Number(sellingPrice);
  const marginValue =
    Number.isFinite(parsedPurchase) &&
    Number.isFinite(parsedSelling) &&
    purchasePrice !== "" &&
    sellingPrice !== ""
      ? parsedSelling - parsedPurchase
      : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedName = name.trim();
    const trimmedCategory = category.trim();
    const pPrice = Number(purchasePrice);
    const sPrice = Number(sellingPrice);
    const qty = Number(stock);
    const threshold = Number(lowStockThreshold);

    if (!trimmedName) {
      setFormError("Product name is required.");
      return;
    }
    if (!trimmedCategory) {
      setFormError("Category is required.");
      return;
    }
    if (!Number.isFinite(pPrice) || pPrice < 0) {
      setFormError("Purchase price must be 0 or greater.");
      return;
    }
    if (!Number.isFinite(sPrice) || sPrice < 0) {
      setFormError("Selling price must be 0 or greater.");
      return;
    }
    if (!Number.isInteger(qty) || qty < 0) {
      setFormError("Available quantity must be a whole number (0 or greater).");
      return;
    }
    if (!Number.isInteger(threshold) || threshold < 0) {
      setFormError("Low-stock threshold must be a whole number (0 or greater).");
      return;
    }

    try {
      await onSubmit(
        {
          name: trimmedName,
          category: trimmedCategory,
          barcode: barcode.trim() || null,
          purchase_price: pPrice,
          selling_price: sPrice,
          stock: qty,
          low_stock_threshold: threshold,
        },
        product?.id
      );
      onClose();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Unable to save product."
      );
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-card">
        <div className="modal-header">
          <div>
            <h2>{product ? "Edit Product" : "Add New Product"}</h2>
            <p className="muted-text">
              {product
                ? "Update pricing, category, stock or alert threshold."
                : "Add a new retail item to your persistent inventory."}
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

          <div className="form-grid">
            <label className="form-field form-field--full">
              <span>Product Name *</span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Dairy Milk Silk 60g"
                required
              />
            </label>

            <label className="form-field">
              <span>Category *</span>
              <input
                type="text"
                list="inventory-category-options"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Select or enter category"
                required
              />
              <datalist id="inventory-category-options">
                {mergedCategories.map((cat) => (
                  <option key={cat} value={cat} />
                ))}
              </datalist>
            </label>

            <label className="form-field">
              <span>Barcode (Optional)</span>
              <input
                type="text"
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                placeholder="e.g., 890123400101"
              />
            </label>

            <label className="form-field">
              <span>Purchase Price (₹) *</span>
              <input
                type="number"
                step="0.01"
                min="0"
                value={purchasePrice}
                onChange={(e) => setPurchasePrice(e.target.value)}
                placeholder="0.00"
                required
              />
            </label>

            <label className="form-field">
              <span>Selling Price (₹) *</span>
              <input
                type="number"
                step="0.01"
                min="0"
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value)}
                placeholder="0.00"
                required
              />
            </label>

            <label className="form-field">
              <span>Available Quantity *</span>
              <input
                type="number"
                step="1"
                min="0"
                value={stock}
                onChange={(e) => setStock(e.target.value)}
                required
              />
            </label>

            <label className="form-field">
              <span>Low-Stock Threshold *</span>
              <input
                type="number"
                step="1"
                min="0"
                value={lowStockThreshold}
                onChange={(e) => setLowStockThreshold(e.target.value)}
                required
              />
            </label>
          </div>

          {marginValue !== null ? (
            <div className="margin-preview">
              Unit Margin:{" "}
              <strong className={marginValue < 0 ? "text-danger" : "text-success"}>
                {formatCurrency(marginValue)}
              </strong>
              {parsedPurchase > 0 ? (
                <span className="muted-text">
                  {" "}
                  ({((marginValue / parsedPurchase) * 100).toFixed(1)}% markup)
                </span>
              ) : null}
            </div>
          ) : null}

          <div className="modal-actions">
            <button
              type="button"
              className="btn btn--secondary"
              onClick={onClose}
              disabled={submitting}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn--primary" disabled={submitting}>
              {submitting
                ? "Saving..."
                : product
                  ? "Save Changes"
                  : "Add Product"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

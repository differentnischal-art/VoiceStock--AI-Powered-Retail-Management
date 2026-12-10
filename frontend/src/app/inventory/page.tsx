"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  Boxes,
  IndianRupee,
  Minus,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";
import { DeleteConfirmModal } from "../../components/shared/DeleteConfirmModal";
import { ProductFormModal } from "../../components/shared/ProductFormModal";
import { StockAdjustModal } from "../../components/shared/StockAdjustModal";
import { useToast } from "../../components/shared/ToastProvider";
import { TopHeader } from "../../components/shared/TopHeader";
import { EmptyState } from "../../components/ui/EmptyState";
import { SkeletonRows } from "../../components/ui/Skeleton";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { SummaryCard } from "../../components/ui/SummaryCard";
import { useInventory } from "../../hooks/useInventory";
import { formatCurrency } from "../../lib/api";
import type {
  Product,
  ProductPayload,
  StockAdjustmentReason,
  StockOperation,
} from "../../lib/types";

export default function InventoryPage() {
  const {
    products,
    summary,
    search,
    setSearch,
    category,
    setCategory,
    lowStockOnly,
    setLowStockOnly,
    loading,
    mutating,
    error,
    setError,
    refresh,
    addProduct,
    editProduct,
    removeProduct,
    adjustStock,
  } = useInventory();

  const { showToast } = useToast();
  const [formOpen, setFormOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [stockProduct, setStockProduct] = useState<Product | null>(null);
  const [stockOperation, setStockOperation] = useState<StockOperation>("in");
  const [deletingProduct, setDeletingProduct] = useState<Product | null>(null);

  const openAddModal = () => {
    setEditingProduct(null);
    setFormOpen(true);
  };

  const openEditModal = (product: Product) => {
    setEditingProduct(product);
    setFormOpen(true);
  };

  const openStockModal = (product: Product, operation: StockOperation) => {
    setStockProduct(product);
    setStockOperation(operation);
  };

  const handleSaveProduct = async (
    payload: ProductPayload,
    productId?: number
  ) => {
    if (productId !== undefined) {
      await editProduct(productId, payload);
      showToast(`Updated "${payload.name}" successfully.`, "success");
    } else {
      await addProduct(payload);
      showToast(`Added "${payload.name}" to inventory.`, "success");
    }
  };

  const handleStockAdjust = async (
    productId: number,
    operation: StockOperation,
    quantity: number,
    reason?: StockAdjustmentReason,
    notes?: string
  ) => {
    await adjustStock(productId, { operation, quantity, reason, notes });
    showToast(
      `Stock ${operation === "in" ? "increased" : "reduced"} by ${quantity} units.`,
      "success"
    );
  };

  const handleDeleteConfirm = async (productId: number) => {
    const name = deletingProduct?.name ?? "product";
    await removeProduct(productId);
    showToast(`Deleted "${name}" from inventory.`, "success");
  };

  const categories = summary?.categories ?? [];

  return (
    <div className="page-enter" style={{ display: "flex", flexDirection: "column", gap: "22px" }}>
      <TopHeader
        title="Inventory Management"
        subtitle="Manage your store items, prices, stock quantities, and low-stock alerts."
        icon={Package}
        iconTone="emerald"
        actions={
          <>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => void refresh()}
              disabled={loading || mutating}
            >
              <RefreshCw size={15} />
              {loading ? "Refreshing..." : "Refresh"}
            </button>
            <button
              type="button"
              className="btn btn--primary"
              onClick={openAddModal}
            >
              <Plus size={16} />
              Add Product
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
            onClick={() => setError(null)}
          >
            Dismiss
          </button>
        </div>
      ) : null}

      <section className="summary-grid" aria-label="Inventory summary">
        <SummaryCard
          label="Total Products"
          value={summary ? summary.total_products : "—"}
          subtext={
            summary
              ? `Across ${summary.categories.length} categories`
              : "Loading catalog..."
          }
          icon={Package}
          tone="accent"
        />
        <SummaryCard
          label="Total Stock Units"
          value={summary ? summary.total_stock_units : "—"}
          subtext={
            summary
              ? `${summary.out_of_stock_count} out of stock`
              : "Loading stock..."
          }
          icon={Boxes}
          tone="success"
        />
        <SummaryCard
          label="Inventory Value (Cost)"
          value={summary ? formatCurrency(summary.total_inventory_value) : "—"}
          subtext={
            summary
              ? `Retail value: ${formatCurrency(summary.potential_retail_value)}`
              : "Calculating value..."
          }
          icon={IndianRupee}
          tone="default"
        />
        <SummaryCard
          label="Low Stock Alerts"
          value={summary ? summary.low_stock_count : "—"}
          subtext={
            lowStockOnly
              ? "Showing low-stock items (click to show all)"
              : "Click to filter low-stock items"
          }
          icon={AlertTriangle}
          tone={summary && summary.low_stock_count > 0 ? "warning" : "default"}
          active={lowStockOnly}
          onClick={() => setLowStockOnly((prev) => !prev)}
        />
      </section>

      <section className="card toolbar-card" aria-label="Search and filter">
        <div className="toolbar">
          <div className="search-input-wrap">
            <Search size={16} className="search-icon-inline" />
            <input
              type="search"
              className="input input--with-icon"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by product name, category, or barcode..."
              aria-label="Search products"
            />
          </div>

          <div className="category-select-wrap">
            <select
              className="select"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              aria-label="Filter by category"
            >
              <option value="all">All Categories</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <label
            className={
              lowStockOnly
                ? "filter-toggle filter-toggle--active"
                : "filter-toggle"
            }
          >
            <input
              type="checkbox"
              checked={lowStockOnly}
              onChange={(e) => setLowStockOnly(e.target.checked)}
            />
            Low Stock Only
          </label>

          {search || category !== "all" || lowStockOnly ? (
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => {
                setSearch("");
                setCategory("all");
                setLowStockOnly(false);
              }}
            >
              Clear Filters
            </button>
          ) : null}
        </div>
      </section>

      <section className="card table-card" aria-label="Product catalog table">
        <div className="table-header-bar">
          <h2>Products ({products.length})</h2>
          <span className="muted-text">
            Items at or below their restock threshold are highlighted.
          </span>
        </div>

        <div className="table-scroll">
          {loading && products.length === 0 ? (
            <SkeletonRows count={5} />
          ) : products.length === 0 ? (
            <EmptyState
              icon={Package}
              tone="amber"
              title="No matching products"
              description="Try clearing your search or category filter, or add a new product."
              action={
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  onClick={openAddModal}
                >
                  <Plus size={14} />
                  Add Product
                </button>
              }
            />
          ) : (
            <table className="inventory-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Category</th>
                  <th className="num-col">Purchase Price</th>
                  <th className="num-col">Selling Price</th>
                  <th className="num-col">In Stock</th>
                  <th className="num-col">Min Alert</th>
                  <th>Status</th>
                  <th className="num-col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {products.map((product) => (
                  <tr
                    key={product.id}
                    className={product.is_low_stock ? "row--low-stock" : undefined}
                  >
                    <td>
                      <div className="product-cell-name">{product.name}</div>
                      {product.barcode ? (
                        <div className="product-cell-barcode">
                          {product.barcode}
                        </div>
                      ) : null}
                    </td>
                    <td>
                      <span className="category-pill">{product.category}</span>
                    </td>
                    <td className="num-col">
                      {formatCurrency(product.purchase_price)}
                    </td>
                    <td className="num-col">
                      {formatCurrency(product.selling_price)}
                    </td>
                    <td className="num-col">
                      <span className="qty-main">{product.stock}</span>
                    </td>
                    <td className="num-col">
                      <span className="qty-threshold">
                        {product.low_stock_threshold}
                      </span>
                    </td>
                    <td>
                      <StatusBadge
                        stock={product.stock}
                        lowStockThreshold={product.low_stock_threshold}
                      />
                    </td>
                    <td>
                      <div className="actions-cell">
                        <button
                          type="button"
                          className="btn btn--sm btn--stock-in"
                          onClick={() => openStockModal(product, "in")}
                          title="Stock In"
                        >
                          <Plus size={13} />
                          In
                        </button>
                        <button
                          type="button"
                          className="btn btn--sm btn--stock-out"
                          onClick={() => openStockModal(product, "out")}
                          disabled={product.stock === 0}
                          title="Stock Out"
                        >
                          <Minus size={13} />
                          Out
                        </button>
                        <button
                          type="button"
                          className="btn btn--sm btn--secondary"
                          onClick={() => openEditModal(product)}
                        >
                          <Pencil size={12} />
                          Edit
                        </button>
                        <button
                          type="button"
                          className="btn btn--sm btn--delete"
                          onClick={() => setDeletingProduct(product)}
                        >
                          <Trash2 size={12} />
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      <ProductFormModal
        open={formOpen}
        product={editingProduct}
        categories={categories}
        submitting={mutating}
        onClose={() => setFormOpen(false)}
        onSubmit={handleSaveProduct}
      />

      <StockAdjustModal
        open={stockProduct !== null}
        product={stockProduct}
        initialOperation={stockOperation}
        submitting={mutating}
        onClose={() => setStockProduct(null)}
        onSubmit={handleStockAdjust}
      />

      <DeleteConfirmModal
        open={deletingProduct !== null}
        product={deletingProduct}
        submitting={mutating}
        onClose={() => setDeletingProduct(null)}
        onConfirm={handleDeleteConfirm}
      />
    </div>
  );
}

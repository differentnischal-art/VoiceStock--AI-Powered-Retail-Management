"use client";

import { useCallback, useEffect, useState } from "react";
import {
  adjustProductStock,
  createProduct,
  deleteProduct,
  getInventorySummary,
  getProducts,
  updateProduct,
} from "../lib/api";
import type {
  InventorySummary,
  Product,
  ProductPayload,
  StockAdjustmentPayload,
} from "../lib/types";

export function useInventory() {
  const [products, setProducts] = useState<Product[]>([]);
  const [summary, setSummary] = useState<InventorySummary | null>(null);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [mutating, setMutating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [items, summaryData] = await Promise.all([
        getProducts({ search, category, lowStockOnly }),
        getInventorySummary(),
      ]);
      setProducts(items);
      setSummary(summaryData);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load inventory data."
      );
    } finally {
      setLoading(false);
    }
  }, [search, category, lowStockOnly]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void refresh();
    }, 150);
    return () => clearTimeout(timer);
  }, [refresh]);

  const addProduct = useCallback(
    async (payload: ProductPayload) => {
      setMutating(true);
      setError(null);
      try {
        await createProduct(payload);
        await refresh();
      } finally {
        setMutating(false);
      }
    },
    [refresh]
  );

  const editProduct = useCallback(
    async (productId: number, payload: Partial<ProductPayload>) => {
      setMutating(true);
      setError(null);
      try {
        await updateProduct(productId, payload);
        await refresh();
      } finally {
        setMutating(false);
      }
    },
    [refresh]
  );

  const removeProduct = useCallback(
    async (productId: number) => {
      setMutating(true);
      setError(null);
      try {
        await deleteProduct(productId);
        await refresh();
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to delete product."
        );
        throw err;
      } finally {
        setMutating(false);
      }
    },
    [refresh]
  );

  const adjustStock = useCallback(
    async (productId: number, payload: StockAdjustmentPayload) => {
      setMutating(true);
      setError(null);
      try {
        await adjustProductStock(productId, payload);
        await refresh();
      } finally {
        setMutating(false);
      }
    },
    [refresh]
  );

  return {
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
  };
}

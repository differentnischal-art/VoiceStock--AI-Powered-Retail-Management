import type {
  CheckoutPayload,
  DailyReport,
  InventorySummary,
  Product,
  ProductFilters,
  ProductPayload,
  StockAdjustmentPayload,
  Transaction,
  VoiceParseResponse,
} from "./types";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "http://127.0.0.1:8000";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
  });

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const body = await response.json();
      if (typeof body?.detail === "string") {
        message = body.detail;
      } else if (Array.isArray(body?.detail) && body.detail[0]?.msg) {
        message = body.detail[0].msg;
      }
    } catch {
      // keep fallback message
    }
    throw new Error(message);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return response.json() as Promise<T>;
}

export function getProducts(filters: ProductFilters = {}): Promise<Product[]> {
  const params = new URLSearchParams();
  if (filters.search?.trim()) {
    params.set("search", filters.search.trim());
  }
  if (filters.category && filters.category !== "all") {
    params.set("category", filters.category);
  }
  if (filters.lowStockOnly) {
    params.set("low_stock_only", "true");
  }
  const query = params.toString();
  return request<Product[]>(`/api/products${query ? `?${query}` : ""}`);
}

export function getInventorySummary(): Promise<InventorySummary> {
  return request<InventorySummary>("/api/inventory/summary");
}

export function createProduct(payload: ProductPayload): Promise<Product> {
  return request<Product>("/api/products", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateProduct(
  productId: number,
  payload: Partial<ProductPayload>
): Promise<Product> {
  return request<Product>(`/api/products/${productId}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function deleteProduct(productId: number): Promise<void> {
  return request<void>(`/api/products/${productId}`, {
    method: "DELETE",
  });
}

export function adjustProductStock(
  productId: number,
  payload: StockAdjustmentPayload
): Promise<Product> {
  return request<Product>(`/api/products/${productId}/stock`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function checkout(payload: CheckoutPayload): Promise<Transaction> {
  return request<Transaction>("/api/checkout", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function getTransactions(limit?: number): Promise<Transaction[]> {
  const query = limit ? `?limit=${limit}` : "";
  return request<Transaction[]>(`/api/transactions${query}`);
}

export function getDailyReport(): Promise<DailyReport> {
  return request<DailyReport>("/api/reports/daily");
}

export function parseVoiceCommand(text: string): Promise<VoiceParseResponse> {
  return request<VoiceParseResponse>(
    `/api/voice/parse?text=${encodeURIComponent(text)}`
  );
}

export function getHealth(): Promise<{ status: string; service: string }> {
  return request<{ status: string; service: string }>("/api/health");
}

export function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatDateTime(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

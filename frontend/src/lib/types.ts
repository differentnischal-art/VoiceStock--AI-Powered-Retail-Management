export interface Product {
  id: number;
  name: string;
  category: string;
  barcode: string | null;
  purchase_price: number;
  selling_price: number;
  stock: number;
  low_stock_threshold: number;
  is_low_stock: boolean;
  created_at: string;
  updated_at: string;
}

export interface ProductPayload {
  name: string;
  category: string;
  barcode: string | null;
  purchase_price: number;
  selling_price: number;
  stock: number;
  low_stock_threshold: number;
}

export type StockOperation = "in" | "out";

export interface StockAdjustmentPayload {
  operation: StockOperation;
  quantity: number;
}

export interface CategoryBreakdownItem {
  category: string;
  product_count: number;
  stock_units: number;
  inventory_value: number;
}

export interface InventorySummary {
  total_products: number;
  total_stock_units: number;
  total_inventory_value: number;
  potential_retail_value: number;
  low_stock_count: number;
  out_of_stock_count: number;
  categories: string[];
  category_breakdown: CategoryBreakdownItem[];
}

export interface ProductFilters {
  search?: string;
  category?: string;
  lowStockOnly?: boolean;
}

export type PaymentMethod = "Cash" | "UPI" | "Card";

export interface CheckoutItemInput {
  product_id: number;
  quantity: number;
}

export interface CheckoutPayload {
  items: CheckoutItemInput[];
  payment_method: PaymentMethod;
}

export interface TransactionItem {
  id: number;
  product_id: number | null;
  product_name: string;
  quantity: number;
  unit_price: number;
}

export interface Transaction {
  id: number;
  created_at: string;
  total: number;
  payment_method: string;
  items: TransactionItem[];
}

export interface BestSellerItem {
  product_name: string;
  quantity_sold: number;
  revenue: number;
}

export interface DailySalesPoint {
  date: string;
  label: string;
  revenue: number;
  transactions: number;
}

export interface DailyReport {
  date: string;
  today_revenue: number;
  today_transactions: number;
  total_revenue: number;
  total_transactions: number;
  average_order_value: number;
  best_sellers: BestSellerItem[];
  daily_trend: DailySalesPoint[];
  low_stock_products: Product[];
}

export interface VoiceParseResponse {
  action: "add" | "remove" | "unknown";
  quantity: number;
  query: string;
  matches: Product[];
}

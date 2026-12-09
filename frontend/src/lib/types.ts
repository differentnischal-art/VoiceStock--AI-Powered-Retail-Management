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
export type StockAdjustmentReason =
  | "restock"
  | "damaged"
  | "expired"
  | "shrinkage"
  | "adjustment";

export interface StockAdjustmentPayload {
  operation: StockOperation;
  quantity: number;
  reason?: StockAdjustmentReason;
  notes?: string;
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

export interface CCTVTrackSession {
  id: number;
  visit_id: number;
  video_id: number;
  raw_track_id: number;
  entered_at: string;
  exited_at: string | null;
  duration_seconds: number;
  entry_offset_sec: number;
  exit_offset_sec: number;
  crossed_entry_line: boolean;
  direction: string;
  reid_similarity: number | null;
}

export interface CCTVVisit {
  id: number;
  video_id: number;
  track_id: number;
  entered_at: string;
  exited_at: string | null;
  duration_seconds: number;
  entry_offset_sec: number;
  exit_offset_sec: number;
  crossed_entry_line: boolean;
  direction: string;
  session_count: number;
  sessions: CCTVTrackSession[];
}

export interface CCTVVideo {
  id: number;
  filename: string;
  recorded_at: string;
  duration_seconds: number;
  fps: number;
  frame_count: number;
  entry_line_ratio: number;
  reid_similarity_threshold: number;
  reid_max_gap_seconds: number;
  detector_used: string;
  status: "pending" | "processing" | "completed" | "failed";
  progress: number;
  has_annotated_video: boolean;
  error_message: string | null;
  raw_track_count: number;
  total_visitors: number;
  total_entries: number;
  total_exits: number;
  avg_duration_seconds: number;
  created_at: string;
  completed_at: string | null;
}

export interface CCTVVideoDetail extends CCTVVideo {
  visits: CCTVVisit[];
}

export interface HourlyVisitorPoint {
  hour: number;
  label: string;
  visitors: number;
  entries: number;
}

export interface CCTVAnalytics {
  date: string;
  total_videos: number;
  completed_videos: number;
  raw_track_count: number;
  total_visitors: number;
  total_entries: number;
  total_exits: number;
  avg_visit_duration_seconds: number;
  peak_hours: string[];
  hourly_activity: HourlyVisitorPoint[];
  recent_visits: CCTVVisit[];
}

export interface TransactionMatchPair {
  visit_id: number;
  track_id: number;
  visited_at: string;
  transaction_id: number;
  transaction_at: string;
  transaction_total: number;
  payment_method: string;
  time_diff_seconds: number;
}

export interface TransactionReconciliation {
  date: string;
  window_minutes: number;
  total_detected_visitors: number;
  total_recorded_transactions: number;
  estimated_matches: number;
  visits_without_transactions: number;
  transactions_without_visits: number;
  matched_pairs: TransactionMatchPair[];
  unmatched_visits: CCTVVisit[];
  unmatched_transaction_ids: number[];
  disclaimer: string;
}

export interface HourlyComparisonPoint {
  hour: number;
  label: string;
  visitors: number;
  transactions: number;
  sales: number;
}

export interface CombinedDailyReport {
  date: string;
  window_minutes: number;
  total_visitors: number;
  total_entries: number;
  peak_visitor_hours: string[];
  avg_visit_duration_seconds: number;
  total_sales: number;
  total_transactions: number;
  best_selling_products: BestSellerItem[];
  visitor_vs_transaction: TransactionReconciliation;
  hourly_comparison: HourlyComparisonPoint[];
  daily_summary_text: string;
}

export type ReportPeriod = "daily" | "weekly" | "monthly";

export interface PeriodSalesSummary {
  period: ReportPeriod;
  start_date: string;
  end_date: string;
  revenue: number;
  cogs: number;
  gross_profit: number;
  profit_margin_pct: number;
  damaged_loss_value: number;
  net_profit: number;
  transactions: number;
  average_order_value: number;
  previous_start_date: string;
  previous_end_date: string;
  previous_revenue: number;
  previous_gross_profit: number;
  previous_transactions: number;
  revenue_change_pct: number | null;
  profit_change_pct: number | null;
  transactions_change_pct: number | null;
}

export interface ProductProfitabilityItem {
  product_id: number | null;
  product_name: string;
  category: string;
  purchase_cost: number;
  selling_price: number;
  quantity_sold: number;
  revenue: number;
  cogs: number;
  gross_profit: number;
  profit_margin_pct: number;
}

export interface TimeBucketSalesPoint {
  date: string;
  label: string;
  revenue: number;
  gross_profit: number;
  transactions: number;
}

export interface HourlySalesPoint {
  hour: number;
  label: string;
  revenue: number;
  transactions: number;
}

export interface CCTVReportSummary {
  unique_visitors: number;
  line_crossings: number;
  entries: number;
  exits: number;
  transactions: number;
  estimated_matches: number;
  visits_without_transactions: number;
  transactions_without_visits: number;
  conversion_rate_pct: number | null;
  avg_visit_duration_seconds: number;
  peak_hours: string[];
  disclaimer: string;
}

export interface InventoryLossItem {
  id: number;
  product_name: string;
  quantity: number;
  reason: string;
  unit_cost: number;
  loss_value: number;
  notes: string | null;
  created_at: string;
}

export interface InventoryHealthSummary {
  total_products: number;
  total_stock_units: number;
  inventory_cost_value: number;
  potential_retail_value: number;
  low_stock_count: number;
  out_of_stock_count: number;
  damaged_units: number;
  damaged_loss_value: number;
  low_stock_products: Product[];
  loss_records: InventoryLossItem[];
}

export interface AIFeedbackItem {
  category:
    | "top_performer"
    | "low_margin"
    | "restock"
    | "loss"
    | "cctv_conversion";
  severity: "positive" | "warning" | "info";
  title: string;
  detail: string;
  recommendation: string;
}

export interface BusinessReport {
  generated_at: string;
  sales_summary: PeriodSalesSummary;
  best_sellers: BestSellerItem[];
  product_profitability: ProductProfitabilityItem[];
  sales_trend: TimeBucketSalesPoint[];
  hourly_sales: HourlySalesPoint[];
  cctv_summary: CCTVReportSummary;
  inventory_health: InventoryHealthSummary;
  ai_feedback: AIFeedbackItem[];
}

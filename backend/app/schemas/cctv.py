from datetime import datetime
from pydantic import BaseModel, ConfigDict, Field
from app.schemas.transaction import BestSellerItem


class CCTVTrackSessionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    visit_id: int
    video_id: int
    raw_track_id: int
    entered_at: datetime
    exited_at: datetime | None
    duration_seconds: float
    entry_offset_sec: float
    exit_offset_sec: float
    crossed_entry_line: bool
    direction: str
    reid_similarity: float | None


class CCTVVisitResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    video_id: int
    track_id: int
    entered_at: datetime
    exited_at: datetime | None
    duration_seconds: float
    entry_offset_sec: float
    exit_offset_sec: float
    crossed_entry_line: bool
    direction: str
    session_count: int = 1
    sessions: list[CCTVTrackSessionResponse] = []


class CCTVVideoResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    filename: str
    recorded_at: datetime
    duration_seconds: float
    fps: float
    frame_count: int
    entry_line_ratio: float
    reid_similarity_threshold: float
    reid_max_gap_seconds: float
    detector_used: str
    status: str
    progress: int
    has_annotated_video: bool
    error_message: str | None
    raw_track_count: int
    total_visitors: int
    total_entries: int
    total_exits: int
    avg_duration_seconds: float
    created_at: datetime
    completed_at: datetime | None


class CCTVVideoDetailResponse(CCTVVideoResponse):
    visits: list[CCTVVisitResponse] = []


class CCTVReprocessRequest(BaseModel):
    entry_line_ratio: float = Field(default=0.5, ge=0.1, le=0.9)
    recorded_at: datetime | None = None
    reid_similarity_threshold: float = Field(default=0.78, ge=0.5, le=0.98)
    reid_max_gap_seconds: float = Field(default=120.0, ge=5.0, le=3600.0)


class HourlyVisitorPoint(BaseModel):
    hour: int
    label: str
    visitors: int
    entries: int


class CCTVAnalyticsResponse(BaseModel):
    date: str
    total_videos: int
    completed_videos: int
    raw_track_count: int
    total_visitors: int
    total_entries: int
    total_exits: int
    avg_visit_duration_seconds: float
    peak_hours: list[str]
    hourly_activity: list[HourlyVisitorPoint]
    recent_visits: list[CCTVVisitResponse]


class TransactionMatchPair(BaseModel):
    visit_id: int
    track_id: int
    visited_at: datetime
    transaction_id: int
    transaction_at: datetime
    transaction_total: float
    payment_method: str
    time_diff_seconds: int


class TransactionReconciliationResponse(BaseModel):
    date: str
    window_minutes: int
    total_detected_visitors: int
    total_recorded_transactions: int
    estimated_matches: int
    visits_without_transactions: int
    transactions_without_visits: int
    matched_pairs: list[TransactionMatchPair]
    unmatched_visits: list[CCTVVisitResponse]
    unmatched_transaction_ids: list[int]
    disclaimer: str


class HourlyComparisonPoint(BaseModel):
    hour: int
    label: str
    visitors: int
    transactions: int
    sales: float


class CombinedDailyReportResponse(BaseModel):
    date: str
    window_minutes: int
    total_visitors: int
    total_entries: int
    peak_visitor_hours: list[str]
    avg_visit_duration_seconds: float
    total_sales: float
    total_transactions: int
    best_selling_products: list[BestSellerItem]
    visitor_vs_transaction: TransactionReconciliationResponse
    hourly_comparison: list[HourlyComparisonPoint]
    daily_summary_text: str

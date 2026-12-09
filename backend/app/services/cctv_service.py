from collections import defaultdict
from datetime import date as date_type, datetime, timedelta, timezone
from pathlib import Path
from uuid import uuid4
from fastapi import HTTPException, UploadFile, status
from sqlalchemy.orm import Session
from app.database.connection import SessionLocal
from app.models.cctv import CCTVTrackSession, CCTVVideo, CCTVVisit
from app.repositories.cctv_repository import CCTVRepository
from app.repositories.transaction_repository import TransactionRepository
from app.schemas.cctv import (
    CCTVAnalyticsResponse,
    CCTVReprocessRequest,
    CCTVVisitResponse,
    CombinedDailyReportResponse,
    HourlyComparisonPoint,
    HourlyVisitorPoint,
    TransactionMatchPair,
    TransactionReconciliationResponse,
)
from app.schemas.transaction import BestSellerItem
from app.services.cv_analyzer import analyze_cctv_video

_PROJECT_ROOT = Path(__file__).resolve().parents[3]
_UPLOAD_DIR = _PROJECT_ROOT / "data" / "uploads" / "cctv"
_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
_ALLOWED_EXTENSIONS = {".mp4", ".avi", ".mov", ".mkv", ".webm"}


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _parse_target_date(date_str: str | None) -> date_type:
    if not date_str:
        return datetime.now(timezone.utc).date()
    try:
        return date_type.fromisoformat(date_str)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid date format. Expected YYYY-MM-DD.",
        ) from exc


def process_video_in_background(video_id: int) -> None:
    """Background worker that runs CV analysis and persists results to SQLite."""
    db = SessionLocal()
    repo = CCTVRepository(db)
    try:
        video = repo.get_video(video_id)
        if video is None:
            return

        video.status = "processing"
        video.progress = 2
        video.error_message = None
        db.commit()

        annotated_out = _UPLOAD_DIR / f"annotated_{Path(video.stored_path).stem}.mp4"

        def _update_progress(pct: int) -> None:
            v = repo.get_video(video_id)
            if v is not None:
                v.progress = pct
                db.commit()

        result = analyze_cctv_video(
            video.stored_path,
            entry_line_ratio=video.entry_line_ratio,
            reid_similarity_threshold=video.reid_similarity_threshold,
            reid_max_gap_seconds=video.reid_max_gap_seconds,
            annotated_output_path=annotated_out,
            progress_callback=_update_progress,
        )

        base_ts = _as_utc(video.recorded_at)
        visit_models: list[CCTVVisit] = []
        for v in result.visits:
            session_models = [
                CCTVTrackSession(
                    video_id=video.id,
                    raw_track_id=s.raw_track_id,
                    entered_at=base_ts + timedelta(seconds=s.entry_offset_sec),
                    exited_at=base_ts + timedelta(seconds=s.exit_offset_sec),
                    duration_seconds=s.duration_seconds,
                    entry_offset_sec=s.entry_offset_sec,
                    exit_offset_sec=s.exit_offset_sec,
                    crossed_entry_line=s.crossed_entry_line,
                    direction=s.direction,
                    reid_similarity=s.reid_similarity,
                )
                for s in v.sessions
            ]
            visit_models.append(
                CCTVVisit(
                    video_id=video.id,
                    track_id=v.track_id,
                    entered_at=base_ts + timedelta(seconds=v.entry_offset_sec),
                    exited_at=base_ts + timedelta(seconds=v.exit_offset_sec),
                    duration_seconds=v.duration_seconds,
                    entry_offset_sec=v.entry_offset_sec,
                    exit_offset_sec=v.exit_offset_sec,
                    crossed_entry_line=v.crossed_entry_line,
                    direction=v.direction,
                    session_count=v.session_count,
                    sessions=session_models,
                )
            )

        video.duration_seconds = result.duration_seconds
        video.fps = result.fps
        video.frame_count = result.frame_count
        video.detector_used = result.detector_used
        video.annotated_path = result.annotated_path
        video.raw_track_count = result.raw_track_count
        video.total_visitors = result.total_visitors
        video.total_entries = result.total_entries
        video.total_exits = result.total_exits
        video.avg_duration_seconds = result.avg_duration_seconds
        video.status = "completed"
        video.progress = 100
        video.completed_at = datetime.now(timezone.utc)

        repo.replace_video_visits(video, visit_models)
    except Exception as exc:
        db.rollback()
        failed_video = repo.get_video(video_id)
        if failed_video is not None:
            failed_video.status = "failed"
            failed_video.error_message = str(exc)
            db.commit()
    finally:
        db.close()


class CCTVService:
    """Manages CCTV uploads, visitor analytics, transaction reconciliation, and daily reports."""

    def __init__(self, db: Session) -> None:
        self.db = db
        self.repo = CCTVRepository(db)
        self.tx_repo = TransactionRepository(db)

    def save_uploaded_video(
        self,
        file: UploadFile,
        recorded_at: datetime | None = None,
        entry_line_ratio: float = 0.5,
        reid_similarity_threshold: float = 0.78,
        reid_max_gap_seconds: float = 120.0,
    ) -> CCTVVideo:
        original_name = Path(file.filename or "shop_footage.mp4").name
        ext = Path(original_name).suffix.lower() or ".mp4"
        if ext not in _ALLOWED_EXTENSIONS:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Unsupported video format '{ext}'. Allowed: {', '.join(sorted(_ALLOWED_EXTENSIONS))}",
            )

        if not (0.1 <= entry_line_ratio <= 0.9):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="entry_line_ratio must be between 0.1 and 0.9.",
            )

        stored_name = f"{uuid4().hex}{ext}"
        stored_path = _UPLOAD_DIR / stored_name
        with stored_path.open("wb") as out:
            while chunk := file.file.read(1024 * 1024):
                out.write(chunk)

        rec_dt = _as_utc(recorded_at) if recorded_at else datetime.now(timezone.utc)
        video = CCTVVideo(
            filename=original_name,
            stored_path=str(stored_path),
            recorded_at=rec_dt,
            entry_line_ratio=entry_line_ratio,
            reid_similarity_threshold=reid_similarity_threshold,
            reid_max_gap_seconds=reid_max_gap_seconds,
            status="pending",
            detector_used="Queued",
        )
        return self.repo.create_video(video)

    def list_videos(self) -> list[CCTVVideo]:
        return self.repo.list_videos()

    def get_video(self, video_id: int) -> CCTVVideo:
        video = self.repo.get_video(video_id)
        if video is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"CCTV video {video_id} not found.",
            )
        return video

    def prepare_reprocess(
        self, video_id: int, payload: CCTVReprocessRequest
    ) -> CCTVVideo:
        video = self.get_video(video_id)
        video.entry_line_ratio = payload.entry_line_ratio
        video.reid_similarity_threshold = payload.reid_similarity_threshold
        video.reid_max_gap_seconds = payload.reid_max_gap_seconds
        if payload.recorded_at is not None:
            video.recorded_at = _as_utc(payload.recorded_at)
        video.status = "pending"
        video.progress = 0
        video.error_message = None
        self.db.commit()
        self.db.refresh(video)
        return video

    def delete_video(self, video_id: int) -> None:
        video = self.get_video(video_id)
        stored_path = Path(video.stored_path)
        annotated_path = Path(video.annotated_path) if video.annotated_path else None
        self.repo.delete_video(video)
        for p in (stored_path, annotated_path):
            if p and p.exists():
                try:
                    p.unlink()
                except OSError:
                    pass

    def _visits_for_date(self, target_date: date_type) -> list[CCTVVisit]:
        all_visits = self.repo.list_visits()
        return [
            v for v in all_visits if _as_utc(v.entered_at).date() == target_date
        ]

    def _videos_for_date(self, target_date: date_type) -> list[CCTVVideo]:
        return [
            vid
            for vid in self.repo.list_videos()
            if _as_utc(vid.recorded_at).date() == target_date
        ]

    def get_analytics(self, date_str: str | None = None) -> CCTVAnalyticsResponse:
        target_date = _parse_target_date(date_str)
        videos = self._videos_for_date(target_date)
        visits = self._visits_for_date(target_date)

        total_visitors = len(visits)
        total_entries = sum(
            1 for v in visits if v.direction in ("entry", "both")
        )
        total_exits = sum(
            1 for v in visits if v.direction in ("exit", "both")
        )
        avg_duration = (
            round(sum(v.duration_seconds for v in visits) / total_visitors, 2)
            if total_visitors > 0
            else 0.0
        )

        hourly_visitors: dict[int, int] = defaultdict(int)
        hourly_entries: dict[int, int] = defaultdict(int)
        for v in visits:
            hr = _as_utc(v.entered_at).hour
            hourly_visitors[hr] += 1
            if v.direction in ("entry", "both"):
                hourly_entries[hr] += 1

        max_hour_count = max(hourly_visitors.values(), default=0)
        peak_hours = (
            [
                f"{hr:02d}:00–{hr:02d}:59"
                for hr, count in sorted(hourly_visitors.items())
                if count == max_hour_count
            ]
            if max_hour_count > 0
            else []
        )

        hourly_activity = [
            HourlyVisitorPoint(
                hour=hr,
                label=f"{hr:02d}:00",
                visitors=hourly_visitors[hr],
                entries=hourly_entries[hr],
            )
            for hr in range(24)
        ]

        return CCTVAnalyticsResponse(
            date=target_date.isoformat(),
            total_videos=len(videos),
            completed_videos=sum(1 for v in videos if v.status == "completed"),
            raw_track_count=sum(v.raw_track_count for v in videos),
            total_visitors=total_visitors,
            total_entries=total_entries,
            total_exits=total_exits,
            avg_visit_duration_seconds=avg_duration,
            peak_hours=peak_hours,
            hourly_activity=hourly_activity,
            recent_visits=[CCTVVisitResponse.model_validate(v) for v in reversed(visits[-25:])],
        )

    def reconcile_transactions(
        self, date_str: str | None = None, window_minutes: int = 15
    ) -> TransactionReconciliationResponse:
        target_date = _parse_target_date(date_str)
        visits = self._visits_for_date(target_date)
        all_txs = self.tx_repo.list_transactions()
        day_txs = [
            tx for tx in all_txs if _as_utc(tx.created_at).date() == target_date
        ]

        window_sec = window_minutes * 60
        candidates: list[tuple[int, int, int]] = []  # (abs_diff_sec, visit_idx, tx_idx)

        for v_idx, visit in enumerate(visits):
            v_ts = _as_utc(visit.entered_at)
            for t_idx, tx in enumerate(day_txs):
                t_ts = _as_utc(tx.created_at)
                diff = abs(int((t_ts - v_ts).total_seconds()))
                if diff <= window_sec:
                    candidates.append((diff, v_idx, t_idx))

        # Greedy closest-time 1-to-1 correlation
        candidates.sort(key=lambda item: item[0])
        used_visits: set[int] = set()
        used_txs: set[int] = set()
        matched_pairs: list[TransactionMatchPair] = []

        for diff, v_idx, t_idx in candidates:
            if v_idx in used_visits or t_idx in used_txs:
                continue
            used_visits.add(v_idx)
            used_txs.add(t_idx)
            visit = visits[v_idx]
            tx = day_txs[t_idx]
            matched_pairs.append(
                TransactionMatchPair(
                    visit_id=visit.id,
                    track_id=visit.track_id,
                    visited_at=_as_utc(visit.entered_at),
                    transaction_id=tx.id,
                    transaction_at=_as_utc(tx.created_at),
                    transaction_total=tx.total,
                    payment_method=tx.payment_method,
                    time_diff_seconds=diff,
                )
            )

        unmatched_visits = [
            CCTVVisitResponse.model_validate(v)
            for idx, v in enumerate(visits)
            if idx not in used_visits
        ]
        unmatched_tx_ids = [
            tx.id for idx, tx in enumerate(day_txs) if idx not in used_txs
        ]

        return TransactionReconciliationResponse(
            date=target_date.isoformat(),
            window_minutes=window_minutes,
            total_detected_visitors=len(visits),
            total_recorded_transactions=len(day_txs),
            estimated_matches=len(matched_pairs),
            visits_without_transactions=len(unmatched_visits),
            transactions_without_visits=len(unmatched_tx_ids),
            matched_pairs=matched_pairs,
            unmatched_visits=unmatched_visits,
            unmatched_transaction_ids=unmatched_tx_ids,
            disclaimer=(
                "Estimated correlation based on proximity between visitor entry timestamps "
                "and billing timestamps. A visitor is not necessarily a buyer, and matches do not "
                "confirm customer identity or payment."
            ),
        )

    def get_combined_daily_report(
        self, date_str: str | None = None, window_minutes: int = 15
    ) -> CombinedDailyReportResponse:
        target_date = _parse_target_date(date_str)
        analytics = self.get_analytics(target_date.isoformat())
        reconciliation = self.reconcile_transactions(
            target_date.isoformat(), window_minutes=window_minutes
        )

        day_txs = [
            tx
            for tx in self.tx_repo.list_transactions()
            if _as_utc(tx.created_at).date() == target_date
        ]

        total_sales = round(sum(tx.total for tx in day_txs), 2)
        total_transactions = len(day_txs)

        best_seller_map: dict[str, dict] = {}
        hourly_tx_count: dict[int, int] = defaultdict(int)
        hourly_sales: dict[int, float] = defaultdict(float)

        for tx in day_txs:
            hr = _as_utc(tx.created_at).hour
            hourly_tx_count[hr] += 1
            hourly_sales[hr] += tx.total
            for item in tx.items:
                entry = best_seller_map.setdefault(
                    item.product_name,
                    {"quantity_sold": 0, "revenue": 0.0},
                )
                entry["quantity_sold"] += item.quantity
                entry["revenue"] += item.quantity * item.unit_price

        best_sellers = [
            BestSellerItem(
                product_name=name,
                quantity_sold=stats["quantity_sold"],
                revenue=round(stats["revenue"], 2),
            )
            for name, stats in sorted(
                best_seller_map.items(),
                key=lambda kv: (kv[1]["quantity_sold"], kv[1]["revenue"]),
                reverse=True,
            )[:5]
        ]

        visitor_by_hour = {pt.hour: pt.visitors for pt in analytics.hourly_activity}
        hourly_comparison = [
            HourlyComparisonPoint(
                hour=hr,
                label=f"{hr:02d}:00",
                visitors=visitor_by_hour.get(hr, 0),
                transactions=hourly_tx_count[hr],
                sales=round(hourly_sales[hr], 2),
            )
            for hr in range(24)
        ]

        # Build an honest natural-language daily summary solely from real DB values
        summary_parts = [f"On {target_date.isoformat()}"]
        if analytics.total_visitors > 0:
            peak_text = (
                f" with peak footfall during {', '.join(analytics.peak_hours)}"
                if analytics.peak_hours
                else ""
            )
            summary_parts.append(
                f"CCTV detected {analytics.total_visitors} unique visitor(s) "
                f"({analytics.total_entries} entries, average stay {analytics.avg_visit_duration_seconds}s){peak_text}."
            )
        else:
            summary_parts.append("no CCTV visitor records were detected.")

        if total_transactions > 0:
            top_item_text = (
                f" Top item: {best_sellers[0].product_name} ({best_sellers[0].quantity_sold} units)."
                if best_sellers
                else ""
            )
            summary_parts.append(
                f"Billing recorded {total_transactions} transaction(s) totaling ₹{total_sales:.2f}.{top_item_text}"
            )
        else:
            summary_parts.append("No billing transactions were recorded for this date.")

        if analytics.total_visitors > 0 or total_transactions > 0:
            summary_parts.append(
                f"Within a ±{window_minutes}-minute window, {reconciliation.estimated_matches} visit(s) "
                f"aligned near a transaction ({reconciliation.visits_without_transactions} visits without nearby bills, "
                f"{reconciliation.transactions_without_visits} bills without nearby detected visits)."
            )

        return CombinedDailyReportResponse(
            date=target_date.isoformat(),
            window_minutes=window_minutes,
            total_visitors=analytics.total_visitors,
            total_entries=analytics.total_entries,
            peak_visitor_hours=analytics.peak_hours,
            avg_visit_duration_seconds=analytics.avg_visit_duration_seconds,
            total_sales=total_sales,
            total_transactions=total_transactions,
            best_selling_products=best_sellers,
            visitor_vs_transaction=reconciliation,
            hourly_comparison=hourly_comparison,
            daily_summary_text=" ".join(summary_parts),
        )

from datetime import datetime
from pathlib import Path
from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    UploadFile,
    status,
)
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session
from app.database.connection import get_db
from app.schemas.cctv import (
    CCTVAnalyticsResponse,
    CCTVReprocessRequest,
    CCTVVideoDetailResponse,
    CCTVVideoResponse,
    CombinedDailyReportResponse,
    TransactionReconciliationResponse,
)
from app.services.cctv_service import CCTVService, process_video_in_background

router = APIRouter(prefix="/api/cctv", tags=["cctv"])


def get_cctv_service(db: Session = Depends(get_db)) -> CCTVService:
    return CCTVService(db)


@router.post(
    "/videos/upload",
    response_model=CCTVVideoResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
def upload_cctv_video(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    recorded_at: datetime | None = Form(default=None),
    entry_line_ratio: float = Form(default=0.5),
    reid_similarity_threshold: float = Form(default=0.78),
    reid_max_gap_seconds: float = Form(default=120.0),
    service: CCTVService = Depends(get_cctv_service),
) -> CCTVVideoResponse:
    video = service.save_uploaded_video(
        file=file,
        recorded_at=recorded_at,
        entry_line_ratio=entry_line_ratio,
        reid_similarity_threshold=reid_similarity_threshold,
        reid_max_gap_seconds=reid_max_gap_seconds,
    )
    background_tasks.add_task(process_video_in_background, video.id)
    return video


@router.get("/videos", response_model=list[CCTVVideoResponse])
def list_cctv_videos(
    service: CCTVService = Depends(get_cctv_service),
) -> list[CCTVVideoResponse]:
    return service.list_videos()


@router.get("/videos/{video_id}", response_model=CCTVVideoDetailResponse)
def get_cctv_video(
    video_id: int,
    service: CCTVService = Depends(get_cctv_service),
) -> CCTVVideoDetailResponse:
    return service.get_video(video_id)


@router.get("/videos/{video_id}/stream")
def stream_cctv_video(
    video_id: int,
    service: CCTVService = Depends(get_cctv_service),
):
    video = service.get_video(video_id)
    path = Path(video.stored_path)
    if not path.exists():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Stored video file not found.",
        )
    return FileResponse(path=str(path), filename=video.filename)


@router.get("/videos/{video_id}/annotated")
def stream_annotated_cctv_video(
    video_id: int,
    service: CCTVService = Depends(get_cctv_service),
):
    video = service.get_video(video_id)
    if not video.annotated_path:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Annotated video is not available yet.",
        )
    path = Path(video.annotated_path)
    if not path.exists():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Annotated video file not found.",
        )
    return FileResponse(
        path=str(path),
        media_type="video/mp4",
        filename=f"annotated_{video.filename}",
    )


@router.post(
    "/videos/{video_id}/process",
    response_model=CCTVVideoResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
def reprocess_cctv_video(
    video_id: int,
    background_tasks: BackgroundTasks,
    payload: CCTVReprocessRequest = CCTVReprocessRequest(),
    service: CCTVService = Depends(get_cctv_service),
) -> CCTVVideoResponse:
    video = service.prepare_reprocess(video_id, payload)
    background_tasks.add_task(process_video_in_background, video.id)
    return video


@router.delete("/videos/{video_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_cctv_video(
    video_id: int,
    service: CCTVService = Depends(get_cctv_service),
) -> None:
    service.delete_video(video_id)


@router.get("/analytics", response_model=CCTVAnalyticsResponse)
def get_cctv_analytics(
    date: str | None = Query(default=None),
    service: CCTVService = Depends(get_cctv_service),
) -> CCTVAnalyticsResponse:
    return service.get_analytics(date_str=date)


@router.get("/reconciliation", response_model=TransactionReconciliationResponse)
def get_cctv_reconciliation(
    date: str | None = Query(default=None),
    window_minutes: int = Query(default=15, ge=1, le=120),
    service: CCTVService = Depends(get_cctv_service),
) -> TransactionReconciliationResponse:
    return service.reconcile_transactions(date_str=date, window_minutes=window_minutes)


@router.get("/daily-report", response_model=CombinedDailyReportResponse)
def get_combined_daily_report(
    date: str | None = Query(default=None),
    window_minutes: int = Query(default=15, ge=1, le=120),
    service: CCTVService = Depends(get_cctv_service),
) -> CombinedDailyReportResponse:
    return service.get_combined_daily_report(
        date_str=date, window_minutes=window_minutes
    )

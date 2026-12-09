from typing import Literal
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from app.database.connection import get_db
from app.schemas.business_report import BusinessReportResponse
from app.services.business_report_service import BusinessReportService

router = APIRouter(prefix="/api", tags=["business-reports"])


def get_business_report_service(
    db: Session = Depends(get_db),
) -> BusinessReportService:
    return BusinessReportService(db)


@router.get("/business-reports", response_model=BusinessReportResponse)
def get_business_report(
    period: Literal["daily", "weekly", "monthly"] = Query(default="daily"),
    date: str | None = Query(default=None),
    window_minutes: int = Query(default=15, ge=1, le=120),
    service: BusinessReportService = Depends(get_business_report_service),
) -> BusinessReportResponse:
    return service.get_business_report(
        period=period,
        date_str=date,
        window_minutes=window_minutes,
    )

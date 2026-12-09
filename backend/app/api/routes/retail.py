from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session
from app.database.connection import get_db
from app.schemas.transaction import (
    CheckoutRequest,
    DailyReportResponse,
    TransactionResponse,
    VoiceParseResponse,
)
from app.services.billing_service import BillingService
from app.services.voice_service import VoiceService

router = APIRouter(prefix="/api", tags=["retail"])


def get_billing_service(db: Session = Depends(get_db)) -> BillingService:
    return BillingService(db)


def get_voice_service(db: Session = Depends(get_db)) -> VoiceService:
    return VoiceService(db)


@router.post(
    "/checkout",
    response_model=TransactionResponse,
    status_code=status.HTTP_201_CREATED,
)
def checkout(
    payload: CheckoutRequest,
    service: BillingService = Depends(get_billing_service),
) -> TransactionResponse:
    return service.checkout(payload)


@router.get("/transactions", response_model=list[TransactionResponse])
def list_transactions(
    limit: int | None = Query(default=None, ge=1, le=500),
    service: BillingService = Depends(get_billing_service),
) -> list[TransactionResponse]:
    return service.list_transactions(limit=limit)


@router.get("/reports/daily", response_model=DailyReportResponse)
def get_daily_report(
    service: BillingService = Depends(get_billing_service),
) -> DailyReportResponse:
    return service.get_daily_report()


@router.get("/voice/parse", response_model=VoiceParseResponse)
def parse_voice_command(
    text: str = Query(..., min_length=1),
    service: VoiceService = Depends(get_voice_service),
) -> VoiceParseResponse:
    return service.parse_command(text)

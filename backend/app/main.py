from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from app.api.routes.business_report import router as business_report_router
from app.api.routes.cctv import router as cctv_router
from app.api.routes.inventory import router as inventory_router
from app.api.routes.retail import router as retail_router
from app.core.config import settings
from app.database.base import Base
from app.database.connection import SessionLocal, engine
from app.database.seed import seed_products_if_empty
from app.models.cctv import CCTVTrackSession, CCTVVideo, CCTVVisit  # noqa: F401
from app.models.product import Product  # noqa: F401 - register model metadata
from app.models.stock_movement import StockMovement  # noqa: F401
from app.models.transaction import Transaction, TransactionItem  # noqa: F401


def _ensure_cctv_columns() -> None:
    """Safely add new CCTVVideo/CCTVVisit columns on existing SQLite databases."""
    if not settings.database_url.startswith("sqlite"):
        return
    with engine.begin() as conn:
        cols = {
            row[1]
            for row in conn.execute(text("PRAGMA table_info(cctv_videos)")).fetchall()
        }
        if cols and "annotated_path" not in cols:
            conn.execute(
                text("ALTER TABLE cctv_videos ADD COLUMN annotated_path VARCHAR(500)")
            )
        if cols and "progress" not in cols:
            conn.execute(
                text("ALTER TABLE cctv_videos ADD COLUMN progress INTEGER NOT NULL DEFAULT 0")
            )
        if cols and "raw_track_count" not in cols:
            conn.execute(
                text("ALTER TABLE cctv_videos ADD COLUMN raw_track_count INTEGER NOT NULL DEFAULT 0")
            )
        if cols and "reid_similarity_threshold" not in cols:
            conn.execute(
                text("ALTER TABLE cctv_videos ADD COLUMN reid_similarity_threshold FLOAT NOT NULL DEFAULT 0.78")
            )
        if cols and "reid_max_gap_seconds" not in cols:
            conn.execute(
                text("ALTER TABLE cctv_videos ADD COLUMN reid_max_gap_seconds FLOAT NOT NULL DEFAULT 120.0")
            )

        visit_cols = {
            row[1]
            for row in conn.execute(text("PRAGMA table_info(cctv_visits)")).fetchall()
        }
        if visit_cols and "session_count" not in visit_cols:
            conn.execute(
                text("ALTER TABLE cctv_visits ADD COLUMN session_count INTEGER NOT NULL DEFAULT 1")
            )

        tx_item_cols = {
            row[1]
            for row in conn.execute(text("PRAGMA table_info(transaction_items)")).fetchall()
        }
        if tx_item_cols and "unit_cost" not in tx_item_cols:
            conn.execute(
                text("ALTER TABLE transaction_items ADD COLUMN unit_cost FLOAT")
            )


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(bind=engine)
    _ensure_cctv_columns()
    db = SessionLocal()
    try:
        seed_products_if_empty(db)
    finally:
        db.close()
    yield


app = FastAPI(title=settings.app_name, lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_origin_regex=r"^http://(localhost|127\.0\.0\.1)(:\d+)?$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(inventory_router)
app.include_router(retail_router)
app.include_router(cctv_router)
app.include_router(business_report_router)


@app.get("/api/health")
def health():
    return {"status": "ok", "service": settings.app_name}

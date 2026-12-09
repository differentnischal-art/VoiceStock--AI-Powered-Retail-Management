from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.api.routes.inventory import router as inventory_router
from app.api.routes.retail import router as retail_router
from app.core.config import settings
from app.database.base import Base
from app.database.connection import SessionLocal, engine
from app.database.seed import seed_products_if_empty
from app.models.product import Product  # noqa: F401 - register model metadata
from app.models.transaction import Transaction, TransactionItem  # noqa: F401


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(bind=engine)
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
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(inventory_router)
app.include_router(retail_router)


@app.get("/api/health")
def health():
    return {"status": "ok", "service": settings.app_name}

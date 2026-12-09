from sqlalchemy import select
from sqlalchemy.orm import Session
from app.models.transaction import Transaction


class TransactionRepository:
    """Data-access layer for completed retail transactions."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def list_transactions(self, limit: int | None = None) -> list[Transaction]:
        stmt = select(Transaction).order_by(
            Transaction.created_at.desc(), Transaction.id.desc()
        )
        if limit is not None:
            stmt = stmt.limit(limit)
        return list(self.db.scalars(stmt).all())

    def get_by_id(self, transaction_id: int) -> Transaction | None:
        return self.db.get(Transaction, transaction_id)

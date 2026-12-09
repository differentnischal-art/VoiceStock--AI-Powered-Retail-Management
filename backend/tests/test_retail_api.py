import tempfile
import unittest
from pathlib import Path
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.api.routes.inventory import get_inventory_service
from app.api.routes.retail import get_billing_service, get_voice_service
from app.database.base import Base
from app.database.seed import seed_products_if_empty
from app.main import app
from app.services.billing_service import BillingService
from app.services.inventory_service import InventoryService
from app.services.voice_service import VoiceService


class RetailApiTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmpdir = tempfile.TemporaryDirectory()
        self.db_path = Path(self._tmpdir.name) / "test_retail.db"
        self.engine = create_engine(
            f"sqlite:///{self.db_path.as_posix()}",
            connect_args={"check_same_thread": False},
        )
        self.SessionTesting = sessionmaker(
            bind=self.engine, autoflush=False, autocommit=False
        )
        Base.metadata.create_all(bind=self.engine)

        db = self.SessionTesting()
        try:
            seed_products_if_empty(db)
        finally:
            db.close()

        def override_inventory():
            s = self.SessionTesting()
            try:
                yield InventoryService(s)
            finally:
                s.close()

        def override_billing():
            s = self.SessionTesting()
            try:
                yield BillingService(s)
            finally:
                s.close()

        def override_voice():
            s = self.SessionTesting()
            try:
                yield VoiceService(s)
            finally:
                s.close()

        app.dependency_overrides[get_inventory_service] = override_inventory
        app.dependency_overrides[get_billing_service] = override_billing
        app.dependency_overrides[get_voice_service] = override_voice
        self.client = TestClient(app)

    def tearDown(self) -> None:
        app.dependency_overrides.clear()
        self.engine.dispose()
        self._tmpdir.cleanup()

    def test_empty_reports_never_fabricate_sales(self) -> None:
        report = self.client.get("/api/reports/daily").json()
        self.assertEqual(report["today_revenue"], 0.0)
        self.assertEqual(report["today_transactions"], 0)
        self.assertEqual(report["total_revenue"], 0.0)
        self.assertEqual(report["total_transactions"], 0)
        self.assertEqual(report["best_sellers"], [])
        self.assertEqual(len(report["daily_trend"]), 7)
        self.assertTrue(all(pt["revenue"] == 0.0 for pt in report["daily_trend"]))

    def test_checkout_deducts_stock_and_updates_reports(self) -> None:
        products = self.client.get("/api/products").json()
        choco = next(p for p in products if p["name"] == "Dairy Milk Silk 60g")
        initial_stock = choco["stock"]

        res = self.client.post(
            "/api/checkout",
            json={
                "items": [{"product_id": choco["id"], "quantity": 3}],
                "payment_method": "UPI",
            },
        )
        self.assertEqual(res.status_code, 201)
        tx = res.json()
        self.assertEqual(tx["payment_method"], "UPI")
        self.assertEqual(tx["total"], round(choco["selling_price"] * 3, 2))
        self.assertEqual(len(tx["items"]), 1)

        # Verify stock deducted in DB
        updated_choco = self.client.get(f"/api/products/{choco['id']}").json()
        self.assertEqual(updated_choco["stock"], initial_stock - 3)

        # Verify transaction appears in /api/transactions
        txs = self.client.get("/api/transactions").json()
        self.assertEqual(len(txs), 1)
        self.assertEqual(txs[0]["id"], tx["id"])

        # Verify daily report reflects exact checkout total
        report = self.client.get("/api/reports/daily").json()
        self.assertEqual(report["today_transactions"], 1)
        self.assertEqual(report["today_revenue"], tx["total"])
        self.assertEqual(report["best_sellers"][0]["quantity_sold"], 3)

    def test_checkout_prevents_negative_stock(self) -> None:
        products = self.client.get("/api/products").json()
        target = next(p for p in products if p["stock"] > 0)

        res = self.client.post(
            "/api/checkout",
            json={"items": [{"product_id": target["id"], "quantity": target["stock"] + 5}]},
        )
        self.assertEqual(res.status_code, 400)
        # Ensure no transaction recorded
        self.assertEqual(len(self.client.get("/api/transactions").json()), 0)

    def test_voice_parse_matches_products(self) -> None:
        res = self.client.get("/api/voice/parse", params={"text": "Add 5 chocolates"})
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data["action"], "add")
        self.assertEqual(data["quantity"], 5)
        self.assertGreaterEqual(len(data["matches"]), 2)


if __name__ == "__main__":
    unittest.main()

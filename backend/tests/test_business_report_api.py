import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.api.routes.business_report import get_business_report_service
from app.api.routes.inventory import get_inventory_service
from app.api.routes.retail import get_billing_service
from app.database.base import Base
from app.database.seed import seed_products_if_empty
from app.main import app
from app.models.cctv import CCTVVideo, CCTVVisit
from app.services.billing_service import BillingService
from app.services.business_report_service import BusinessReportService
from app.services.inventory_service import InventoryService


class BusinessReportApiTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmpdir = tempfile.TemporaryDirectory()
        self.db_path = Path(self._tmpdir.name) / "test_bi.db"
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

        def override_inv():
            s = self.SessionTesting()
            try:
                yield InventoryService(s)
            finally:
                s.close()

        def override_bill():
            s = self.SessionTesting()
            try:
                yield BillingService(s)
            finally:
                s.close()

        def override_bi():
            s = self.SessionTesting()
            try:
                yield BusinessReportService(s)
            finally:
                s.close()

        app.dependency_overrides[get_inventory_service] = override_inv
        app.dependency_overrides[get_billing_service] = override_bill
        app.dependency_overrides[get_business_report_service] = override_bi
        self.client = TestClient(app)

    def tearDown(self) -> None:
        app.dependency_overrides.clear()
        self.engine.dispose()
        self._tmpdir.cleanup()

    def test_empty_period_has_zero_revenue_and_profit(self) -> None:
        today = datetime.now(timezone.utc).date().isoformat()
        res = self.client.get(
            "/api/business-reports",
            params={"period": "daily", "date": today},
        )
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data["sales_summary"]["revenue"], 0.0)
        self.assertEqual(data["sales_summary"]["gross_profit"], 0.0)
        self.assertEqual(data["sales_summary"]["net_profit"], 0.0)
        self.assertEqual(data["product_profitability"], [])

    def test_profitability_loss_cctv_and_ai_feedback(self) -> None:
        products = self.client.get("/api/products").json()
        item = next(p for p in products if p["name"] == "Dairy Milk Silk 60g")
        today = datetime.now(timezone.utc).date().isoformat()

        # 1. Complete a sale of 4 units
        tx_res = self.client.post(
            "/api/checkout",
            json={
                "items": [{"product_id": item["id"], "quantity": 4}],
                "payment_method": "UPI",
            },
        )
        self.assertEqual(tx_res.status_code, 201)

        # 2. Record 1 damaged unit loss
        loss_res = self.client.post(
            f"/api/products/{item['id']}/stock",
            json={
                "operation": "out",
                "quantity": 1,
                "reason": "damaged",
                "notes": "Melted pack",
            },
        )
        self.assertEqual(loss_res.status_code, 200)

        # 3. Add a CCTV visit on today's date
        now_utc = datetime.now(timezone.utc)
        db = self.SessionTesting()
        try:
            vid = CCTVVideo(
                filename="bi_test.mp4",
                stored_path="bi_test.mp4",
                recorded_at=now_utc,
                status="completed",
                total_visitors=1,
                total_entries=1,
            )
            db.add(vid)
            db.flush()
            db.add(
                CCTVVisit(
                    video_id=vid.id,
                    track_id=1,
                    entered_at=now_utc,
                    exited_at=now_utc,
                    duration_seconds=45.0,
                    crossed_entry_line=True,
                    direction="entry",
                )
            )
            db.commit()
        finally:
            db.close()

        rep_res = self.client.get(
            "/api/business-reports",
            params={"period": "weekly", "date": today, "window_minutes": 15},
        )
        self.assertEqual(rep_res.status_code, 200)
        rep = rep_res.json()

        expected_rev = round(item["selling_price"] * 4, 2)
        expected_cogs = round(item["purchase_price"] * 4, 2)
        expected_gp = round(expected_rev - expected_cogs, 2)
        expected_loss = round(item["purchase_price"] * 1, 2)
        expected_net = round(expected_gp - expected_loss, 2)

        self.assertEqual(rep["sales_summary"]["revenue"], expected_rev)
        self.assertEqual(rep["sales_summary"]["cogs"], expected_cogs)
        self.assertEqual(rep["sales_summary"]["gross_profit"], expected_gp)
        self.assertEqual(rep["sales_summary"]["damaged_loss_value"], expected_loss)
        self.assertEqual(rep["sales_summary"]["net_profit"], expected_net)

        self.assertEqual(len(rep["product_profitability"]), 1)
        self.assertEqual(rep["product_profitability"][0]["gross_profit"], expected_gp)
        self.assertEqual(rep["inventory_health"]["damaged_units"], 1)
        self.assertEqual(rep["cctv_summary"]["unique_visitors"], 1)
        self.assertEqual(rep["cctv_summary"]["estimated_matches"], 1)
        self.assertTrue(len(rep["ai_feedback"]) >= 3)


if __name__ == "__main__":
    unittest.main()

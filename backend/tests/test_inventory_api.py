import tempfile
import unittest
from pathlib import Path
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.api.routes.inventory import get_inventory_service
from app.database.base import Base
from app.database.seed import INITIAL_SAMPLE_PRODUCTS, seed_products_if_empty
from app.main import app
from app.services.inventory_service import InventoryService


class InventoryApiTests(unittest.TestCase):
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

        def override_service():
            db_session = self.SessionTesting()
            try:
                yield InventoryService(db_session)
            finally:
                db_session.close()

        app.dependency_overrides[get_inventory_service] = override_service
        self.client = TestClient(app)

    def tearDown(self) -> None:
        app.dependency_overrides.clear()
        self.engine.dispose()
        self._tmpdir.cleanup()

    def test_seed_count_and_idempotency(self) -> None:
        res = self.client.get("/api/products")
        self.assertEqual(res.status_code, 200)
        items = res.json()
        self.assertEqual(len(items), len(INITIAL_SAMPLE_PRODUCTS))

        # Running seed again should not duplicate or overwrite
        db = self.SessionTesting()
        try:
            added = seed_products_if_empty(db)
            self.assertEqual(added, 0)
        finally:
            db.close()

    def test_search_category_and_low_stock_filters(self) -> None:
        res = self.client.get("/api/products", params={"category": "Chocolates"})
        self.assertEqual(res.status_code, 200)
        self.assertTrue(all(p["category"] == "Chocolates" for p in res.json()))

        res_search = self.client.get("/api/products", params={"search": "Bisleri"})
        self.assertEqual(res_search.status_code, 200)
        self.assertEqual(len(res_search.json()), 1)
        self.assertEqual(res_search.json()[0]["name"], "Bisleri Mineral Water 1L")

        res_low = self.client.get("/api/products", params={"low_stock_only": "true"})
        self.assertEqual(res_low.status_code, 200)
        self.assertTrue(len(res_low.json()) >= 1)
        self.assertTrue(all(p["is_low_stock"] for p in res_low.json()))

    def test_create_update_delete_and_persistence(self) -> None:
        payload = {
            "name": "Amul Butter 100g",
            "category": "Groceries",
            "barcode": "890123499999",
            "purchase_price": 48.0,
            "selling_price": 56.0,
            "stock": 12,
            "low_stock_threshold": 5,
        }
        create_res = self.client.post("/api/products", json=payload)
        self.assertEqual(create_res.status_code, 201)
        created = create_res.json()
        product_id = created["id"]
        self.assertFalse(created["is_low_stock"])

        # Duplicate barcode is rejected
        dup_res = self.client.post("/api/products", json=payload)
        self.assertEqual(dup_res.status_code, 409)

        # Update product
        update_res = self.client.put(
            f"/api/products/{product_id}",
            json={"selling_price": 60.0, "low_stock_threshold": 15},
        )
        self.assertEqual(update_res.status_code, 200)
        updated = update_res.json()
        self.assertEqual(updated["selling_price"], 60.0)
        self.assertTrue(updated["is_low_stock"])

        # Verify persisted via fresh GET
        get_res = self.client.get(f"/api/products/{product_id}")
        self.assertEqual(get_res.status_code, 200)
        self.assertEqual(get_res.json()["selling_price"], 60.0)

        # Delete product
        del_res = self.client.delete(f"/api/products/{product_id}")
        self.assertEqual(del_res.status_code, 204)
        self.assertEqual(self.client.get(f"/api/products/{product_id}").status_code, 404)

    def test_stock_in_and_stock_out_validation(self) -> None:
        products = self.client.get("/api/products").json()
        target = products[0]
        initial_stock = target["stock"]

        # Stock in
        in_res = self.client.post(
            f"/api/products/{target['id']}/stock",
            json={"operation": "in", "quantity": 10},
        )
        self.assertEqual(in_res.status_code, 200)
        self.assertEqual(in_res.json()["stock"], initial_stock + 10)

        # Stock out valid
        out_res = self.client.post(
            f"/api/products/{target['id']}/stock",
            json={"operation": "out", "quantity": 5},
        )
        self.assertEqual(out_res.status_code, 200)
        self.assertEqual(out_res.json()["stock"], initial_stock + 5)

        # Stock out exceeding available stock fails cleanly
        bad_out_res = self.client.post(
            f"/api/products/{target['id']}/stock",
            json={"operation": "out", "quantity": initial_stock + 100},
        )
        self.assertEqual(bad_out_res.status_code, 400)

        # Zero / negative quantity rejected by schema validation
        invalid_qty = self.client.post(
            f"/api/products/{target['id']}/stock",
            json={"operation": "in", "quantity": 0},
        )
        self.assertEqual(invalid_qty.status_code, 422)

    def test_summary_endpoint(self) -> None:
        res = self.client.get("/api/inventory/summary")
        self.assertEqual(res.status_code, 200)
        summary = res.json()
        self.assertEqual(summary["total_products"], len(INITIAL_SAMPLE_PRODUCTS))
        self.assertGreater(summary["total_stock_units"], 0)
        self.assertGreater(summary["total_inventory_value"], 0)
        self.assertGreaterEqual(summary["low_stock_count"], 1)
        self.assertIn("Chocolates", summary["categories"])
        self.assertIn("General Store", summary["categories"])


if __name__ == "__main__":
    unittest.main()

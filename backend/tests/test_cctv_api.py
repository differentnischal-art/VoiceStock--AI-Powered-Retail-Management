import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
import cv2
import numpy as np
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

import app.services.cctv_service as cctv_service_module
from app.api.routes.cctv import get_cctv_service
from app.api.routes.inventory import get_inventory_service
from app.api.routes.retail import get_billing_service
from app.database.base import Base
from app.database.seed import seed_products_if_empty
from app.main import app
from app.models.cctv import CCTVVideo, CCTVVisit
from app.services.billing_service import BillingService
from app.services.cctv_service import CCTVService
from app.services.inventory_service import InventoryService


def _create_dummy_video(path: Path, frames: int = 12, fps: float = 10.0) -> None:
    fourcc = cv2.VideoWriter_fourcc(*"mp4v")
    writer = cv2.VideoWriter(str(path), fourcc, fps, (320, 240))
    for i in range(frames):
        frame = np.zeros((240, 320, 3), dtype=np.uint8)
        y = 30 + i * 10
        cv2.rectangle(frame, (120, y), (180, min(230, y + 80)), (200, 200, 200), -1)
        writer.write(frame)
    writer.release()


class CCTVApiTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmpdir = tempfile.TemporaryDirectory()
        self.db_path = Path(self._tmpdir.name) / "test_cctv.db"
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

        self._orig_session_local = cctv_service_module.SessionLocal
        cctv_service_module.SessionLocal = self.SessionTesting

        def override_cctv():
            s = self.SessionTesting()
            try:
                yield CCTVService(s)
            finally:
                s.close()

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

        app.dependency_overrides[get_cctv_service] = override_cctv
        app.dependency_overrides[get_inventory_service] = override_inventory
        app.dependency_overrides[get_billing_service] = override_billing
        self.client = TestClient(app)

    def tearDown(self) -> None:
        app.dependency_overrides.clear()
        cctv_service_module.SessionLocal = self._orig_session_local
        self.engine.dispose()
        self._tmpdir.cleanup()

    def test_upload_process_and_delete_video(self) -> None:
        video_file = Path(self._tmpdir.name) / "demo_shop.mp4"
        _create_dummy_video(video_file)

        with video_file.open("rb") as fh:
            res = self.client.post(
                "/api/cctv/videos/upload",
                files={"file": ("demo_shop.mp4", fh, "video/mp4")},
                data={"entry_line_ratio": "0.5"},
            )
        self.assertEqual(res.status_code, 202)
        uploaded = res.json()
        video_id = uploaded["id"]

        detail = self.client.get(f"/api/cctv/videos/{video_id}")
        self.assertEqual(detail.status_code, 200)
        detail_json = detail.json()
        self.assertEqual(detail_json["status"], "completed")
        self.assertEqual(detail_json["progress"], 100)
        self.assertTrue(detail_json["has_annotated_video"])

        stream_res = self.client.get(f"/api/cctv/videos/{video_id}/stream")
        self.assertEqual(stream_res.status_code, 200)

        ann_res = self.client.get(f"/api/cctv/videos/{video_id}/annotated")
        self.assertEqual(ann_res.status_code, 200)
        self.assertGreater(len(ann_res.content), 0)

        del_res = self.client.delete(f"/api/cctv/videos/{video_id}")
        self.assertEqual(del_res.status_code, 204)

    def test_tracker_line_crossing_and_occlusion_id_consistency(self) -> None:
        from app.services.cv_analyzer import ByteTrackStyleTracker

        tracker = ByteTrackStyleTracker(line_y=200.0, frame_height=400.0)
        # Track 1 starts outside (y2=150) and crosses inside (y2=240)
        # Track 2 starts already inside (y2=280) and stays inside -> must NOT count as entry
        for step_idx, (y1_bottom, y2_bottom, occluded) in enumerate(
            [
                (140, 280, False),
                (165, 285, False),
                (195, 290, True),   # Track 1 briefly occluded
                (230, 292, True),   # Still occluded
                (250, 295, False),  # Track 1 reappears inside -> keeps same ID & triggers ENTRY
                (255, 295, False),
            ]
        ):
            dets = [(np.array([200, y2_bottom - 80, 250, y2_bottom], dtype=np.float32), 0.85)]
            if not occluded:
                dets.append((np.array([50, y1_bottom - 80, 100, y1_bottom], dtype=np.float32), 0.80))
            tracker.update(dets, ts_sec=step_idx * 0.1)

        tracks = tracker.finalize(min_hits=3)
        self.assertEqual(len(tracks), 2)
        entered_tracks = [t for t in tracks if t.entered]
        zone_only_tracks = [t for t in tracks if not t.entered and not t.exited]
        self.assertEqual(len(entered_tracks), 1)
        self.assertEqual(len(zone_only_tracks), 1)

    def test_reid_prevents_duplicate_visitor_on_reentry_and_blocks_false_merges(self) -> None:
        from app.services.cv_analyzer import ByteTrackStyleTracker, _consolidate_visitors

        # Build synthetic frame with Person A (blue top, green pants) & Person B (red top, yellow pants)
        frame_a = np.zeros((300, 300, 3), dtype=np.uint8)
        frame_a[60:140, 80:140] = (200, 50, 20)    # Blue upper torso (BGR)
        frame_a[140:220, 80:140] = (30, 180, 40)   # Green lower body (BGR)

        frame_b = np.zeros((300, 300, 3), dtype=np.uint8)
        frame_b[60:140, 180:240] = (20, 30, 210)   # Red upper torso (BGR)
        frame_b[140:220, 180:240] = (20, 200, 220) # Yellow lower body (BGR)

        box_a = np.array([80, 40, 140, 230], dtype=np.float32)
        box_b = np.array([180, 40, 240, 230], dtype=np.float32)

        tracker = ByteTrackStyleTracker(
            line_y=150.0,
            frame_height=300.0,
            max_missed=2,
            min_confirm_hits=3,
            reid_similarity_threshold=0.78,
            reid_max_gap_seconds=60.0,
        )

        # 1. Person A appears for 4 frames, then leaves frame completely for 5 frames (> max_missed=2)
        for i in range(4):
            tracker.update([(box_a, 0.9)], ts_sec=i * 0.2, frame=frame_a)
        for i in range(4, 9):
            tracker.update([], ts_sec=i * 0.2, frame=frame_a)

        # 2. Person A re-enters -> ByteTrack spawns a new raw track ID, Re-ID merges into Visitor #1
        for i in range(9, 13):
            tracker.update([(box_a, 0.9)], ts_sec=i * 0.2, frame=frame_a)

        # 3. Person B (different appearance) appears at same time -> must NOT merge with Visitor #1
        for i in range(13, 17):
            tracker.update([(box_a, 0.9), (box_b, 0.9)], ts_sec=i * 0.2, frame=np.maximum(frame_a, frame_b))

        confirmed = tracker.finalize(min_hits=3)
        visits = _consolidate_visitors(confirmed)

        # Raw ByteTrack IDs = 3 (A session 1, A session 2, B), Unique Visitors = 2 (A and B)
        self.assertEqual(len(confirmed), 3)
        self.assertEqual(len(visits), 2)
        self.assertEqual(visits[0].session_count, 2)
        self.assertIsNotNone(visits[0].sessions[1].reid_similarity)
        self.assertEqual(visits[1].session_count, 1)

    def test_reconciliation_and_combined_daily_report(self) -> None:
        # 1. Record a real checkout transaction
        products = self.client.get("/api/products").json()
        item = products[0]
        tx_res = self.client.post(
            "/api/checkout",
            json={
                "items": [{"product_id": item["id"], "quantity": 2}],
                "payment_method": "Cash",
            },
        )
        self.assertEqual(tx_res.status_code, 201)
        tx = tx_res.json()

        # 2. Persist 2 CCTV visits on today's date (1 near tx, 1 far from tx)
        now_utc = datetime.now(timezone.utc)
        today_str = now_utc.date().isoformat()
        db = self.SessionTesting()
        try:
            video = CCTVVideo(
                filename="shop.mp4",
                stored_path="shop.mp4",
                recorded_at=now_utc - timedelta(hours=2),
                status="completed",
                detector_used="YOLOv8n + ByteTrack-IoU",
                total_visitors=2,
                total_entries=2,
                total_exits=1,
                avg_duration_seconds=45.0,
            )
            db.add(video)
            db.flush()
            db.add_all(
                [
                    CCTVVisit(
                        video_id=video.id,
                        track_id=1,
                        entered_at=now_utc - timedelta(minutes=2),
                        exited_at=now_utc - timedelta(minutes=1),
                        duration_seconds=60.0,
                        entry_offset_sec=10.0,
                        exit_offset_sec=70.0,
                        crossed_entry_line=True,
                        direction="both",
                    ),
                    CCTVVisit(
                        video_id=video.id,
                        track_id=2,
                        entered_at=now_utc - timedelta(hours=3),
                        exited_at=now_utc - timedelta(hours=3) + timedelta(seconds=30),
                        duration_seconds=30.0,
                        entry_offset_sec=100.0,
                        exit_offset_sec=130.0,
                        crossed_entry_line=True,
                        direction="entry",
                    ),
                ]
            )
            db.commit()
        finally:
            db.close()

        rec = self.client.get(
            "/api/cctv/reconciliation",
            params={"date": today_str, "window_minutes": 15},
        )
        self.assertEqual(rec.status_code, 200)
        rec_data = rec.json()
        self.assertEqual(rec_data["total_detected_visitors"], 2)
        self.assertEqual(rec_data["total_recorded_transactions"], 1)
        self.assertEqual(rec_data["estimated_matches"], 1)
        self.assertEqual(rec_data["visits_without_transactions"], 1)
        self.assertEqual(rec_data["transactions_without_visits"], 0)

        rep = self.client.get(
            "/api/cctv/daily-report",
            params={"date": today_str, "window_minutes": 15},
        )
        self.assertEqual(rep.status_code, 200)
        rep_data = rep.json()
        self.assertEqual(rep_data["total_visitors"], 2)
        self.assertEqual(rep_data["total_transactions"], 1)
        self.assertEqual(rep_data["total_sales"], tx["total"])
        self.assertIn("estimated", rep_data["visitor_vs_transaction"]["disclaimer"].lower())
        self.assertIn(today_str, rep_data["daily_summary_text"])


if __name__ == "__main__":
    unittest.main()

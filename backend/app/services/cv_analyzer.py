import os
import shutil
import subprocess
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable
import cv2
import numpy as np
from scipy.optimize import linear_sum_assignment

# Keep Ultralytics config inside workspace data dir to avoid user-profile permission issues
_PROJECT_ROOT = Path(__file__).resolve().parents[3]
_ULTRALYTICS_DIR = _PROJECT_ROOT / "data" / ".ultralytics"
_ULTRALYTICS_DIR.mkdir(parents=True, exist_ok=True)
os.environ.setdefault("YOLO_CONFIG_DIR", str(_ULTRALYTICS_DIR))

_PALETTE = [
    (37, 99, 235),   # Blue
    (16, 185, 129),  # Emerald
    (245, 158, 11),  # Amber
    (236, 72, 153),  # Pink
    (139, 92, 246),  # Violet
    (6, 182, 212),   # Cyan
    (239, 68, 68),   # Red
]


@dataclass
class AppearanceSignature:
    upper_vec: np.ndarray
    lower_vec: np.ndarray
    height: float


@dataclass
class TrackSessionResult:
    raw_track_id: int
    entry_offset_sec: float
    exit_offset_sec: float
    duration_seconds: float
    crossed_entry_line: bool
    direction: str
    reid_similarity: float | None = None


@dataclass
class TrackedVisitResult:
    track_id: int  # Unique visitor ID
    entry_offset_sec: float
    exit_offset_sec: float
    duration_seconds: float
    crossed_entry_line: bool
    direction: str
    session_count: int = 1
    sessions: list[TrackSessionResult] = field(default_factory=list)


@dataclass
class VideoAnalysisResult:
    duration_seconds: float
    fps: float
    frame_count: int
    detector_used: str
    raw_track_count: int
    total_visitors: int
    total_entries: int
    total_exits: int
    avg_duration_seconds: float
    visits: list[TrackedVisitResult]
    annotated_path: str | None = None


def _compute_iou(box_a: np.ndarray, box_b: np.ndarray) -> float:
    x1 = max(box_a[0], box_b[0])
    y1 = max(box_a[1], box_b[1])
    x2 = min(box_a[2], box_b[2])
    y2 = min(box_a[3], box_b[3])
    inter_w = max(0.0, x2 - x1)
    inter_h = max(0.0, y2 - y1)
    inter = inter_w * inter_h
    if inter <= 0.0:
        return 0.0
    area_a = max(0.0, (box_a[2] - box_a[0]) * (box_a[3] - box_a[1]))
    area_b = max(0.0, (box_b[2] - box_b[0]) * (box_b[3] - box_b[1]))
    union = area_a + area_b - inter
    return float(inter / union) if union > 0.0 else 0.0


def _box_center(box: np.ndarray) -> tuple[float, float]:
    return float((box[0] + box[2]) * 0.5), float((box[1] + box[3]) * 0.5)


def _filter_detections(
    detections: list[tuple[np.ndarray, float]],
    min_w: float = 16.0,
    min_h: float = 30.0,
    dup_iou: float = 0.75,
) -> list[tuple[np.ndarray, float]]:
    valid = [
        (box, conf)
        for box, conf in detections
        if (box[2] - box[0]) >= min_w and (box[3] - box[1]) >= min_h
    ]
    valid.sort(key=lambda item: item[1], reverse=True)
    kept: list[tuple[np.ndarray, float]] = []
    for box, conf in valid:
        if all(_compute_iou(box, k_box) < dup_iou for k_box, _ in kept):
            kept.append((box, conf))
    return kept


def _hsv_part_descriptor(bgr_crop: np.ndarray) -> np.ndarray:
    hsv = cv2.cvtColor(bgr_crop, cv2.COLOR_BGR2HSV)
    hs_hist = cv2.calcHist([hsv], [0, 1], None, [12, 8], [0, 180, 0, 256]).flatten()
    v_hist = cv2.calcHist([hsv], [2], None, [8], [0, 256]).flatten()
    vec = np.concatenate([hs_hist, v_hist]).astype(np.float32)
    norm = float(np.linalg.norm(vec))
    return (vec / norm) if norm > 1e-6 else vec


def extract_appearance_signature(
    frame: np.ndarray,
    box: np.ndarray,
    all_boxes: list[np.ndarray],
) -> AppearanceSignature | None:
    """Extract non-facial upper-torso + lower-body clothing appearance descriptor."""
    fh, fw = frame.shape[:2]
    x1 = max(0, int(round(box[0])))
    y1 = max(0, int(round(box[1])))
    x2 = min(fw, int(round(box[2])))
    y2 = min(fh, int(round(box[3])))
    bw = x2 - x1
    bh = y2 - y1
    if bw < 20 or bh < 44:
        return None

    # Skip heavily occluded crops so background shopper clothing does not corrupt prototype
    for other in all_boxes:
        if other is box:
            continue
        if _compute_iou(box, other) >= 0.30:
            return None

    inset = int(round(bw * 0.14))
    cx1 = min(x2 - 4, x1 + inset)
    cx2 = max(cx1 + 4, x2 - inset)

    # Upper torso (20%-55% height, excluding head/face) & lower body (55%-92% height)
    u_y1 = y1 + int(round(bh * 0.20))
    u_y2 = y1 + int(round(bh * 0.55))
    l_y1 = u_y2
    l_y2 = y1 + int(round(bh * 0.92))

    if u_y2 - u_y1 < 8 or l_y2 - l_y1 < 8:
        return None

    upper_crop = frame[u_y1:u_y2, cx1:cx2]
    lower_crop = frame[l_y1:l_y2, cx1:cx2]
    if upper_crop.size == 0 or lower_crop.size == 0:
        return None

    return AppearanceSignature(
        upper_vec=_hsv_part_descriptor(upper_crop),
        lower_vec=_hsv_part_descriptor(lower_crop),
        height=float(bh),
    )


def compare_signatures(
    sig_a: AppearanceSignature,
    sig_b: AppearanceSignature,
) -> tuple[float, float, float]:
    """Return (combined_similarity, upper_similarity, lower_similarity)."""
    upper_sim = float(np.dot(sig_a.upper_vec, sig_b.upper_vec))
    lower_sim = float(np.dot(sig_a.lower_vec, sig_b.lower_vec))
    combined = 0.55 * upper_sim + 0.45 * lower_sim
    return combined, upper_sim, lower_sim


@dataclass
class _VisitorProfile:
    visitor_id: int
    first_seen_sec: float
    last_seen_sec: float
    active_raw_track_id: int | None
    signatures: list[AppearanceSignature] = field(default_factory=list)


@dataclass
class _TrackState:
    track_id: int
    box: np.ndarray
    conf: float
    velocity: np.ndarray
    first_seen_sec: float
    last_seen_sec: float
    entry_sec: float | None
    exit_sec: float | None
    stable_side: str | None
    entered: bool = False
    exited: bool = False
    entry_count: int = 0
    exit_count: int = 0
    last_event: str | None = None
    last_event_sec: float = -10.0
    hits: int = 1
    missed: int = 0
    visitor_id: int | None = None
    reid_similarity: float | None = None
    signatures: list[AppearanceSignature] = field(default_factory=list)


class VisitorReIDRegistry:
    """Maintains unique visitor identities separately from temporary ByteTrack IDs."""

    def __init__(
        self,
        similarity_threshold: float = 0.78,
        max_gap_seconds: float = 120.0,
    ) -> None:
        self.similarity_threshold = similarity_threshold
        self.max_gap_seconds = max_gap_seconds
        self._next_visitor_id = 1
        self.visitors: dict[int, _VisitorProfile] = {}

    def assign_visitor(self, track: _TrackState) -> int:
        if track.visitor_id is not None:
            return track.visitor_id

        best_visitor_id: int | None = None
        best_score = -1.0

        if track.signatures:
            for vid, profile in self.visitors.items():
                # Rule 1: Never merge with a visitor currently active in another track
                if profile.active_raw_track_id is not None:
                    continue

                # Rule 2: Temporal non-overlap & configurable disappearance window
                gap = track.first_seen_sec - profile.last_seen_sec
                if gap < -0.25 or gap > self.max_gap_seconds:
                    continue

                if not profile.signatures:
                    continue

                # Compare against best matching gallery signature of this visitor
                local_best = -1.0
                for cand_sig in track.signatures:
                    for gal_sig in profile.signatures:
                        h_ratio = cand_sig.height / max(1.0, gal_sig.height)
                        if h_ratio < 0.62 or h_ratio > 1.60:
                            continue
                        comb, up, lo = compare_signatures(cand_sig, gal_sig)
                        min_upper = max(0.62, self.similarity_threshold - 0.12)
                        min_lower = max(0.60, self.similarity_threshold - 0.14)
                        if (
                            comb >= self.similarity_threshold
                            and up >= min_upper
                            and lo >= min_lower
                            and comb > local_best
                        ):
                            local_best = comb

                if local_best > best_score:
                    best_score = local_best
                    best_visitor_id = vid

        if best_visitor_id is not None:
            profile = self.visitors[best_visitor_id]
            profile.active_raw_track_id = track.track_id
            profile.last_seen_sec = max(profile.last_seen_sec, track.last_seen_sec)
            for s in track.signatures:
                if len(profile.signatures) < 6:
                    profile.signatures.append(s)
            track.visitor_id = best_visitor_id
            track.reid_similarity = round(best_score, 3)
            return best_visitor_id

        # Create a brand-new unique visitor record
        vid = self._next_visitor_id
        self._next_visitor_id += 1
        self.visitors[vid] = _VisitorProfile(
            visitor_id=vid,
            first_seen_sec=track.first_seen_sec,
            last_seen_sec=track.last_seen_sec,
            active_raw_track_id=track.track_id,
            signatures=list(track.signatures[:6]),
        )
        track.visitor_id = vid
        track.reid_similarity = None
        return vid

    def update_visitor_observation(
        self, track: _TrackState, sig: AppearanceSignature | None
    ) -> None:
        if track.visitor_id is None:
            return
        profile = self.visitors.get(track.visitor_id)
        if profile is None:
            return
        profile.last_seen_sec = max(profile.last_seen_sec, track.last_seen_sec)
        if sig is not None and len(profile.signatures) < 6:
            profile.signatures.append(sig)

    def release_track(self, track: _TrackState) -> None:
        if track.visitor_id is None:
            return
        profile = self.visitors.get(track.visitor_id)
        if profile is not None and profile.active_raw_track_id == track.track_id:
            profile.active_raw_track_id = None
            profile.last_seen_sec = max(profile.last_seen_sec, track.last_seen_sec)


class ByteTrackStyleTracker:
    """Two-stage (high/low confidence) ByteTrack-style tracker with Re-ID consolidation."""

    def __init__(
        self,
        line_y: float,
        frame_height: float,
        high_thresh: float = 0.35,
        low_thresh: float = 0.15,
        max_missed: int = 30,
        min_confirm_hits: int = 3,
        reid_similarity_threshold: float = 0.78,
        reid_max_gap_seconds: float = 120.0,
    ) -> None:
        self.line_y = line_y
        self.margin = max(8.0, float(frame_height) * 0.018)
        self.high_thresh = high_thresh
        self.low_thresh = low_thresh
        self.max_missed = max_missed
        self.min_confirm_hits = min_confirm_hits
        self._next_id = 1
        self.active_tracks: list[_TrackState] = []
        self.finished_tracks: list[_TrackState] = []
        self.registry = VisitorReIDRegistry(
            similarity_threshold=reid_similarity_threshold,
            max_gap_seconds=reid_max_gap_seconds,
        )

    def _zone(self, box: np.ndarray) -> str | None:
        anchor_y = float(box[3])
        if anchor_y < self.line_y - self.margin:
            return "outside"
        if anchor_y > self.line_y + self.margin:
            return "inside"
        return None

    def _associate(
        self,
        track_indices: list[int],
        detections: list[tuple[np.ndarray, float]],
    ) -> tuple[list[tuple[int, int]], list[int], list[int]]:
        if not track_indices or not detections:
            return [], track_indices, list(range(len(detections)))

        cost = np.full((len(track_indices), len(detections)), 1e3, dtype=np.float32)
        for r, t_idx in enumerate(track_indices):
            track = self.active_tracks[t_idx]
            step_scale = min(track.missed + 1, 4)
            pred_box = track.box + track.velocity * step_scale
            px, py = _box_center(pred_box)
            ph = max(1.0, float(pred_box[3] - pred_box[1]))
            pw = max(1.0, float(pred_box[2] - pred_box[0]))
            diag = max(30.0, float(np.hypot(pw, ph)))

            for c, (det_box, _) in enumerate(detections):
                dh = max(1.0, float(det_box[3] - det_box[1]))
                scale_ratio = ph / dh
                if scale_ratio < 0.4 or scale_ratio > 2.5:
                    continue

                iou = _compute_iou(pred_box, det_box)
                dx, dy = _box_center(det_box)
                norm_dist = float(np.hypot(px - dx, py - dy) / diag)

                if iou >= 0.15 or norm_dist <= 0.65:
                    cost[r, c] = 0.65 * (1.0 - iou) + 0.35 * min(1.0, norm_dist)

        rows, cols = linear_sum_assignment(cost)
        matched: list[tuple[int, int]] = []
        unmatched_tracks = set(track_indices)
        unmatched_dets = set(range(len(detections)))

        for r, c in zip(rows, cols):
            if cost[r, c] < 0.85:
                t_idx = track_indices[r]
                matched.append((t_idx, c))
                unmatched_tracks.discard(t_idx)
                unmatched_dets.discard(c)

        return matched, sorted(unmatched_tracks), sorted(unmatched_dets)

    def _update_track(
        self,
        track: _TrackState,
        new_box: np.ndarray,
        conf: float,
        ts_sec: float,
        frame: np.ndarray | None,
        all_boxes: list[np.ndarray],
    ) -> None:
        delta = new_box - track.box
        track.velocity = track.velocity * 0.6 + delta * 0.4
        track.box = new_box
        track.conf = conf
        track.last_seen_sec = ts_sec
        track.hits += 1
        track.missed = 0

        sig: AppearanceSignature | None = None
        if frame is not None and conf >= 0.35 and len(track.signatures) < 5:
            sig = extract_appearance_signature(frame, new_box, all_boxes)
            if sig is not None:
                track.signatures.append(sig)

        if track.hits >= self.min_confirm_hits:
            if track.visitor_id is None:
                self.registry.assign_visitor(track)
            else:
                self.registry.update_visitor_observation(track, sig)

        new_zone = self._zone(new_box)
        if new_zone is not None:
            if track.stable_side is None:
                track.stable_side = new_zone
            elif track.stable_side == "outside" and new_zone == "inside":
                track.stable_side = "inside"
                track.entered = True
                track.entry_count += 1
                track.last_event = "ENTRY"
                track.last_event_sec = ts_sec
                if track.entry_sec is None:
                    track.entry_sec = ts_sec
            elif track.stable_side == "inside" and new_zone == "outside":
                track.stable_side = "outside"
                track.exited = True
                track.exit_count += 1
                track.last_event = "EXIT"
                track.last_event_sec = ts_sec
                track.exit_sec = ts_sec

    def update(
        self,
        detections: list[tuple[np.ndarray, float]],
        ts_sec: float,
        frame: np.ndarray | None = None,
    ) -> list[_TrackState]:
        all_boxes = [box for box, _ in detections]
        high_dets = [
            (box, conf) for box, conf in detections if conf >= self.high_thresh
        ]
        low_dets = [
            (box, conf)
            for box, conf in detections
            if self.low_thresh <= conf < self.high_thresh
        ]

        all_track_indices = list(range(len(self.active_tracks)))
        matched_hi, unmatched_tracks, unmatched_hi_dets = self._associate(
            all_track_indices, high_dets
        )
        for t_idx, d_idx in matched_hi:
            box, conf = high_dets[d_idx]
            self._update_track(
                self.active_tracks[t_idx], box, conf, ts_sec, frame, all_boxes
            )

        matched_lo, remaining_unmatched, _ = self._associate(
            unmatched_tracks, low_dets
        )
        for t_idx, d_idx in matched_lo:
            box, conf = low_dets[d_idx]
            self._update_track(
                self.active_tracks[t_idx], box, conf, ts_sec, frame, all_boxes
            )

        still_active: list[_TrackState] = []
        for idx, track in enumerate(self.active_tracks):
            if idx in remaining_unmatched:
                track.missed += 1
            if track.missed <= self.max_missed:
                still_active.append(track)
            else:
                self.registry.release_track(track)
                self.finished_tracks.append(track)
        self.active_tracks = still_active

        for d_idx in unmatched_hi_dets:
            box, conf = high_dets[d_idx]
            sigs: list[AppearanceSignature] = []
            if frame is not None:
                sig = extract_appearance_signature(frame, box, all_boxes)
                if sig is not None:
                    sigs.append(sig)
            self.active_tracks.append(
                _TrackState(
                    track_id=self._next_id,
                    box=box,
                    conf=conf,
                    velocity=np.zeros(4, dtype=np.float32),
                    first_seen_sec=ts_sec,
                    last_seen_sec=ts_sec,
                    entry_sec=None,
                    exit_sec=None,
                    stable_side=self._zone(box),
                    entered=False,
                    exited=False,
                    signatures=sigs,
                )
            )
            self._next_id += 1

        return [t for t in self.active_tracks if t.missed == 0]

    def finalize(self, min_hits: int = 3) -> list[_TrackState]:
        for t in self.active_tracks:
            self.registry.release_track(t)
        all_tracks = self.finished_tracks + self.active_tracks
        confirmed = [t for t in all_tracks if t.hits >= min_hits]
        for t in confirmed:
            if t.visitor_id is None:
                self.registry.assign_visitor(t)
        return confirmed


def _consolidate_visitors(confirmed_tracks: list[_TrackState]) -> list[TrackedVisitResult]:
    """Group all raw ByteTrack sessions by unique visitor ID."""
    grouped: dict[int, list[_TrackState]] = {}
    for t in confirmed_tracks:
        vid = t.visitor_id if t.visitor_id is not None else t.track_id
        grouped.setdefault(vid, []).append(t)

    results: list[TrackedVisitResult] = []
    for vid in sorted(grouped.keys()):
        sessions = sorted(grouped[vid], key=lambda s: s.first_seen_sec)
        session_records: list[TrackSessionResult] = []
        total_dur = 0.0
        any_entry = False
        any_exit = False
        first_entry: float | None = None
        last_exit: float | None = None

        for s in sessions:
            s_entry = round(
                s.entry_sec if s.entry_sec is not None else s.first_seen_sec, 2
            )
            s_exit = round(
                s.exit_sec if s.exit_sec is not None else s.last_seen_sec, 2
            )
            s_dur = round(max(1.0, s.last_seen_sec - s.first_seen_sec), 2)
            total_dur += s_dur

            if s.entered and s.exited:
                s_dir = "both"
            elif s.entered:
                s_dir = "entry"
            elif s.exited:
                s_dir = "exit"
            else:
                s_dir = "zone"

            if s.entered:
                any_entry = True
            if s.exited:
                any_exit = True
            if first_entry is None:
                first_entry = s_entry
            last_exit = s_exit

            session_records.append(
                TrackSessionResult(
                    raw_track_id=s.track_id,
                    entry_offset_sec=s_entry,
                    exit_offset_sec=s_exit,
                    duration_seconds=s_dur,
                    crossed_entry_line=(s.entered or s.exited),
                    direction=s_dir,
                    reid_similarity=s.reid_similarity,
                )
            )

        if any_entry and any_exit:
            v_dir = "both"
        elif any_entry:
            v_dir = "entry"
        elif any_exit:
            v_dir = "exit"
        else:
            v_dir = "zone"

        results.append(
            TrackedVisitResult(
                track_id=vid,
                entry_offset_sec=first_entry or 0.0,
                exit_offset_sec=last_exit or 0.0,
                duration_seconds=round(total_dur, 2),
                crossed_entry_line=(any_entry or any_exit),
                direction=v_dir,
                session_count=len(session_records),
                sessions=session_records,
            )
        )

    return results


def _load_yolo_model():
    try:
        from ultralytics import YOLO  # type: ignore

        weights_path = _PROJECT_ROOT / "yolov8n.pt"
        model_arg = str(weights_path) if weights_path.exists() else "yolov8n.pt"
        return YOLO(model_arg)
    except Exception:
        return None


def _detect_people_hog(
    hog: cv2.HOGDescriptor, frame: np.ndarray
) -> list[tuple[np.ndarray, float]]:
    rects, weights = hog.detectMultiScale(
        frame,
        winStride=(8, 8),
        padding=(8, 8),
        scale=1.05,
    )
    detections: list[tuple[np.ndarray, float]] = []
    for idx, (x, y, w, h) in enumerate(rects):
        conf = float(weights[idx]) if idx < len(weights) else 0.5
        norm_conf = float(min(0.95, max(0.3, 0.4 + conf * 0.2)))
        detections.append(
            (np.array([x, y, x + w, y + h], dtype=np.float32), norm_conf)
        )
    return detections


def _draw_annotations(
    frame: np.ndarray,
    visible_tracks: list[_TrackState],
    line_y: float,
    ts_sec: float,
    unique_visitors: int,
    raw_tracks: int,
    total_entries: int,
    total_exits: int,
    detector_label: str,
    out_size: tuple[int, int],
) -> np.ndarray:
    h, w = frame.shape[:2]
    out_w, out_h = out_size
    scale_x = out_w / float(w)
    scale_y = out_h / float(h)

    canvas = cv2.resize(frame, (out_w, out_h)) if (w != out_w or h != out_h) else frame.copy()

    scaled_line_y = int(round(line_y * scale_y))
    cv2.line(canvas, (0, scaled_line_y), (out_w, scaled_line_y), (0, 191, 255), 2)
    cv2.putText(
        canvas,
        "VIRTUAL ENTRY LINE",
        (12, max(20, scaled_line_y - 8)),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.52,
        (0, 191, 255),
        2,
        cv2.LINE_AA,
    )

    for track in visible_tracks:
        x1 = int(round(track.box[0] * scale_x))
        y1 = int(round(track.box[1] * scale_y))
        x2 = int(round(track.box[2] * scale_x))
        y2 = int(round(track.box[3] * scale_y))
        display_id = track.visitor_id if track.visitor_id is not None else track.track_id
        color = _PALETTE[(display_id - 1) % len(_PALETTE)]
        bgr = (color[2], color[1], color[0])

        cv2.rectangle(canvas, (x1, y1), (x2, y2), bgr, 2)
        anchor_x = (x1 + x2) // 2
        cv2.circle(canvas, (anchor_x, y2), 4, bgr, -1)

        if track.visitor_id is not None:
            label = f"V#{track.visitor_id} (T#{track.track_id}) {track.conf:.2f}"
        else:
            label = f"T#{track.track_id} {track.conf:.2f}"
        if track.last_event and (ts_sec - track.last_event_sec) <= 1.8:
            label = f"{label} [{track.last_event}]"

        (tw, th), _ = cv2.getTextSize(label, cv2.FONT_HERSHEY_SIMPLEX, 0.48, 1)
        top_y = max(th + 8, y1)
        cv2.rectangle(canvas, (x1, top_y - th - 8), (x1 + tw + 10, top_y), bgr, -1)
        cv2.putText(
            canvas,
            label,
            (x1 + 5, top_y - 5),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.48,
            (255, 255, 255),
            1,
            cv2.LINE_AA,
        )

    cv2.rectangle(canvas, (0, 0), (out_w, 34), (15, 23, 42), -1)
    hud_text = (
        f"{detector_label} | t={ts_sec:05.1f}s | "
        f"Unique Visitors: {unique_visitors} (Raw Tracks: {raw_tracks}) | "
        f"Entries: {total_entries} | Exits: {total_exits}"
    )
    cv2.putText(
        canvas,
        hud_text,
        (10, 23),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.48,
        (241, 245, 249),
        1,
        cv2.LINE_AA,
    )
    return canvas


def _transcode_to_h264(raw_path: Path, final_path: Path) -> str:
    ffmpeg_bin = shutil.which("ffmpeg")
    if ffmpeg_bin:
        try:
            subprocess.run(
                [
                    ffmpeg_bin,
                    "-y",
                    "-i",
                    str(raw_path),
                    "-vcodec",
                    "libx264",
                    "-pix_fmt",
                    "yuv420p",
                    "-preset",
                    "veryfast",
                    "-crf",
                    "26",
                    "-movflags",
                    "+faststart",
                    str(final_path),
                ],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            if final_path.exists() and final_path.stat().st_size > 0:
                raw_path.unlink(missing_ok=True)
                return str(final_path)
        except Exception:
            pass
    raw_path.replace(final_path)
    return str(final_path)


def analyze_cctv_video(
    video_path: str | Path,
    entry_line_ratio: float = 0.5,
    target_sample_fps: float = 10.0,
    reid_similarity_threshold: float = 0.78,
    reid_max_gap_seconds: float = 120.0,
    annotated_output_path: str | Path | None = None,
    progress_callback: Callable[[int], None] | None = None,
) -> VideoAnalysisResult:
    """Analyze shop footage with ByteTrack tracking + non-facial appearance Re-ID."""
    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        raise ValueError(f"Unable to open video file: {video_path}")

    writer = None
    raw_annotated_path: Path | None = None
    final_annotated_path: str | None = None

    try:
        raw_fps = float(cap.get(cv2.CAP_PROP_FPS) or 0.0)
        fps = raw_fps if raw_fps > 0.1 else 25.0
        frame_count = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 640)
        height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 480)

        yolo_model = _load_yolo_model()
        if yolo_model is not None:
            detector_used = "YOLOv8n + ByteTrack + Re-ID"
            hog = None
            infer_imgsz = 960 if width >= 1280 else 640
        else:
            detector_used = "OpenCV HOG + ByteTrack + Re-ID"
            hog = cv2.HOGDescriptor()
            hog.setSVMDetector(cv2.HOGDescriptor_getDefaultPeopleDetector())
            infer_imgsz = 640

        line_y = float(height) * float(entry_line_ratio)
        step = max(1, int(round(fps / target_sample_fps)))
        expected_samples = max(1, frame_count // step) if frame_count > 0 else 10
        min_hits = 3 if expected_samples >= 5 else 2

        tracker = ByteTrackStyleTracker(
            line_y=line_y,
            frame_height=float(height),
            min_confirm_hits=min_hits,
            reid_similarity_threshold=reid_similarity_threshold,
            reid_max_gap_seconds=reid_max_gap_seconds,
        )

        out_fps = max(1.0, fps / step)
        out_w = min(width, 960)
        out_h = max(120, int(round(height * (out_w / float(width)))))
        out_w = out_w - (out_w % 2)
        out_h = out_h - (out_h % 2)

        if annotated_output_path is not None:
            final_path_obj = Path(annotated_output_path)
            final_path_obj.parent.mkdir(parents=True, exist_ok=True)
            raw_annotated_path = final_path_obj.with_suffix(".raw.mp4")
            writer = cv2.VideoWriter(
                str(raw_annotated_path),
                cv2.VideoWriter_fourcc(*"mp4v"),
                out_fps,
                (out_w, out_h),
            )

        frame_idx = 0
        sampled_frames = 0
        last_ts = 0.0
        last_reported_pct = -1

        while True:
            ok, frame = cap.read()
            if not ok:
                break

            if frame_idx % step == 0:
                sampled_frames += 1
                ts_sec = frame_idx / fps
                last_ts = ts_sec

                if yolo_model is not None:
                    results = yolo_model.predict(
                        frame,
                        classes=[0],
                        conf=0.18,
                        iou=0.55,
                        imgsz=infer_imgsz,
                        verbose=False,
                    )
                    raw_dets: list[tuple[np.ndarray, float]] = []
                    if results and results[0].boxes is not None:
                        boxes_xyxy = results[0].boxes.xyxy.cpu().numpy()
                        confs = results[0].boxes.conf.cpu().numpy()
                        for box, conf in zip(boxes_xyxy, confs):
                            raw_dets.append((box.astype(np.float32), float(conf)))
                    detections = _filter_detections(raw_dets)
                else:
                    scale_factor = 1.0
                    proc_frame = frame
                    if width > 640:
                        scale_factor = 640.0 / width
                        proc_frame = cv2.resize(
                            frame, (640, max(120, int(height * scale_factor)))
                        )
                    hog_dets = _detect_people_hog(hog, proc_frame)  # type: ignore[arg-type]
                    detections = _filter_detections(
                        [(box / scale_factor, conf) for box, conf in hog_dets]
                    )

                visible_tracks = tracker.update(detections, ts_sec, frame=frame)

                if writer is not None and writer.isOpened():
                    all_tracks_so_far = tracker.finished_tracks + tracker.active_tracks
                    confirmed_so_far = [t for t in all_tracks_so_far if t.hits >= min_hits]
                    running_entries = sum(t.entry_count for t in confirmed_so_far)
                    running_exits = sum(t.exit_count for t in confirmed_so_far)
                    annotated = _draw_annotations(
                        frame=frame,
                        visible_tracks=visible_tracks,
                        line_y=line_y,
                        ts_sec=ts_sec,
                        unique_visitors=len(tracker.registry.visitors),
                        raw_tracks=len(confirmed_so_far),
                        total_entries=running_entries,
                        total_exits=running_exits,
                        detector_label=detector_used,
                        out_size=(out_w, out_h),
                    )
                    writer.write(annotated)

                if progress_callback and frame_count > 0:
                    pct = min(95, int((frame_idx / frame_count) * 95))
                    if pct >= last_reported_pct + 10:
                        last_reported_pct = pct
                        progress_callback(pct)

            frame_idx += 1

        if writer is not None:
            writer.release()
            writer = None
            if raw_annotated_path is not None and raw_annotated_path.exists():
                final_annotated_path = _transcode_to_h264(
                    raw_annotated_path, Path(annotated_output_path)  # type: ignore[arg-type]
                )

        duration_seconds = round(
            (frame_count / fps) if frame_count > 0 else last_ts, 2
        )
        confirmed_tracks = tracker.finalize(min_hits=min_hits)
        raw_track_count = len(confirmed_tracks)
        total_entries = sum(t.entry_count for t in confirmed_tracks)
        total_exits = sum(t.exit_count for t in confirmed_tracks)

        visits = _consolidate_visitors(confirmed_tracks)
        total_visitors = len(visits)
        avg_duration = (
            round(sum(v.duration_seconds for v in visits) / total_visitors, 2)
            if total_visitors > 0
            else 0.0
        )

        if progress_callback:
            progress_callback(100)

        return VideoAnalysisResult(
            duration_seconds=duration_seconds,
            fps=round(fps, 2),
            frame_count=frame_count or frame_idx,
            detector_used=detector_used,
            raw_track_count=raw_track_count,
            total_visitors=total_visitors,
            total_entries=total_entries,
            total_exits=total_exits,
            avg_duration_seconds=avg_duration,
            visits=visits,
            annotated_path=final_annotated_path,
        )
    finally:
        if writer is not None:
            writer.release()
        cap.release()

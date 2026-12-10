"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  Camera,
  Clock,
  Eye,
  GitCompare,
  ReceiptText,
  RefreshCw,
  Trash2,
  Upload,
  Users,
  Video,
} from "lucide-react";
import { useToast } from "../../components/shared/ToastProvider";
import { TopHeader } from "../../components/shared/TopHeader";
import { EmptyState } from "../../components/ui/EmptyState";
import { HourlyComparisonChart } from "../../components/ui/MiniCharts";
import { SummaryCard } from "../../components/ui/SummaryCard";
import {
  deleteCCTVVideo,
  formatCurrency,
  formatDateTime,
  getCCTVAnalytics,
  getCCTVAnnotatedStreamUrl,
  getCCTVStreamUrl,
  getCCTVVideoDetail,
  getCCTVVideos,
  getCombinedDailyReport,
  reprocessCCTVVideo,
  uploadCCTVVideo,
} from "../../lib/api";
import type {
  CCTVAnalytics,
  CCTVVideo,
  CCTVVideoDetail,
  CombinedDailyReport,
} from "../../lib/types";

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function nowDateTimeLocal(): string {
  const now = new Date();
  const offsetMs = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offsetMs).toISOString().slice(0, 16);
}

function statusBadgeClass(status: CCTVVideo["status"]): string {
  switch (status) {
    case "completed":
      return "badge badge--success";
    case "processing":
    case "pending":
      return "badge badge--warning";
    case "failed":
      return "badge badge--danger";
  }
}

export default function CCTVPage() {
  const { showToast } = useToast();

  const [selectedDate, setSelectedDate] = useState<string>(todayIsoDate);
  const [windowMinutes, setWindowMinutes] = useState<number>(15);

  const [videos, setVideos] = useState<CCTVVideo[]>([]);
  const [selectedVideoId, setSelectedVideoId] = useState<number | null>(null);
  const [selectedVideoDetail, setSelectedVideoDetail] =
    useState<CCTVVideoDetail | null>(null);

  const [analytics, setAnalytics] = useState<CCTVAnalytics | null>(null);
  const [dailyReport, setDailyReport] = useState<CombinedDailyReport | null>(
    null
  );

  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Upload form controls
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
  const [recordedAtInput, setRecordedAtInput] =
    useState<string>(nowDateTimeLocal);
  const [entryLineRatio, setEntryLineRatio] = useState<number>(0.5);
  const [reidThreshold, setReidThreshold] = useState<number>(0.78);
  const [reidMaxGap, setReidMaxGap] = useState<number>(120);
  const [previewMode, setPreviewMode] = useState<"annotated" | "original">(
    "annotated"
  );

  useEffect(() => {
    if (!selectedFile) {
      setLocalPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setLocalPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [videoList, analyticsData, reportData] = await Promise.all([
        getCCTVVideos(),
        getCCTVAnalytics(selectedDate),
        getCombinedDailyReport(selectedDate, windowMinutes),
      ]);
      setVideos(videoList);
      setAnalytics(analyticsData);
      setDailyReport(reportData);

      if (videoList.length > 0) {
        const targetId =
          selectedVideoId && videoList.some((v) => v.id === selectedVideoId)
            ? selectedVideoId
            : videoList[0].id;
        setSelectedVideoId(targetId);
        const detail = await getCCTVVideoDetail(targetId);
        setSelectedVideoDetail(detail);
      } else {
        setSelectedVideoId(null);
        setSelectedVideoDetail(null);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load CCTV analytics."
      );
    } finally {
      setLoading(false);
    }
  }, [selectedDate, windowMinutes, selectedVideoId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Poll automatically while any uploaded video is still pending/processing
  const hasActiveProcessing = useMemo(
    () =>
      videos.some((v) => v.status === "pending" || v.status === "processing"),
    [videos]
  );

  useEffect(() => {
    if (!hasActiveProcessing) return;
    const timer = setInterval(() => {
      void loadAll();
    }, 2500);
    return () => clearInterval(timer);
  }, [hasActiveProcessing, loadAll]);

  const handleSelectVideo = async (videoId: number) => {
    setSelectedVideoId(videoId);
    try {
      const detail = await getCCTVVideoDetail(videoId);
      setSelectedVideoDetail(detail);
      setEntryLineRatio(detail.entry_line_ratio);
      setReidThreshold(detail.reid_similarity_threshold ?? 0.78);
      setReidMaxGap(detail.reid_max_gap_seconds ?? 120);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Failed to load video details.",
        "error"
      );
    }
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      showToast("Please choose a prerecorded video file first.", "error");
      return;
    }

    setUploading(true);
    try {
      const recordedIso = recordedAtInput
        ? new Date(recordedAtInput).toISOString()
        : undefined;
      const created = await uploadCCTVVideo(selectedFile, {
        recordedAt: recordedIso,
        entryLineRatio,
        reidSimilarityThreshold: reidThreshold,
        reidMaxGapSeconds: reidMaxGap,
      });
      setSelectedFile(null);
      setSelectedVideoId(created.id);
      if (recordedIso) {
        setSelectedDate(recordedIso.slice(0, 10));
      }
      showToast(
        `Uploaded "${created.filename}". Background visitor analysis started.`,
        "success"
      );
      await loadAll();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Video upload failed.",
        "error"
      );
    } finally {
      setUploading(false);
    }
  };

  const handleReprocess = async (videoId: number) => {
    try {
      await reprocessCCTVVideo(
        videoId,
        entryLineRatio,
        undefined,
        reidThreshold,
        reidMaxGap
      );
      showToast("Re-running visitor analysis & Re-ID in background...", "info");
      await loadAll();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Reprocessing failed.",
        "error"
      );
    }
  };

  const handleDeleteVideo = async (video: CCTVVideo) => {
    try {
      await deleteCCTVVideo(video.id);
      showToast(`Deleted "${video.filename}" and its visit records.`, "success");
      if (selectedVideoId === video.id) {
        setSelectedVideoId(null);
      }
      await loadAll();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Failed to delete video.",
        "error"
      );
    }
  };

  const previewVideoSrc =
    localPreviewUrl ||
    (selectedVideoDetail
      ? previewMode === "annotated" && selectedVideoDetail.has_annotated_video
        ? `${getCCTVAnnotatedStreamUrl(selectedVideoDetail.id)}?v=${selectedVideoDetail.completed_at ?? ""}`
        : getCCTVStreamUrl(selectedVideoDetail.id)
      : null);

  const reconciliation = dailyReport?.visitor_vs_transaction;

  return (
    <div className="page-enter" style={{ display: "flex", flexDirection: "column", gap: "22px" }}>
      <TopHeader
        title="CCTV & Shop Analytics"
        subtitle="Upload prerecorded shop footage to track unique visitors, entry/exit activity, and bill matches."
        icon={Camera}
        iconTone="sky"
        actions={
          <>
            <input
              type="date"
              className="input"
              style={{ width: "auto" }}
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              aria-label="Select report date"
            />
            <select
              className="select"
              style={{ width: "auto" }}
              value={windowMinutes}
              onChange={(e) => setWindowMinutes(Number(e.target.value))}
              aria-label="Transaction correlation window"
            >
              <option value={5}>±5 min window</option>
              <option value={10}>±10 min window</option>
              <option value={15}>±15 min window</option>
              <option value={30}>±30 min window</option>
            </select>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => void loadAll()}
              disabled={loading}
            >
              <RefreshCw size={15} />
              {loading ? "Refreshing..." : "Refresh"}
            </button>
          </>
        }
      />

      {error ? (
        <div className="alert alert--error">
          <span>{error}</span>
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => void loadAll()}
          >
            Retry
          </button>
        </div>
      ) : null}

      {/* Upload & Preview Section */}
      <section className="two-col-grid" aria-label="CCTV video upload and preview">
        <form className="card modal-form" onSubmit={handleUpload}>
          <div className="card-title-row" style={{ marginBottom: "4px" }}>
            <h2>Upload Shop CCTV Footage</h2>
            <span className="muted-text">MP4, AVI, MOV, MKV, WEBM</span>
          </div>

          <label className="form-field">
            <span>Select Prerecorded Video *</span>
            <input
              type="file"
              accept="video/mp4,video/x-msvideo,video/quicktime,video/webm,.mp4,.avi,.mov,.mkv,.webm"
              onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
            />
          </label>

          <div className="form-grid">
            <label className="form-field">
              <span>Recording Start Date & Time</span>
              <input
                type="datetime-local"
                value={recordedAtInput}
                onChange={(e) => setRecordedAtInput(e.target.value)}
              />
            </label>

            <label className="form-field">
              <span>
                Virtual Entry Line ({Math.round(entryLineRatio * 100)}% height)
              </span>
              <input
                type="range"
                min="0.1"
                max="0.9"
                step="0.05"
                value={entryLineRatio}
                onChange={(e) => setEntryLineRatio(Number(e.target.value))}
              />
            </label>

            <label className="form-field">
              <span>
                Re-ID Similarity Threshold ({reidThreshold.toFixed(2)})
              </span>
              <input
                type="range"
                min="0.60"
                max="0.95"
                step="0.02"
                value={reidThreshold}
                onChange={(e) => setReidThreshold(Number(e.target.value))}
              />
            </label>

            <label className="form-field">
              <span>Re-ID Max Absence Window (sec)</span>
              <input
                type="number"
                min="10"
                max="600"
                step="10"
                value={reidMaxGap}
                onChange={(e) => setReidMaxGap(Number(e.target.value))}
              />
            </label>
          </div>

          <p className="muted-text">
            Uses anonymous person detection & ByteTrack-style tracking only — no
            facial recognition or identity storage.
          </p>

          <div className="modal-actions">
            <button
              type="submit"
              className="btn btn--primary"
              disabled={uploading || !selectedFile}
            >
              <Upload size={15} />
              {uploading ? "Uploading..." : "Upload & Analyze Video"}
            </button>
          </div>

          {videos.length > 0 ? (
            <div style={{ marginTop: "8px" }}>
              <strong style={{ fontSize: "13px" }}>
                Uploaded Videos ({videos.length})
              </strong>
              <div className="dashboard-list">
                {videos.map((vid) => (
                  <div
                    key={vid.id}
                    className="dashboard-list-item"
                    style={{
                      borderColor:
                        selectedVideoId === vid.id ? "#2563eb" : undefined,
                    }}
                  >
                    <div>
                      <div className="product-cell-name">{vid.filename}</div>
                      <div className="muted-text">
                        {formatDateTime(vid.recorded_at)} ·{" "}
                        {vid.total_visitors} visitors · {vid.detector_used}
                      </div>
                    </div>
                    <div className="dashboard-list-right">
                      <span className={statusBadgeClass(vid.status)}>
                        {vid.status}
                      </span>
                      <button
                        type="button"
                        className="btn btn--secondary btn--sm"
                        onClick={() => void handleSelectVideo(vid.id)}
                      >
                        <Eye size={13} />
                        View
                      </button>
                      <button
                        type="button"
                        className="btn btn--delete btn--sm"
                        onClick={() => void handleDeleteVideo(vid)}
                      >
                        <Trash2 size={13} />
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </form>

        <div className="card">
          <div className="card-title-row">
            <h2>
              {localPreviewUrl
                ? "Selected File Preview"
                : selectedVideoDetail
                  ? `Preview: ${selectedVideoDetail.filename}`
                  : "Video Preview"}
            </h2>
            {selectedVideoDetail ? (
              <div className="dashboard-list-right">
                <span className={statusBadgeClass(selectedVideoDetail.status)}>
                  {selectedVideoDetail.status === "processing"
                    ? `processing ${selectedVideoDetail.progress}%`
                    : selectedVideoDetail.status}
                </span>
                {selectedVideoDetail.has_annotated_video && !localPreviewUrl ? (
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    onClick={() =>
                      setPreviewMode((prev) =>
                        prev === "annotated" ? "original" : "annotated"
                      )
                    }
                  >
                    {previewMode === "annotated"
                      ? "Show Original"
                      : "Show Annotated"}
                  </button>
                ) : null}
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={() => void handleReprocess(selectedVideoDetail.id)}
                  disabled={
                    selectedVideoDetail.status === "pending" ||
                    selectedVideoDetail.status === "processing"
                  }
                >
                  Re-analyze Line
                </button>
              </div>
            ) : null}
          </div>

          {selectedVideoDetail &&
          (selectedVideoDetail.status === "pending" ||
            selectedVideoDetail.status === "processing") ? (
            <div style={{ marginBottom: "12px" }}>
              <div className="category-bar-meta" style={{ marginBottom: "4px" }}>
                <span>Analyzing frames with YOLO + ByteTrack...</span>
                <strong>{selectedVideoDetail.progress}%</strong>
              </div>
              <div className="category-bar-track">
                <div
                  className="category-bar-fill"
                  style={{ width: `${Math.max(5, selectedVideoDetail.progress)}%` }}
                />
              </div>
            </div>
          ) : null}

          {previewVideoSrc ? (
            <div className="video-preview-wrap">
              <video
                key={previewVideoSrc}
                src={previewVideoSrc}
                controls
                className="video-preview-player"
              />
              {previewMode === "original" || localPreviewUrl ? (
                <div
                  className="entry-line-overlay"
                  style={{ top: `${Math.round(entryLineRatio * 100)}%` }}
                >
                  <span className="entry-line-label">
                    Virtual Entry Line ({Math.round(entryLineRatio * 100)}%)
                  </span>
                </div>
              ) : null}
            </div>
          ) : (
            <EmptyState
              icon={Video}
              tone="sky"
              title="No video selected"
              description="Choose a video file on the left or click View on an uploaded clip to preview footage."
            />
          )}

          {selectedVideoDetail ? (
            <div className="stock-stats-row" style={{ marginTop: "14px" }}>
              <div>
                <span className="muted-text">Unique Visitors</span>
                <strong>
                  {selectedVideoDetail.total_visitors} (from{" "}
                  {selectedVideoDetail.raw_track_count} raw IDs)
                </strong>
              </div>
              <div>
                <span className="muted-text">Duration / FPS</span>
                <strong>
                  {selectedVideoDetail.duration_seconds}s @{" "}
                  {selectedVideoDetail.fps} fps
                </strong>
              </div>
              <div>
                <span className="muted-text">Entries / Exits</span>
                <strong>
                  {selectedVideoDetail.total_entries} /{" "}
                  {selectedVideoDetail.total_exits}
                </strong>
              </div>
            </div>
          ) : null}

          {selectedVideoDetail?.error_message ? (
            <div className="alert alert--error" style={{ marginTop: "12px" }}>
              {selectedVideoDetail.error_message}
            </div>
          ) : null}
        </div>
      </section>

      {/* Analytics Summary Cards */}
      <section className="summary-grid" aria-label="Daily CCTV summary">
        <SummaryCard
          label="Unique Visitors"
          value={analytics ? analytics.total_visitors : "..."}
          subtext={
            analytics
              ? `${analytics.raw_track_count} raw tracks · ${analytics.total_entries} entries · ${analytics.total_exits} exits`
              : undefined
          }
          icon={Users}
          tone="accent"
        />
        <SummaryCard
          label="Avg Visit Duration"
          value={analytics ? `${analytics.avg_visit_duration_seconds}s` : "..."}
          subtext={
            analytics && analytics.peak_hours.length > 0
              ? `Peak: ${analytics.peak_hours.join(", ")}`
              : "No peak hour yet"
          }
          icon={Clock}
        />
        <SummaryCard
          label="Recorded Bills"
          value={dailyReport ? dailyReport.total_transactions : "..."}
          subtext={
            dailyReport
              ? `Sales: ${formatCurrency(dailyReport.total_sales)}`
              : undefined
          }
          icon={ReceiptText}
          tone="success"
        />
        <SummaryCard
          label="Estimated Matches"
          value={reconciliation ? reconciliation.estimated_matches : "..."}
          subtext={
            reconciliation
              ? `±${reconciliation.window_minutes}m window`
              : undefined
          }
          icon={GitCompare}
          tone="warning"
        />
      </section>

      {/* Daily Natural-Language Report */}
      <section className="card" aria-label="Daily shopkeeper report">
        <div className="card-title-row">
          <h2>Daily Shopkeeper Summary ({selectedDate})</h2>
          <span className="muted-text">
            Combined from SQLite CCTV visits & billing records
          </span>
        </div>

        <div className="summary-callout">
          {dailyReport
            ? dailyReport.daily_summary_text
            : "Generating daily shopkeeper summary..."}
        </div>

        {dailyReport && dailyReport.best_selling_products.length > 0 ? (
          <div style={{ marginTop: "14px" }}>
            <strong style={{ fontSize: "13px" }}>
              Best-Selling Products on {selectedDate}
            </strong>
            <div className="dashboard-list">
              {dailyReport.best_selling_products.map((prod) => (
                <div key={prod.product_name} className="dashboard-list-item">
                  <span>{prod.product_name}</span>
                  <span>
                    {prod.quantity_sold} units ·{" "}
                    <strong>{formatCurrency(prod.revenue)}</strong>
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </section>

      {/* Charts & Reconciliation */}
      <section className="two-col-grid">
        <div className="card">
          <div className="card-title-row">
            <h2>Visitor vs Transaction Activity ({selectedDate})</h2>
          </div>
          {dailyReport ? (
            <HourlyComparisonChart points={dailyReport.hourly_comparison} />
          ) : (
            <div className="table-empty">Loading hourly chart...</div>
          )}
        </div>

        <div className="card">
          <div className="card-title-row">
            <h2>Transaction Reconciliation</h2>
            <span className="muted-text">
              ±{windowMinutes} min window
            </span>
          </div>

          {reconciliation ? (
            <>
              <div className="stock-stats-row">
                <div>
                  <span className="muted-text">Estimated Matches</span>
                  <strong>{reconciliation.estimated_matches}</strong>
                </div>
                <div>
                  <span className="muted-text">Visits w/o Bill</span>
                  <strong>{reconciliation.visits_without_transactions}</strong>
                </div>
                <div>
                  <span className="muted-text">Bills w/o Visit</span>
                  <strong>{reconciliation.transactions_without_visits}</strong>
                </div>
              </div>

              <div className="alert alert--warning" style={{ marginTop: "12px" }}>
                {reconciliation.disclaimer}
              </div>

              {reconciliation.matched_pairs.length > 0 ? (
                <div className="dashboard-list" style={{ marginTop: "12px" }}>
                  {reconciliation.matched_pairs.map((pair) => (
                    <div
                      key={`${pair.visit_id}-${pair.transaction_id}`}
                      className="dashboard-list-item"
                    >
                      <div>
                        <div className="product-cell-name">
                          Visitor #{pair.track_id} ↔ Bill #{pair.transaction_id}
                        </div>
                        <div className="muted-text">
                          Δ {pair.time_diff_seconds}s · {pair.payment_method}
                        </div>
                      </div>
                      <strong>{formatCurrency(pair.transaction_total)}</strong>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="muted-text" style={{ marginTop: "12px" }}>
                  No visitor-transaction timestamp matches within ±{windowMinutes}{" "}
                  minutes on {selectedDate}.
                </p>
              )}
            </>
          ) : (
            <div className="table-empty">Loading reconciliation...</div>
          )}
        </div>
      </section>

      {/* Entry/Exit Timeline */}
      <section className="card table-card" aria-label="Visitor entry exit timeline">
        <div className="table-header-bar">
          <h2>
            Visitor Entry / Exit Timeline (
            {analytics ? analytics.recent_visits.length : 0})
          </h2>
          <span className="muted-text">
            Anonymous track IDs only — no facial recognition
          </span>
        </div>

        <div className="table-scroll">
          {!analytics || analytics.recent_visits.length === 0 ? (
            <EmptyState
              icon={Activity}
              tone="sky"
              title={`No visitor tracks for ${selectedDate}`}
              description="Upload a shop video above or select another date to view tracked visitor entries."
            />
          ) : (
            <table className="inventory-table">
              <thead>
                <tr>
                  <th>Unique Visitor</th>
                  <th>Tracking Sessions</th>
                  <th>Entry Time</th>
                  <th>Exit Time</th>
                  <th className="num-col">Est. Duration</th>
                  <th>Direction</th>
                  <th className="num-col">Video Offset</th>
                </tr>
              </thead>
              <tbody>
                {analytics.recent_visits.map((visit) => (
                  <tr key={visit.id}>
                    <td>
                      <strong>Visitor #{visit.track_id}</strong>
                    </td>
                    <td>
                      {visit.sessions && visit.sessions.length > 0 ? (
                        <span>
                          {visit.session_count} session
                          {visit.session_count === 1 ? "" : "s"}:{" "}
                          {visit.sessions
                            .map((s) =>
                              s.reid_similarity
                                ? `T#${s.raw_track_id} (${Math.round(s.reid_similarity * 100)}%)`
                                : `T#${s.raw_track_id}`
                            )
                            .join(", ")}
                        </span>
                      ) : (
                        <span>{visit.session_count} session</span>
                      )}
                    </td>
                    <td>{formatDateTime(visit.entered_at)}</td>
                    <td>
                      {visit.exited_at ? formatDateTime(visit.exited_at) : "—"}
                    </td>
                    <td className="num-col">{visit.duration_seconds}s</td>
                    <td>
                      <span className="category-pill">{visit.direction}</span>
                    </td>
                    <td className="num-col">
                      {visit.entry_offset_sec}s → {visit.exit_offset_sec}s
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}

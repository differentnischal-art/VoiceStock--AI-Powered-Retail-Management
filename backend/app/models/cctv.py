from datetime import datetime, timezone
from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.database.base import Base


class CCTVVideo(Base):
    """Uploaded prerecorded shop surveillance video and summary analysis."""

    __tablename__ = "cctv_videos"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    stored_path: Mapped[str] = mapped_column(String(500), nullable=False)
    annotated_path: Mapped[str | None] = mapped_column(String(500), nullable=True)
    recorded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
        index=True,
    )
    duration_seconds: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    fps: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    frame_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    entry_line_ratio: Mapped[float] = mapped_column(Float, nullable=False, default=0.5)
    reid_similarity_threshold: Mapped[float] = mapped_column(
        Float, nullable=False, default=0.78
    )
    reid_max_gap_seconds: Mapped[float] = mapped_column(
        Float, nullable=False, default=120.0
    )
    detector_used: Mapped[str] = mapped_column(
        String(100), nullable=False, default="Pending"
    )
    status: Mapped[str] = mapped_column(
        String(30), nullable=False, default="pending", index=True
    )
    progress: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)

    raw_track_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    total_visitors: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    total_entries: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    total_exits: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    avg_duration_seconds: Mapped[float] = mapped_column(
        Float, nullable=False, default=0.0
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
    )
    completed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    visits: Mapped[list["CCTVVisit"]] = relationship(
        back_populates="video",
        cascade="all, delete-orphan",
        lazy="selectin",
    )

    @property
    def has_annotated_video(self) -> bool:
        return bool(self.annotated_path)


class CCTVVisit(Base):
    """Anonymous tracked visitor entry/exit record (no facial recognition)."""

    __tablename__ = "cctv_visits"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    video_id: Mapped[int] = mapped_column(
        ForeignKey("cctv_videos.id", ondelete="CASCADE"), nullable=False, index=True
    )
    track_id: Mapped[int] = mapped_column(Integer, nullable=False)
    entered_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, index=True
    )
    exited_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    duration_seconds: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    entry_offset_sec: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    exit_offset_sec: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    crossed_entry_line: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False
    )
    direction: Mapped[str] = mapped_column(String(20), nullable=False, default="zone")
    session_count: Mapped[int] = mapped_column(Integer, nullable=False, default=1)

    video: Mapped["CCTVVideo"] = relationship(back_populates="visits")
    sessions: Mapped[list["CCTVTrackSession"]] = relationship(
        back_populates="visit",
        cascade="all, delete-orphan",
        lazy="selectin",
    )


class CCTVTrackSession(Base):
    """Temporary ByteTrack tracking session linked to a unique visitor record."""

    __tablename__ = "cctv_track_sessions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    visit_id: Mapped[int] = mapped_column(
        ForeignKey("cctv_visits.id", ondelete="CASCADE"), nullable=False, index=True
    )
    video_id: Mapped[int] = mapped_column(
        ForeignKey("cctv_videos.id", ondelete="CASCADE"), nullable=False, index=True
    )
    raw_track_id: Mapped[int] = mapped_column(Integer, nullable=False)
    entered_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    exited_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    duration_seconds: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    entry_offset_sec: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    exit_offset_sec: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    crossed_entry_line: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False
    )
    direction: Mapped[str] = mapped_column(String(20), nullable=False, default="zone")
    reid_similarity: Mapped[float | None] = mapped_column(Float, nullable=True)

    visit: Mapped["CCTVVisit"] = relationship(back_populates="sessions")

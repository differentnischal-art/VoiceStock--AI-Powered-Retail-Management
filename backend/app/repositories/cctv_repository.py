from sqlalchemy import select
from sqlalchemy.orm import Session
from app.models.cctv import CCTVVideo, CCTVVisit


class CCTVRepository:
    """Data-access layer for CCTV video records and anonymous visitor tracks."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def list_videos(self) -> list[CCTVVideo]:
        stmt = select(CCTVVideo).order_by(
            CCTVVideo.created_at.desc(), CCTVVideo.id.desc()
        )
        return list(self.db.scalars(stmt).all())

    def get_video(self, video_id: int) -> CCTVVideo | None:
        return self.db.get(CCTVVideo, video_id)

    def create_video(self, video: CCTVVideo) -> CCTVVideo:
        self.db.add(video)
        self.db.commit()
        self.db.refresh(video)
        return video

    def delete_video(self, video: CCTVVideo) -> None:
        self.db.delete(video)
        self.db.commit()

    def list_visits(self) -> list[CCTVVisit]:
        stmt = select(CCTVVisit).order_by(CCTVVisit.entered_at.asc(), CCTVVisit.id.asc())
        return list(self.db.scalars(stmt).all())

    def replace_video_visits(
        self, video: CCTVVideo, visits: list[CCTVVisit]
    ) -> CCTVVideo:
        video.visits.clear()
        self.db.flush()
        video.visits.extend(visits)
        self.db.commit()
        self.db.refresh(video)
        return video

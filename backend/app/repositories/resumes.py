"""Owner-scoped data access shared by resume and generation endpoints."""

from sqlalchemy import select

from app.models.entities import Generation, Resume


class ResumeRepository:
    def __init__(self, session, user_id: str):
        self.session = session
        self.user_id = user_id

    def list_resumes(self, confirmed_only=False):
        return self.session.scalars(
            select(Resume)
            .where(
                Resume.user_id == self.user_id,
                *([Resume.confirmed.is_(True)] if confirmed_only else []),
            )
            .order_by(Resume.created_at.desc(), Resume.id)
            .limit(100)
        ).all()

    def resume(self, resume_id: str):
        return self.session.scalar(
            select(Resume).where(Resume.id == resume_id, Resume.user_id == self.user_id)
        )

    def generation(self, generation_id: str):
        return self.session.scalar(
            select(Generation).where(
                Generation.id == generation_id, Generation.user_id == self.user_id
            )
        )

    def list_generations(self):
        return self.session.scalars(
            select(Generation)
            .where(Generation.user_id == self.user_id)
            .order_by(Generation.created_at.desc(), Generation.id)
            .limit(100)
        ).all()

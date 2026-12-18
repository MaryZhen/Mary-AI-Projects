"""Process liveness and database/model readiness endpoints."""

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.dependencies import get_db, get_generator
from app.schemas.health import HealthResponse, ReadinessResponse

router = APIRouter(tags=["health"])


@router.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    """Report process liveness, not database or model readiness."""
    return HealthResponse(status="ok")


@router.get("/health/ready", response_model=ReadinessResponse)
def readiness(
    request: Request,
    db: Session = Depends(get_db),
    generator=Depends(get_generator),
) -> ReadinessResponse:
    """Verify database reachability and report migration/model readiness."""
    try:
        db.execute(text("SELECT 1"))
    except SQLAlchemyError:
        raise HTTPException(503, "Database is unavailable") from None
    revision = "untracked"
    try:
        row = db.execute(
            text("SELECT version_num FROM alembic_version LIMIT 1")
        ).first()
        if row and row[0]:
            revision = str(row[0])
    except SQLAlchemyError:
        revision = "untracked"
    return ReadinessResponse(
        status="ready",
        database="ok",
        schema_revision=revision,
        model_configured=bool(generator.configured),
    )

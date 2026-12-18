"""Application assembly; serving the built SPA is optional in development."""

import json
import logging
import re
import time
import uuid
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from app.core.config import Settings, get_settings
from app.core.security import hash_password
from app.db.session import create_session_factory
from app.integrations.llm import ResumeGenerator
from app.integrations.mailer import create_mailer
from app.routers.auth import router as auth_router
from app.routers.drafts import router as draft_router
from app.routers.generations import router as generation_router
from app.routers.health import router as health_router
from app.routers.jobs import router as job_router
from app.routers.resumes import router as resume_router

REQUEST_ID_PATTERN = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
telemetry_logger = logging.getLogger("job_resume.telemetry")


def create_app(
    settings: Settings | None = None, *, serve_frontend: bool = True
) -> FastAPI:
    settings = settings or get_settings()
    engine, sessions = create_session_factory(settings.database_url)

    @asynccontextmanager
    async def lifespan(app):
        yield
        engine.dispose()

    application = FastAPI(title="Job Resume AI", version="0.1.0", lifespan=lifespan)
    application.state.settings = settings
    application.state.engine = engine
    application.state.sessions = sessions
    application.state.generator = ResumeGenerator(settings)
    application.state.mailer = create_mailer(settings)
    application.state.login_attempts = {}
    application.state.reset_attempts = {}
    application.state.dummy_password_hash = hash_password("not-a-real-account-password")

    @application.middleware("http")
    async def protect_mutations(request: Request, call_next):
        started = time.perf_counter()
        incoming_id = request.headers.get("X-Request-ID", "").strip()
        request_id = (
            incoming_id
            if REQUEST_ID_PATTERN.match(incoming_id)
            else uuid.uuid4().hex[:16]
        )
        request.state.request_id = request_id
        length = request.headers.get("content-length", "")
        if length.isdigit() and int(length) > 6 * 1024 * 1024:
            return JSONResponse(
                {"detail": "请求体超过6MB"},
                status_code=413,
                headers={"X-Request-ID": request_id},
            )
        # A custom header cannot be sent by cross-site forms. No permissive CORS.
        if request.url.path.startswith("/api/") and request.method not in {
            "GET",
            "HEAD",
            "OPTIONS",
        }:
            if request.headers.get("X-Requested-With") != "JobResume":
                return JSONResponse(
                    {"detail": "请求缺少安全标记，请刷新页面"},
                    status_code=403,
                    headers={"X-Request-ID": request_id},
                )
        response = await call_next(request)
        duration_ms = int((time.perf_counter() - started) * 1000)
        response.headers["X-Request-ID"] = request_id
        if request.url.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"
            telemetry_logger.info(
                json.dumps(
                    {
                        "event": "api_request",
                        "request_id": request_id,
                        "method": request.method,
                        "path": request.url.path,
                        "status": response.status_code,
                        "duration_ms": duration_ms,
                    },
                    ensure_ascii=False,
                )
            )
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "same-origin"
        response.headers["X-Frame-Options"] = "DENY"
        return response

    @application.get("/api/config")
    def public_config():
        return {
            "model_configured": application.state.generator.configured,
            "provider_notice": settings.model_provider_notice,
            "registration_enabled": settings.registration_enabled,
            "invite_required": bool(settings.invite_code.get_secret_value()),
            "daily_limit": settings.daily_user_limit
            if settings.quota_enabled
            else None,
            "trial_enabled": settings.trial_enabled,
            "trial_limit": settings.trial_user_limit,
            "email_reset_configured": bool(application.state.mailer.configured),
        }

    for router in [
        health_router,
        auth_router,
        resume_router,
        generation_router,
        draft_router,
        job_router,
    ]:
        application.include_router(router, prefix="/api")

    dist = settings.static_dir
    if serve_frontend and dist.is_dir():
        application.mount(
            "/assets", StaticFiles(directory=dist / "assets"), name="assets"
        )

        @application.get("/{path:path}", include_in_schema=False)
        def frontend(path: str):
            if path == "api" or path.startswith("api/"):
                raise HTTPException(404, "接口不存在")
            return FileResponse(dist / "index.html")

    return application


app = create_app()

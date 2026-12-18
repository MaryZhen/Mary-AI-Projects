"""Registration, guest trial sessions, opaque cookie sessions and logout."""

import hmac
import secrets
import time

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.security import hash_password, token_hash, verify_password
from app.dependencies import get_current_user, get_db
from app.models.entities import LoginSession, Resume, User
from app.schemas.resume import Credentials, TrialSessionResponse, UserResponse
from app.services.generation import client_ip_from_request, trial_remaining_today
from app.services.trial_sample import get_trial_sample

router = APIRouter(prefix="/auth", tags=["auth"])


def check_login_rate(request: Request):
    # Single-process MVP throttle. Production proxy must also rate-limit /api/auth.
    key = request.client.host if request.client else "unknown"
    now = time.monotonic()
    attempts = request.app.state.login_attempts
    if len(attempts) > 1000:
        for address in list(attempts):
            if not attempts[address] or attempts[address][-1] < now - 600:
                del attempts[address]
    recent = [stamp for stamp in attempts.get(key, []) if stamp > now - 600]
    if len(recent) >= 20:
        raise HTTPException(429, "尝试过于频繁，请稍后再试")
    attempts[key] = recent + [now]


def set_session(user: User, request: Request, response: Response, db: Session):
    token = secrets.token_urlsafe(32)
    expires = int(time.time()) + 7 * 86400
    db.execute(delete(LoginSession).where(LoginSession.expires_at <= int(time.time())))
    db.add(
        LoginSession(token_hash=token_hash(token), user_id=user.id, expires_at=expires)
    )
    db.commit()
    response.set_cookie(
        "session",
        token,
        httponly=True,
        secure=request.app.state.settings.cookie_secure,
        samesite="lax",
        max_age=7 * 86400,
        path="/api",
    )


def build_user_response(user: User, request: Request, db: Session) -> UserResponse:
    settings = request.app.state.settings
    return UserResponse(
        id=user.id,
        email=user.email,
        is_guest=bool(user.is_guest),
        trial_limit=settings.trial_user_limit if user.is_guest else None,
        trial_remaining=trial_remaining_today(
            db, user, settings, client_ip_from_request(request)
        ),
    )


@router.post("/register", response_model=UserResponse, status_code=201)
def register(
    payload: Credentials,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    check_login_rate(request)
    settings = request.app.state.settings
    if not settings.registration_enabled:
        raise HTTPException(403, "当前未开放注册")
    invite = settings.invite_code.get_secret_value()
    if invite and not hmac.compare_digest(
        payload.invite_code.encode(), invite.encode()
    ):
        raise HTTPException(403, "邀请码不正确")
    user = User(email=payload.email, password_hash=hash_password(payload.password))
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "无法注册，请检查邮箱或改用登录") from None
    set_session(user, request, response, db)
    return build_user_response(user, request, db)


@router.post("/login", response_model=UserResponse)
def login(
    payload: Credentials,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    check_login_rate(request)
    user = db.scalar(select(User).where(User.email == payload.email))
    # Perform password work even for an unknown or guest account.
    stored = (
        user.password_hash
        if (user and not user.is_guest)
        else request.app.state.dummy_password_hash
    )
    valid = verify_password(payload.password, stored)
    if not user or user.is_guest or not valid:
        raise HTTPException(401, "邮箱或密码不正确")
    set_session(user, request, response, db)
    return build_user_response(user, request, db)


@router.post("/trial", response_model=TrialSessionResponse)
def start_trial(
    request: Request,
    response: Response,
    reset: bool = False,
    lang: str = "zh",
    db: Session = Depends(get_db),
):
    check_login_rate(request)
    settings = request.app.state.settings
    if not settings.trial_enabled:
        raise HTTPException(403, "当前未开放免登录体验")
    sample_lang = "en" if lang == "en" else "zh"
    sample_title, sample_content, sample_doc, sample_jd = get_trial_sample(sample_lang)

    token = request.cookies.get("session", "")
    login_row = db.get(LoginSession, token_hash(token)) if token else None
    existing = (
        db.get(User, login_row.user_id)
        if login_row is not None and login_row.expires_at > time.time()
        else None
    )
    if existing is not None and existing.is_guest:
        user = existing
    else:
        if login_row is not None:
            db.delete(login_row)
        user = User(
            email=f"trial-{secrets.token_hex(8)}@trial.local",
            password_hash="!guest",
            is_guest=True,
        )
        db.add(user)
        db.flush()
        set_session(user, request, response, db)

    sample = None
    if not reset:
        sample = db.scalar(
            select(Resume)
            .where(Resume.user_id == user.id, Resume.confirmed.is_(True))
            .order_by(Resume.created_at.desc())
            .limit(1)
        )
    if sample is None:
        sample = Resume(
            user_id=user.id,
            title=sample_title,
            content=sample_content,
            source_document=sample_doc.model_dump(),
            confirmed=True,
        )
        db.add(sample)
        db.commit()
        db.refresh(sample)

    return TrialSessionResponse(
        user=build_user_response(user, request, db),
        sample_resume=sample,
        sample_job_description=sample_jd,
    )


@router.get("/me", response_model=UserResponse)
def me(
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    return build_user_response(user, request, db)


@router.post("/logout", status_code=204)
def logout(request: Request, response: Response, db: Session = Depends(get_db)):
    db.execute(
        delete(LoginSession).where(
            LoginSession.token_hash == token_hash(request.cookies.get("session", ""))
        )
    )
    db.commit()
    response.delete_cookie("session", path="/api")

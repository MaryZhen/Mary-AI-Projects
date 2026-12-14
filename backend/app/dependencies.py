"""Request-scoped database, authenticated user and generator dependencies."""

import time

from fastapi import Depends, HTTPException, Request
from sqlalchemy.orm import Session

from app.core.security import token_hash
from app.models.entities import LoginSession, User


def get_db(request: Request):
    with request.app.state.sessions() as session:
        yield session


def get_current_user(request: Request, db: Session = Depends(get_db)) -> User:
    token = request.cookies.get("session", "")
    login = db.get(LoginSession, token_hash(token)) if token else None
    if login is None or login.expires_at <= time.time():
        raise HTTPException(401, "请先登录")
    return db.get(User, login.user_id)


def get_generator(request: Request):
    return request.app.state.generator

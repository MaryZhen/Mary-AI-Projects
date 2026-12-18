"""Tests for email password reset security and IP-level anti-abuse quotas."""

import time
from urllib.parse import parse_qs, urlparse

from app.core.security import token_hash
from app.integrations.mailer import Mailer
from app.models.entities import PasswordResetToken
from tests.conftest import SOURCE, register


class RecordingMailer(Mailer):
    configured = True

    def __init__(self):
        self.sent: list[dict] = []

    def send_password_reset(
        self, to_email: str, reset_url: str, ttl_minutes: int, lang: str = "zh"
    ) -> None:
        self.sent.append(
            {
                "to": to_email,
                "url": reset_url,
                "ttl_minutes": ttl_minutes,
                "lang": lang,
            }
        )


def test_password_reset_anti_enumeration_single_use_and_session_revocation(
    client, application
):
    mailer = RecordingMailer()
    application.state.mailer = mailer

    # 1) Unknown email still returns neutral 200 and sends zero emails
    unknown = client.post(
        "/api/auth/forgot-password",
        json={"email": "nobody@example.com", "lang": "en"},
    )
    assert unknown.status_code == 200
    assert mailer.sent == []

    # 2) Registered user requests reset while holding an active session
    register(client, "alice@example.com")
    assert client.get("/api/auth/me").status_code == 200
    old_cookie = client.cookies.get("session")
    assert old_cookie

    resp = client.post(
        "/api/auth/forgot-password",
        json={"email": "alice@example.com", "lang": "en"},
    )
    assert resp.status_code == 200
    assert len(mailer.sent) == 1
    assert mailer.sent[0]["to"] == "alice@example.com"
    assert mailer.sent[0]["lang"] == "en"

    # 60s cooldown blocks immediate repeat for the same email
    repeat = client.post(
        "/api/auth/forgot-password",
        json={"email": "alice@example.com", "lang": "en"},
    )
    assert repeat.status_code == 429

    # Extract raw token from emailed URL; verify only its SHA-256 hash is stored
    parsed = urlparse(mailer.sent[0]["url"])
    raw_token = parse_qs(parsed.query)["resetToken"][0]
    with application.state.sessions() as db:
        row = db.get(PasswordResetToken, token_hash(raw_token))
        assert row is not None
        assert row.used_at is None

    # 3) Reset password with token -> revokes old session
    reset_resp = client.post(
        "/api/auth/reset-password",
        json={"token": raw_token, "password": "brand-new-password-456"},
    )
    assert reset_resp.status_code == 200

    # Old session cookie is no longer valid
    client.cookies.set("session", old_cookie)
    assert client.get("/api/auth/me").status_code == 401
    client.cookies.clear()

    # Single-use: replaying the same token fails with 400
    replay = client.post(
        "/api/auth/reset-password",
        json={"token": raw_token, "password": "another-password-789"},
    )
    assert replay.status_code == 400

    # Old password fails; new password succeeds
    assert (
        client.post(
            "/api/auth/login",
            json={"email": "alice@example.com", "password": "example-password-123"},
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/api/auth/login",
            json={"email": "alice@example.com", "password": "brand-new-password-456"},
        ).status_code
        == 200
    )


def test_expired_password_reset_token_rejected(client, application):
    mailer = RecordingMailer()
    application.state.mailer = mailer
    register(client, "bob@example.com")
    assert (
        client.post(
            "/api/auth/forgot-password", json={"email": "bob@example.com"}
        ).status_code
        == 200
    )
    raw_token = parse_qs(urlparse(mailer.sent[0]["url"]).query)["resetToken"][0]
    with application.state.sessions() as db:
        row = db.get(PasswordResetToken, token_hash(raw_token))
        row.expires_at = int(time.time()) - 10
        db.commit()

    resp = client.post(
        "/api/auth/reset-password",
        json={"token": raw_token, "password": "brand-new-password-456"},
    )
    assert resp.status_code == 400


def test_ip_register_and_formal_generation_limits_prevent_multi_account_abuse(
    client, application
):
    settings = application.state.settings
    settings.daily_ip_register_limit = 2
    settings.daily_ip_generation_limit = 2
    settings.daily_user_limit = 5
    settings.daily_global_limit = 30

    # 1st & 2nd registrations from same IP succeed; 3rd is blocked with 429
    register(client, "u1@example.com")
    r1 = client.post("/api/resumes", json={"title": "R1", "content": SOURCE}).json()
    job = "招聘熟悉 React 与 TypeScript 的前端工程师，负责业务研发与性能优化。"
    assert (
        client.post(
            "/api/generations",
            json={"resume_id": r1["id"], "job_description": job, "consent": True},
        ).status_code
        == 201
    )
    client.post("/api/auth/logout")

    register(client, "u2@example.com")
    r2 = client.post("/api/resumes", json={"title": "R2", "content": SOURCE}).json()
    assert (
        client.post(
            "/api/generations",
            json={"resume_id": r2["id"], "job_description": job, "consent": True},
        ).status_code
        == 201
    )

    # 3rd generation from same IP (even though u2 only used 1/5) is blocked by IP cap
    blocked_gen = client.post(
        "/api/generations",
        json={"resume_id": r2["id"], "job_description": job, "consent": True},
    )
    assert blocked_gen.status_code == 429
    assert "当前网络" in blocked_gen.json()["detail"]

    client.post("/api/auth/logout")
    blocked_reg = client.post(
        "/api/auth/register",
        json={"email": "u3@example.com", "password": "example-password-123"},
    )
    assert blocked_reg.status_code == 429

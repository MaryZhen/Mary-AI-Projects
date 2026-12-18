"""Pluggable transactional email sender for password reset (Resend / SMTP / Dev log)."""

from __future__ import annotations

import logging
import smtplib
from email.message import EmailMessage

import httpx

mail_logger = logging.getLogger("job_resume.mail")


def _mask_email(address: str) -> str:
    local, _, domain = address.partition("@")
    if not domain:
        return "***"
    prefix = local[:2] if len(local) > 2 else local[:1]
    return f"{prefix}***@{domain}"


def build_reset_email(reset_url: str, ttl_minutes: int, lang: str = "zh"):
    if lang == "en":
        subject = "Reset your Job Resume AI password"
        text = (
            "We received a request to reset your Job Resume AI password.\n\n"
            f"Open this link within {ttl_minutes} minutes to set a new password:\n"
            f"{reset_url}\n\n"
            "If you did not request this, you can safely ignore this email."
        )
        html = (
            "<div style='font-family:Inter,Arial,sans-serif;max-width:520px;"
            "margin:0 auto;padding:24px;color:#0f172a'>"
            "<h2 style='margin:0 0 12px'>Reset your password</h2>"
            "<p>We received a request to reset your <b>Job Resume AI</b> password.</p>"
            f"<p><a href='{reset_url}' style='display:inline-block;padding:10px 18px;"
            "background:#4f46e5;color:#ffffff;text-decoration:none;border-radius:8px;"
            "font-weight:600'>Reset Password</a></p>"
            f"<p style='color:#475569;font-size:13px'>This link expires in "
            f"{ttl_minutes} minutes and can only be used once.</p>"
            "<p style='color:#64748b;font-size:12px'>If you did not request a reset, "
            "you can safely ignore this email.</p></div>"
        )
        return subject, text, html

    subject = "重置您的 Job Resume AI 登录密码"
    text = (
        "我们收到了您重置 Job Resume AI 登录密码的申请。\n\n"
        f"请在 {ttl_minutes} 分钟内打开下方链接设置新密码（仅一次有效）：\n"
        f"{reset_url}\n\n"
        "如果这不是您本人操作，请忽略此邮件，您的账号密码不会被修改。"
    )
    html = (
        "<div style='font-family:PingFang SC,Microsoft YaHei,Arial,sans-serif;"
        "max-width:520px;margin:0 auto;padding:24px;color:#0f172a'>"
        "<h2 style='margin:0 0 12px'>重置登录密码</h2>"
        "<p>我们收到了您重置 <b>Job Resume AI</b> 登录密码的申请。</p>"
        f"<p><a href='{reset_url}' style='display:inline-block;padding:10px 18px;"
        "background:#4f46e5;color:#ffffff;text-decoration:none;border-radius:8px;"
        "font-weight:600'>点击重置密码</a></p>"
        f"<p style='color:#475569;font-size:13px'>该链接将在 {ttl_minutes} 分钟后失效，"
        "且仅可使用一次。</p>"
        "<p style='color:#64748b;font-size:12px'>如非本人操作，请直接忽略此邮件。</p>"
        "</div>"
    )
    return subject, text, html


class Mailer:
    configured: bool = False

    def send_password_reset(
        self, to_email: str, reset_url: str, ttl_minutes: int, lang: str = "zh"
    ) -> None:
        raise NotImplementedError


class ConsoleMailer(Mailer):
    """Local dev fallback: logs masked recipient & dev link without external spend."""

    configured = False

    def send_password_reset(
        self, to_email: str, reset_url: str, ttl_minutes: int, lang: str = "zh"
    ) -> None:
        mail_logger.warning(
            "[DEV MAIL] Password reset for %s (valid %d min): %s",
            _mask_email(to_email),
            ttl_minutes,
            reset_url,
        )


class ResendMailer(Mailer):
    configured = True

    def __init__(self, api_key: str, mail_from: str):
        self._api_key = api_key
        self._mail_from = mail_from

    def send_password_reset(
        self, to_email: str, reset_url: str, ttl_minutes: int, lang: str = "zh"
    ) -> None:
        subject, text, html = build_reset_email(reset_url, ttl_minutes, lang)
        with httpx.Client(timeout=10, follow_redirects=False) as client:
            response = client.post(
                "https://api.resend.com/emails",
                headers={"Authorization": f"Bearer {self._api_key}"},
                json={
                    "from": self._mail_from,
                    "to": [to_email],
                    "subject": subject,
                    "text": text,
                    "html": html,
                },
            )
            response.raise_for_status()


class SmtpMailer(Mailer):
    configured = True

    def __init__(self, host: str, port: int, user: str, password: str, mail_from: str):
        self._host = host
        self._port = port
        self._user = user
        self._password = password
        self._mail_from = mail_from

    def send_password_reset(
        self, to_email: str, reset_url: str, ttl_minutes: int, lang: str = "zh"
    ) -> None:
        subject, text, html = build_reset_email(reset_url, ttl_minutes, lang)
        msg = EmailMessage()
        msg["Subject"] = subject
        msg["From"] = self._mail_from
        msg["To"] = to_email
        msg.set_content(text)
        msg.add_alternative(html, subtype="html")
        if self._port == 465:
            with smtplib.SMTP_SSL(self._host, self._port, timeout=10) as smtp:
                if self._user:
                    smtp.login(self._user, self._password)
                smtp.send_message(msg)
        else:
            with smtplib.SMTP(self._host, self._port, timeout=10) as smtp:
                smtp.starttls()
                if self._user:
                    smtp.login(self._user, self._password)
                smtp.send_message(msg)


def create_mailer(settings) -> Mailer:
    resend_key = settings.resend_api_key.get_secret_value().strip()
    if resend_key:
        return ResendMailer(resend_key, settings.mail_from)
    if settings.smtp_host.strip():
        return SmtpMailer(
            settings.smtp_host.strip(),
            settings.smtp_port,
            settings.smtp_user.strip(),
            settings.smtp_password.get_secret_value(),
            settings.mail_from,
        )
    return ConsoleMailer()

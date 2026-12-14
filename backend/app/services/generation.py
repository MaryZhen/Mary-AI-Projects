"""Generation transaction, quotas, provenance checks and immutable AI draft."""

import re
from datetime import UTC, datetime

from sqlalchemy import case, or_, update

from app.integrations.llm import PROMPT_VERSION, ModelError
from app.models.entities import Generation, GlobalQuota, User
from app.schemas.structured_resume import ResumeDocument
from app.services.documents import redact_contacts
from app.services.resume_structure import document_from_result, document_text


class QuotaExceeded(Exception):
    pass


def consume_quota(db, user_id, settings):
    if not settings.quota_enabled:
        return
    today = datetime.now(UTC).date().isoformat()
    user_updated = db.execute(
        update(User)
        .where(
            User.id == user_id,
            or_(User.quota_day != today, User.quota_used < settings.daily_user_limit),
        )
        .values(
            quota_day=today,
            quota_used=case((User.quota_day != today, 1), else_=User.quota_used + 1),
        )
    ).rowcount
    global_updated = db.execute(
        update(GlobalQuota)
        .where(
            GlobalQuota.id == 1,
            or_(
                GlobalQuota.day != today, GlobalQuota.used < settings.daily_global_limit
            ),
        )
        .values(
            day=today,
            used=case((GlobalQuota.day != today, 1), else_=GlobalQuota.used + 1),
        )
    ).rowcount
    if not user_updated or not global_updated:
        db.rollback()
        raise QuotaExceeded("今日生成额度已用完，请明天再试")


def validate_evidence(result, source: str):
    """Reject missing evidence; replace numerically unverified rewrites verbatim."""
    restored_count = 0
    for section in result.sections:
        for item in section.items:
            if item.source_quote not in source:
                raise ModelError("生成结果包含无法追溯的引用，已停止输出，请重试")
            # Catch newly invented numeric claims, including dates and percentages.
            numbers = re.findall(r"\d+(?:[.,]\d+)*", item.text)
            source_numbers = set(re.findall(r"\d+(?:[.,]\d+)*", item.source_quote))
            if any(number not in source_numbers for number in numbers):
                item.text = item.source_quote
                restored_count += 1
    if restored_count:
        notice = (
            f"数字核验：{restored_count}条改写的数字无法与引用一致核对，"
            "已恢复为对应原文，请核对日期、版本号和业绩数据。"
        )
        result.suggestions = [notice, *result.suggestions][:20]


def generate_resume(db, user, resume, payload, generator, settings):
    consume_quota(db, user.id, settings)
    record = Generation(
        user_id=user.id,
        resume_id=resume.id,
        source_text=(
            document_text(ResumeDocument.model_validate(resume.source_document))
            if resume.source_document
            else resume.content
        ),
        job_description=payload.job_description,
        model=f"{settings.model_name}:{PROMPT_VERSION}",
    )
    db.add(record)
    db.commit()  # Persist the attempt before the external call; no open DB lock.
    try:
        source = redact_contacts(record.source_text)
        result = generator.generate(source, redact_contacts(record.job_description))
        validate_evidence(result, source)
        text = "\n\n".join(
            section.heading + "\n" + "\n".join(item.text for item in section.items)
            for section in result.sections
        )
        record.result = result.model_dump()
        record.generated_text = text
        record.edited_text = text
        record.edited_resume = document_from_result(result).model_dump()
        record.status = "succeeded"
    except ModelError as exc:
        record.status = "failed"
        record.error = str(exc)
    except Exception:
        # Do not persist raw exceptions, provider responses or source text in logs.
        record.status = "failed"
        record.error = "生成失败，请稍后重试"
    db.commit()
    return record

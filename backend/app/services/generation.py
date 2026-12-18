"""Generation transaction, quotas, provenance checks and immutable AI draft."""

import inspect
import json
import re
import time
from datetime import UTC, datetime

from fastapi import Request
from sqlalchemy import case, or_, update
from sqlalchemy.exc import IntegrityError

from app.core.security import token_hash
from app.integrations.llm import PROMPT_VERSION, ModelError, source_blocks
from app.models.entities import Generation, GlobalQuota, TrialQuota, User
from app.schemas.resume import GenerationResponse
from app.schemas.structured_resume import ResumeDocument
from app.services.documents import redact_contacts
from app.services.resume_structure import document_from_result, document_text


class QuotaExceeded(Exception):
    pass


def client_ip_from_request(request: Request | None) -> str:
    if request is None or request.client is None or not request.client.host:
        return "unknown"
    return request.client.host


def trial_ip_scope(client_ip: str) -> str:
    return f"ip:{token_hash(f'trial-ip:{client_ip or "unknown"}')[:56]}"


def formal_ip_scope(client_ip: str) -> str:
    return f"fip:{token_hash(f'formal-ip:{client_ip or "unknown"}')[:55]}"


def register_ip_scope(client_ip: str) -> str:
    return f"reg:{token_hash(f'register-ip:{client_ip or "unknown"}')[:55]}"


def consume_register_ip_quota(db, settings, client_ip: str = ""):
    """Limit new account registrations per IP-hash per UTC day when quotas are on."""
    if not settings.quota_enabled:
        return
    today = datetime.now(UTC).date().isoformat()
    scope = register_ip_scope(client_ip)
    _ensure_trial_scope(db, scope)
    updated = db.execute(
        update(TrialQuota)
        .where(
            TrialQuota.scope_key == scope,
            or_(
                TrialQuota.day != today,
                TrialQuota.used < settings.daily_ip_register_limit,
            ),
        )
        .values(
            day=today,
            used=case((TrialQuota.day != today, 1), else_=TrialQuota.used + 1),
        )
    ).rowcount
    if not updated:
        db.rollback()
        raise QuotaExceeded("今日当前网络注册次数已达上限，请明天再试")


def _ensure_trial_scope(db, scope_key: str):
    if db.get(TrialQuota, scope_key) is not None:
        return
    try:
        with db.begin_nested():
            db.add(TrialQuota(scope_key=scope_key, day="", used=0))
    except IntegrityError:
        pass


def trial_remaining_today(db, user: User, settings, client_ip: str = "") -> int | None:
    if not user.is_guest:
        return None
    today = datetime.now(UTC).date().isoformat()
    user_used = user.quota_used if user.quota_day == today else 0
    ip_row = db.get(TrialQuota, trial_ip_scope(client_ip))
    ip_used = ip_row.used if ip_row and ip_row.day == today else 0
    global_row = db.get(TrialQuota, "global")
    global_used = global_row.used if global_row and global_row.day == today else 0
    candidates = [
        settings.trial_user_limit - user_used,
        settings.trial_ip_daily_limit - ip_used,
        settings.trial_daily_global_limit - global_used,
    ]
    if settings.quota_enabled:
        app_global = db.get(GlobalQuota, 1)
        if app_global is not None:
            app_used = app_global.used if app_global.day == today else 0
            candidates.append(settings.daily_global_limit - app_used)
    return max(0, min(candidates))


def _consume_trial_quota(db, user: User, settings, client_ip: str):
    today = datetime.now(UTC).date().isoformat()
    ip_scope = trial_ip_scope(client_ip)
    _ensure_trial_scope(db, ip_scope)
    _ensure_trial_scope(db, "global")

    user_updated = db.execute(
        update(User)
        .where(
            User.id == user.id,
            or_(User.quota_day != today, User.quota_used < settings.trial_user_limit),
        )
        .values(
            quota_day=today,
            quota_used=case((User.quota_day != today, 1), else_=User.quota_used + 1),
        )
    ).rowcount
    ip_updated = db.execute(
        update(TrialQuota)
        .where(
            TrialQuota.scope_key == ip_scope,
            or_(
                TrialQuota.day != today,
                TrialQuota.used < settings.trial_ip_daily_limit,
            ),
        )
        .values(
            day=today,
            used=case((TrialQuota.day != today, 1), else_=TrialQuota.used + 1),
        )
    ).rowcount
    trial_global_updated = db.execute(
        update(TrialQuota)
        .where(
            TrialQuota.scope_key == "global",
            or_(
                TrialQuota.day != today,
                TrialQuota.used < settings.trial_daily_global_limit,
            ),
        )
        .values(
            day=today,
            used=case((TrialQuota.day != today, 1), else_=TrialQuota.used + 1),
        )
    ).rowcount
    app_global_updated = 1
    if settings.quota_enabled:
        app_global_updated = db.execute(
            update(GlobalQuota)
            .where(
                GlobalQuota.id == 1,
                or_(
                    GlobalQuota.day != today,
                    GlobalQuota.used < settings.daily_global_limit,
                ),
            )
            .values(
                day=today,
                used=case((GlobalQuota.day != today, 1), else_=GlobalQuota.used + 1),
            )
        ).rowcount

    if not user_updated or not ip_updated:
        db.rollback()
        raise QuotaExceeded(
            f"体验模式今日免费额度（{settings.trial_user_limit}次）已用完，请注册或登录正式账号后继续使用"
        )
    if not trial_global_updated or not app_global_updated:
        db.rollback()
        raise QuotaExceeded("今日体验总名额已满，请注册正式账号或明天再试")


def consume_quota(db, user_or_id: User | str, settings, client_ip: str = ""):
    user = db.get(User, user_or_id) if isinstance(user_or_id, str) else user_or_id
    if user is not None and user.is_guest:
        _consume_trial_quota(db, user, settings, client_ip)
        return
    if not settings.quota_enabled:
        return
    user_id = user.id if user is not None else user_or_id
    today = datetime.now(UTC).date().isoformat()
    ip_scope = formal_ip_scope(client_ip)
    _ensure_trial_scope(db, ip_scope)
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
    ip_updated = db.execute(
        update(TrialQuota)
        .where(
            TrialQuota.scope_key == ip_scope,
            or_(
                TrialQuota.day != today,
                TrialQuota.used < settings.daily_ip_generation_limit,
            ),
        )
        .values(
            day=today,
            used=case((TrialQuota.day != today, 1), else_=TrialQuota.used + 1),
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
    if not user_updated or not ip_updated or not global_updated:
        db.rollback()
        if not ip_updated and user_updated and global_updated:
            raise QuotaExceeded("今日当前网络生成次数已达上限，请明天再试")
        raise QuotaExceeded("今日生成额度已用完，请明天再试")


def validate_evidence(result, source: str) -> dict[str, int]:
    """Reject missing evidence; replace numerically unverified rewrites verbatim."""
    total_items = 0
    rewritten_items = 0
    verified_quotes = 0
    restored_count = 0
    for section in result.sections:
        for item in section.items:
            total_items += 1
            if item.source_quote not in source:
                raise ModelError("生成结果包含无法追溯的引用，已停止输出，请重试")
            verified_quotes += 1
            # Catch newly invented numeric claims, including dates and percentages.
            numbers = re.findall(r"\d+(?:[.,]\d+)*", item.text)
            source_numbers = set(re.findall(r"\d+(?:[.,]\d+)*", item.source_quote))
            if any(number not in source_numbers for number in numbers):
                item.text = item.source_quote
                restored_count += 1
            elif item.text.strip() != item.source_quote.strip():
                rewritten_items += 1
    if restored_count:
        notice = (
            f"数字核验：{restored_count}条改写的数字无法与引用一致核对，"
            "已恢复为对应原文，请核对日期、版本号和业绩数据。"
        )
        result.suggestions = [notice, *result.suggestions][:20]
    return {
        "total_items": total_items,
        "rewritten_items": rewritten_items,
        "verified_quotes": verified_quotes,
        "numeric_restored": restored_count,
    }


def _call_generator(fn, source: str, job: str, output_lang: str):
    if "output_lang" in inspect.signature(fn).parameters:
        return fn(source, job, output_lang=output_lang)
    return fn(source, job)


def _build_metrics(
    *,
    request_id: str,
    settings,
    streamed: bool,
    duration_ms: int,
    model_ms: int,
    usage: dict[str, int] | None,
    block_count: int,
    stats: dict[str, int] | None,
    stage_timings_ms: dict[str, int],
    served_model: str = "",
) -> dict:
    stats = stats or {}
    usage = usage or {}
    return {
        "request_id": request_id,
        "model_name": served_model or settings.model_name or "configured-model",
        "prompt_version": PROMPT_VERSION,
        "streamed": streamed,
        "duration_ms": duration_ms,
        "model_ms": model_ms,
        "prompt_tokens": usage.get("prompt_tokens"),
        "completion_tokens": usage.get("completion_tokens"),
        "total_tokens": usage.get("total_tokens"),
        "source_blocks": block_count,
        "total_items": stats.get("total_items", 0),
        "rewritten_items": stats.get("rewritten_items", 0),
        "verified_quotes": stats.get("verified_quotes", 0),
        "numeric_restored": stats.get("numeric_restored", 0),
        "stage_timings_ms": stage_timings_ms,
    }


def prepare_generation_record(
    db, user, resume, payload, settings, client_ip: str = ""
) -> Generation:
    consume_quota(db, user, settings, client_ip)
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
    return record


def generate_resume(
    db,
    user,
    resume,
    payload,
    generator,
    settings,
    client_ip: str = "",
    request_id: str = "",
):
    started = time.perf_counter()
    stage_timings: dict[str, int] = {}
    record = prepare_generation_record(db, user, resume, payload, settings, client_ip)
    block_count = 0
    model_ms = 0
    usage = None
    stats = None
    try:
        t0 = time.perf_counter()
        source = redact_contacts(record.source_text)
        redacted_jd = redact_contacts(record.job_description)
        block_count = len(source_blocks(source))
        stage_timings["redacting"] = int((time.perf_counter() - t0) * 1000)

        t1 = time.perf_counter()
        output_lang = getattr(payload, "output_lang", "zh")
        result = _call_generator(generator.generate, source, redacted_jd, output_lang)
        model_ms = int((time.perf_counter() - t1) * 1000)
        stage_timings["calling_model"] = model_ms
        usage = getattr(generator, "last_usage", None)

        t2 = time.perf_counter()
        stats = validate_evidence(result, source)
        stage_timings["verifying"] = int((time.perf_counter() - t2) * 1000)

        t3 = time.perf_counter()
        text = "\n\n".join(
            section.heading + "\n" + "\n".join(item.text for item in section.items)
            for section in result.sections
        )
        record.result = result.model_dump()
        record.generated_text = text
        record.edited_text = text
        record.edited_resume = document_from_result(result).model_dump()
        record.status = "succeeded"
        stage_timings["assembling"] = int((time.perf_counter() - t3) * 1000)
    except ModelError as exc:
        record.status = "failed"
        record.error = str(exc)
    except Exception:
        # Do not persist raw exceptions, provider responses or source text in logs.
        record.status = "failed"
        record.error = "生成失败，请稍后重试"
    record.metrics = _build_metrics(
        request_id=request_id,
        settings=settings,
        streamed=False,
        duration_ms=int((time.perf_counter() - started) * 1000),
        model_ms=model_ms,
        usage=usage,
        block_count=block_count,
        stats=stats,
        stage_timings_ms=stage_timings,
        served_model=getattr(generator, "last_model_name", ""),
    )
    db.commit()
    return record


def _sse(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


def stream_generation_events(
    db,
    record: Generation,
    generator,
    settings,
    request_id: str = "",
    output_lang: str = "zh",
):
    """Run the 5-stage generation pipeline as typed Server-Sent Events."""
    started = time.perf_counter()
    stage_timings: dict[str, int] = {}
    block_count = 0
    model_ms = 0
    usage = None
    stats = None
    try:
        # Stage 1: Contact redaction & source block indexing
        t0 = time.perf_counter()
        source = redact_contacts(record.source_text)
        redacted_jd = redact_contacts(record.job_description)
        block_count = len(source_blocks(source))
        stage_timings["redacting"] = int((time.perf_counter() - t0) * 1000)
        yield _sse(
            "stage",
            {
                "stage": "redacting",
                "status": "done",
                "source_blocks": block_count,
                "duration_ms": stage_timings["redacting"],
                "request_id": request_id,
            },
        )

        # Stage 2: Streaming model generation (fallback for non-streaming stubs)
        yield _sse(
            "stage",
            {
                "stage": "calling_model",
                "status": "running",
                "request_id": request_id,
            },
        )
        t1 = time.perf_counter()
        result = None
        streamed_chars = 0
        last_emit_chars = 0
        if hasattr(generator, "iter_stream_generate"):
            for frame in _call_generator(
                generator.iter_stream_generate, source, redacted_jd, output_lang
            ):
                if frame[0] == "delta":
                    streamed_chars += len(frame[1])
                    if streamed_chars - last_emit_chars >= 64:
                        last_emit_chars = streamed_chars
                        yield _sse(
                            "delta",
                            {
                                "chars": streamed_chars,
                                "elapsed_ms": int((time.perf_counter() - t1) * 1000),
                            },
                        )
                elif frame[0] == "result":
                    result = frame[1]
                    usage = frame[2]
        else:
            result = _call_generator(
                generator.generate, source, redacted_jd, output_lang
            )
            usage = getattr(generator, "last_usage", None)
            streamed_chars = len(result.model_dump_json())
            yield _sse(
                "delta",
                {
                    "chars": streamed_chars,
                    "elapsed_ms": int((time.perf_counter() - t1) * 1000),
                },
            )
        if result is None:
            raise ModelError("模型服务不可用或结果格式无效，请稍后重试")
        model_ms = int((time.perf_counter() - t1) * 1000)
        stage_timings["calling_model"] = model_ms
        yield _sse(
            "stage",
            {
                "stage": "calling_model",
                "status": "done",
                "chars": streamed_chars,
                "duration_ms": model_ms,
                "usage": usage,
            },
        )

        # Stage 3 & 4: Quote grounding & numeric consistency guardrails
        yield _sse(
            "stage",
            {"stage": "verifying_quotes", "status": "running"},
        )
        t2 = time.perf_counter()
        stats = validate_evidence(result, source)
        verify_ms = int((time.perf_counter() - t2) * 1000)
        stage_timings["verifying"] = verify_ms
        yield _sse(
            "stage",
            {
                "stage": "verifying_quotes",
                "status": "done",
                "verified_quotes": stats["verified_quotes"],
                "total_items": stats["total_items"],
            },
        )
        yield _sse(
            "stage",
            {
                "stage": "verifying_numbers",
                "status": "done",
                "numeric_restored": stats["numeric_restored"],
                "duration_ms": verify_ms,
            },
        )

        # Stage 5: Structured assembly & persistence
        t3 = time.perf_counter()
        text = "\n\n".join(
            section.heading + "\n" + "\n".join(item.text for item in section.items)
            for section in result.sections
        )
        record.result = result.model_dump()
        record.generated_text = text
        record.edited_text = text
        record.edited_resume = document_from_result(result).model_dump()
        record.status = "succeeded"
        stage_timings["assembling"] = int((time.perf_counter() - t3) * 1000)
        record.metrics = _build_metrics(
            request_id=request_id,
            settings=settings,
            streamed=True,
            duration_ms=int((time.perf_counter() - started) * 1000),
            model_ms=model_ms,
            usage=usage,
            block_count=block_count,
            stats=stats,
            stage_timings_ms=stage_timings,
            served_model=getattr(generator, "last_model_name", ""),
        )
        db.commit()
        db.refresh(record)
        yield _sse(
            "stage",
            {
                "stage": "assembling",
                "status": "done",
                "duration_ms": stage_timings["assembling"],
            },
        )
        yield _sse("done", GenerationResponse.model_validate(record).model_dump())
    except GeneratorExit:
        # Client aborted the stream; never leave an orphan 'generating' row.
        if record.status == "generating":
            record.status = "failed"
            record.error = "已取消本次生成"
            record.metrics = _build_metrics(
                request_id=request_id,
                settings=settings,
                streamed=True,
                duration_ms=int((time.perf_counter() - started) * 1000),
                model_ms=model_ms,
                usage=usage,
                block_count=block_count,
                stats=stats,
                stage_timings_ms=stage_timings,
            )
            db.commit()
        raise
    except ModelError as exc:
        record.status = "failed"
        record.error = str(exc)
        record.metrics = _build_metrics(
            request_id=request_id,
            settings=settings,
            streamed=True,
            duration_ms=int((time.perf_counter() - started) * 1000),
            model_ms=model_ms,
            usage=usage,
            block_count=block_count,
            stats=stats,
            stage_timings_ms=stage_timings,
            served_model=getattr(generator, "last_model_name", ""),
        )
        db.commit()
        yield _sse(
            "error",
            {
                "detail": record.error,
                "generation_id": record.id,
                "request_id": request_id,
            },
        )
    except Exception:
        record.status = "failed"
        record.error = "生成失败，请稍后重试"
        record.metrics = _build_metrics(
            request_id=request_id,
            settings=settings,
            streamed=True,
            duration_ms=int((time.perf_counter() - started) * 1000),
            model_ms=model_ms,
            usage=usage,
            block_count=block_count,
            stats=stats,
            stage_timings_ms=stage_timings,
            served_model=getattr(generator, "last_model_name", ""),
        )
        db.commit()
        yield _sse(
            "error",
            {
                "detail": record.error,
                "generation_id": record.id,
                "request_id": request_id,
            },
        )

"""Autosave private drafts; atomically publish and remove the draft."""

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from app.dependencies import get_current_user, get_db, get_generator
from app.integrations.llm import ModelError
from app.models.entities import Generation, Resume, User
from app.schemas.drafts import (
    DraftCreate,
    DraftEdit,
    DraftRecognition,
    DraftResponse,
    DraftVersion,
)
from app.schemas.resume import ResumeResponse
from app.schemas.structured_resume import ResumeDocument
from app.services.generation import (
    QuotaExceeded,
    client_ip_from_request,
    consume_quota,
)
from app.services.resume_structure import document_text
from app.services.source_structure import recognize_source

router = APIRouter(prefix="/resume-drafts", tags=["resume drafts"])


def get_draft(db, user, draft_id):
    record = db.scalar(
        select(Resume).where(
            Resume.id == draft_id,
            Resume.user_id == user.id,
            Resume.confirmed.is_(False),
        )
    )
    if record is None:
        raise HTTPException(404, "草稿不存在或已经保存为正式版本")
    return record


def update_draft(db, user, draft_id, revision, values):
    changed = db.execute(
        update(Resume)
        .where(
            Resume.id == draft_id,
            Resume.user_id == user.id,
            Resume.confirmed.is_(False),
            Resume.revision == revision,
        )
        .values(**values, revision=revision + 1)
    ).rowcount
    if not changed:
        db.rollback()
        raise HTTPException(
            409, "草稿已被其他页面更新或保存，请从历史重新打开，当前输入仍保留"
        )


@router.get("", response_model=list[DraftResponse])
def list_drafts(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return db.scalars(
        select(Resume)
        .where(Resume.user_id == user.id, Resume.confirmed.is_(False))
        .order_by(Resume.created_at.desc())
        .limit(100)
    ).all()


@router.get("/{draft_id}", response_model=DraftResponse)
def read_draft(
    draft_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    return get_draft(db, user, draft_id)


@router.post("", response_model=DraftResponse, status_code=201)
def create_draft(
    payload: DraftCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    parent_revision = None
    if payload.parent_resume_id:
        parent = db.scalar(
            select(Resume).where(
                Resume.id == payload.parent_resume_id,
                Resume.user_id == user.id,
                Resume.confirmed.is_(True),
            )
        )
        if parent is None:
            raise HTTPException(404, "正式简历不存在")
        parent_revision = parent.revision
    record = Resume(
        user_id=user.id,
        confirmed=False,
        parent_revision=parent_revision,
        **payload.model_dump(),
    )
    db.add(record)
    db.commit()
    return record


@router.patch("/{draft_id}", response_model=DraftResponse)
def save_draft(
    draft_id: str,
    payload: DraftEdit,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    get_draft(db, user, draft_id)
    update_draft(
        db, user, draft_id, payload.revision, payload.model_dump(exclude={"revision"})
    )
    db.commit()
    return get_draft(db, user, draft_id)


@router.post("/{draft_id}/recognize", response_model=DraftResponse)
def recognize_draft(
    draft_id: str,
    payload: DraftRecognition,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    generator=Depends(get_generator),
):
    if not payload.consent:
        raise HTTPException(422, "请先同意自动识别所需的数据发送")
    record = get_draft(db, user, draft_id)
    if record.revision != payload.revision:
        raise HTTPException(409, "草稿已更新，请重新打开")
    if not generator.configured:
        raise HTTPException(503, "模型尚未配置，可先手动填写表单")
    source = record.content
    if len(source.strip()) < 20:
        raise HTTPException(422, "请先上传或粘贴至少20字符的简历原文")
    try:
        consume_quota(
            db, user, request.app.state.settings, client_ip_from_request(request)
        )
        db.commit()
        document = recognize_source(source, generator)
    except QuotaExceeded as exc:
        raise HTTPException(429, str(exc)) from None
    except ModelError as exc:
        raise HTTPException(502, str(exc)) from None
    except ValueError:
        raise HTTPException(502, "识别结果格式不完整，请重试或手动填写") from None
    update_draft(
        db, user, draft_id, payload.revision, {"source_document": document.model_dump()}
    )
    db.commit()
    return get_draft(db, user, draft_id)


@router.post("/{draft_id}/publish", response_model=ResumeResponse)
def publish_draft(
    draft_id: str,
    payload: DraftVersion,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    draft = get_draft(db, user, draft_id)
    if not draft.source_document:
        raise HTTPException(422, "请先填写或识别简历表单")
    document = ResumeDocument.model_validate(draft.source_document)
    text = document_text(document)
    if len(text.strip()) < 20:
        raise HTTPException(422, "简历信息过少，请补充经历或求职信息后保存")
    # Claim this revision before publishing; concurrent autosaves cannot win later.
    update_draft(db, user, draft_id, payload.revision, {})
    parent = None
    if draft.parent_resume_id:
        parent = db.scalar(
            select(Resume).where(
                Resume.id == draft.parent_resume_id,
                Resume.user_id == user.id,
                Resume.confirmed.is_(True),
            )
        )
        if parent is None:
            db.rollback()
            raise HTTPException(409, "原正式版本已删除，请重新打开草稿")
        if parent.revision != draft.parent_revision:
            db.rollback()
            raise HTTPException(
                409, "正式版本已被其他草稿更新，当前草稿已保留，请核对后重新编辑"
            )
    if parent is None:
        parent = Resume(user_id=user.id, confirmed=True)
        db.add(parent)
        parent.title = draft.title.strip()
        parent.content = draft.content if len(draft.content.strip()) >= 20 else text
        parent.source_document = document.model_dump()
    else:
        changed = db.execute(
            update(Resume)
            .where(Resume.id == parent.id, Resume.revision == draft.parent_revision)
            .values(
                title=draft.title.strip(),
                content=draft.content if len(draft.content.strip()) >= 20 else text,
                source_document=document.model_dump(),
                revision=Resume.revision + 1,
            )
        ).rowcount
        if not changed:
            db.rollback()
            raise HTTPException(409, "正式版本已更新，草稿已保留，请重新核对")
    db.flush()
    # Older workflows could mark a previously used resume as unconfirmed.
    # Keep its generation history attached to the published replacement.
    db.execute(
        update(Generation)
        .where(Generation.user_id == user.id, Generation.resume_id == draft.id)
        .values(resume_id=parent.id)
    )
    db.delete(draft)
    db.commit()
    return parent


@router.delete("/{draft_id}", status_code=204)
def delete_draft(
    draft_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    get_draft(db, user, draft_id)
    if db.scalar(
        select(Generation.id)
        .where(Generation.user_id == user.id, Generation.resume_id == draft_id)
        .limit(1)
    ):
        raise HTTPException(409, "该旧草稿关联生成记录，请先保存为正式版本后再删除")
    db.execute(
        delete(Resume).where(
            Resume.id == draft_id,
            Resume.user_id == user.id,
            Resume.confirmed.is_(False),
        )
    )
    db.commit()

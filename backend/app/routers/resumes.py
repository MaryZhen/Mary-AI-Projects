"""Resume upload/confirmation and owner-scoped CRUD."""

from fastapi import APIRouter, Depends, HTTPException, Request, UploadFile
from sqlalchemy import delete
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from app.dependencies import get_current_user, get_db, get_generator
from app.integrations.llm import ModelError
from app.models.entities import Generation, Resume, User
from app.repositories.resumes import ResumeRepository
from app.schemas.resume import ResumeInput, ResumeResponse, StructureInput
from app.services.documents import MAX_UPLOAD, parse_document
from app.services.generation import (
    QuotaExceeded,
    client_ip_from_request,
    consume_quota,
)
from app.services.source_structure import recognize_source

router = APIRouter(prefix="/resumes", tags=["resumes"])


@router.post("/parse")
async def parse_resume(file: UploadFile, user: User = Depends(get_current_user)):
    try:
        data = await file.read(MAX_UPLOAD + 1)
        text = await run_in_threadpool(parse_document, file.filename or "", data)
        return {"content": text}
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None
    finally:
        await file.close()


@router.post("/{resume_id}/structure", response_model=ResumeResponse)
def structure_resume(
    resume_id: str,
    payload: StructureInput,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    generator=Depends(get_generator),
):
    resume = ResumeRepository(db, user.id).resume(resume_id)
    if resume is None:
        raise HTTPException(404, "简历不存在")
    if not generator.configured:
        raise HTTPException(503, "模型服务尚未配置")
    snapshot = resume.content
    previous_document = resume.source_document
    try:
        consume_quota(
            db, user, request.app.state.settings, client_ip_from_request(request)
        )
        db.commit()
        document = recognize_source(snapshot, generator)
    except QuotaExceeded as exc:
        raise HTTPException(429, str(exc)) from None
    except ModelError as exc:
        raise HTTPException(502, str(exc)) from None
    except ValueError:
        raise HTTPException(502, "识别结构过长或格式不完整，请精简原文后重试") from None
    # Do not overwrite a source edited/deleted while the model was responding.
    db.expire_all()
    resume = ResumeRepository(db, user.id).resume(resume_id)
    if (
        resume is None
        or resume.content != snapshot
        or resume.source_document != previous_document
    ):
        raise HTTPException(409, "原文已变更，请重新识别结构")
    resume.source_document = document.model_dump()
    resume.confirmed = False
    db.commit()
    return resume


@router.post("", response_model=ResumeResponse, status_code=201)
def create_resume(
    payload: ResumeInput,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resume = Resume(user_id=user.id, **payload.model_dump())
    db.add(resume)
    db.commit()
    return resume


@router.get("", response_model=list[ResumeResponse])
def list_resumes(
    confirmed_only: bool = False,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return ResumeRepository(db, user.id).list_resumes(confirmed_only)


@router.get("/{resume_id}", response_model=ResumeResponse)
def read_resume(
    resume_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resume = ResumeRepository(db, user.id).resume(resume_id)
    if resume is None:
        raise HTTPException(404, "简历不存在")
    return resume


@router.patch("/{resume_id}", response_model=ResumeResponse)
def update_resume(
    resume_id: str,
    payload: ResumeInput,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resume = ResumeRepository(db, user.id).resume(resume_id)
    if resume is None:
        raise HTTPException(404, "简历不存在")
    for name, value in payload.model_dump().items():
        setattr(resume, name, value)
    resume.revision += 1
    db.commit()
    return resume


@router.delete("/{resume_id}", status_code=204)
def delete_resume(
    resume_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resume = ResumeRepository(db, user.id).resume(resume_id)
    if resume is None:
        raise HTTPException(404, "简历不存在")
    db.execute(
        delete(Generation).where(
            Generation.resume_id == resume.id, Generation.user_id == user.id
        )
    )
    db.delete(resume)
    db.commit()

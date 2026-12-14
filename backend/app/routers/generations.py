"""Create drafts, edit with optimistic locking, export and delete."""

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import Response
from sqlalchemy import update
from sqlalchemy.orm import Session

from app.dependencies import get_current_user, get_db, get_generator
from app.models.entities import Generation, User
from app.repositories.resumes import ResumeRepository
from app.schemas.resume import EditInput, GenerationInput, GenerationResponse
from app.schemas.structured_resume import ResumeDocument
from app.services.generation import QuotaExceeded, generate_resume
from app.services.resume_structure import document_from_text, document_text
from app.services.resume_templates import TEMPLATES, export_docx, template_catalog

router = APIRouter(prefix="/generations", tags=["generations"])


def get_record(db, user, generation_id):
    record = ResumeRepository(db, user.id).generation(generation_id)
    if record is None:
        raise HTTPException(404, "生成记录不存在")
    return record


@router.post("", response_model=GenerationResponse, status_code=201)
def create_generation(
    payload: GenerationInput,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    generator=Depends(get_generator),
):
    resume = ResumeRepository(db, user.id).resume(payload.resume_id)
    if resume is None:
        raise HTTPException(404, "简历不存在")
    if not resume.confirmed:
        raise HTTPException(409, "请先核对并确认保存原始简历")
    if not generator.configured:
        raise HTTPException(503, "模型服务尚未配置，请联系维护者")
    try:
        return generate_resume(
            db, user, resume, payload, generator, request.app.state.settings
        )
    except QuotaExceeded as exc:
        raise HTTPException(429, str(exc)) from None


@router.get("", response_model=list[GenerationResponse])
def list_generations(
    user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    return ResumeRepository(db, user.id).list_generations()


@router.get("/templates")
def list_templates(user: User = Depends(get_current_user)):
    return template_catalog()


@router.get("/{generation_id}", response_model=GenerationResponse)
def read_generation(
    generation_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return get_record(db, user, generation_id)


@router.patch("/{generation_id}", response_model=GenerationResponse)
def edit_generation(
    generation_id: str,
    payload: EditInput,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    record = get_record(db, user, generation_id)
    if record.status != "succeeded":
        raise HTTPException(409, "只有成功的结果可以编辑")
    document = payload.edited_resume or document_from_text(payload.edited_text)
    text = (
        document_text(document)
        if payload.edited_resume is not None
        else payload.edited_text
    )
    if not text.strip():
        raise HTTPException(422, "简历至少需要填写一项内容")
    if len(text) > 30000:
        raise HTTPException(422, "简历内容不能超过30000字符")
    changed = db.execute(
        update(Generation)
        .where(
            Generation.id == record.id,
            Generation.user_id == user.id,
            Generation.revision == payload.revision,
        )
        .values(
            edited_text=text,
            edited_resume=document.model_dump() if payload.edited_resume else None,
            revision=Generation.revision + 1,
        )
    ).rowcount
    if not changed:
        db.rollback()
        raise HTTPException(409, "记录已更新，请刷新后再编辑")
    db.commit()
    db.refresh(record)
    return record


@router.get("/{generation_id}/export")
def download(
    generation_id: str,
    template: str = "professional",
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    record = get_record(db, user, generation_id)
    if record.status != "succeeded":
        raise HTTPException(409, "当前记录没有可导出的简历")
    if template not in {item.id for item in TEMPLATES}:
        raise HTTPException(422, "不支持该简历模板")
    return Response(
        export_docx(
            record.edited_text,
            template,
            ResumeDocument.model_validate(record.edited_resume)
            if record.edited_resume
            else None,
        ),
        media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        headers={"Content-Disposition": 'attachment; filename="tailored-resume.docx"'},
    )


@router.delete("/{generation_id}", status_code=204)
def delete_generation(
    generation_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    db.delete(get_record(db, user, generation_id))
    db.commit()

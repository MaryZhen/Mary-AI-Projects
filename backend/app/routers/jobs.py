"""Three JD inputs share one editable text area; no platform login or scraping."""

from fastapi import APIRouter, Depends, HTTPException, UploadFile
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from app.dependencies import get_current_user
from app.integrations.job_page import fetch_job_page
from app.integrations.ocr import screenshot_text

router = APIRouter(prefix="/jobs", tags=["job input"])


class JobLink(BaseModel):
    url: str = Field(min_length=8, max_length=2000)


@router.post("/from-link")
def from_link(payload: JobLink, user=Depends(get_current_user)):
    try:
        return {"content": fetch_job_page(payload.url.strip())}
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None


@router.post("/from-screenshot")
async def from_screenshot(file: UploadFile, user=Depends(get_current_user)):
    try:
        data = await file.read(5 * 1024 * 1024 + 1)
        return {"content": await run_in_threadpool(screenshot_text, data)}
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None
    finally:
        await file.close()

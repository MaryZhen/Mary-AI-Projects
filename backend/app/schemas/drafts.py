"""Drafts can be incomplete; publishing is an explicit, versioned action."""

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.structured_resume import ResumeDocument


class DraftInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: str = Field(min_length=1, max_length=120)
    content: str = Field(default="", max_length=25000)
    source_document: ResumeDocument | None = None

    @field_validator("title", mode="before")
    @classmethod
    def strip_title(cls, value):
        return value.strip() if isinstance(value, str) else value


class DraftCreate(DraftInput):
    parent_resume_id: str | None = None


class DraftEdit(DraftInput):
    revision: int = Field(ge=1)


class DraftVersion(BaseModel):
    revision: int = Field(ge=1)


class DraftRecognition(DraftVersion):
    consent: bool


class DraftResponse(DraftInput):
    model_config = ConfigDict(from_attributes=True)
    id: str
    parent_resume_id: str | None
    revision: int
    created_at: int

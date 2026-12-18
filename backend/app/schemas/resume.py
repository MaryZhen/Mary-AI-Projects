"""API contracts and constrained model output."""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.schemas.structured_resume import ResumeDocument
from app.services.resume_structure import document_from_text


class Credentials(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=10, max_length=128)
    invite_code: str = Field(default="", max_length=200)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        value = value.strip().lower()
        if "@" not in value or " " in value:
            raise ValueError("请输入有效邮箱")
        return value


class ForgotPasswordInput(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    lang: Literal["zh", "en"] = "zh"

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        value = value.strip().lower()
        if "@" not in value or " " in value:
            raise ValueError("请输入有效邮箱")
        return value


class ResetPasswordInput(BaseModel):
    token: str = Field(min_length=16, max_length=256)
    password: str = Field(min_length=10, max_length=128)

    @field_validator("token", mode="before")
    @classmethod
    def strip_token(cls, value):
        return value.strip() if isinstance(value, str) else value


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    email: str
    is_guest: bool = False
    trial_limit: int | None = None
    trial_remaining: int | None = None


class ResumeInput(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    content: str = Field(min_length=20, max_length=25000)
    confirmed: bool = True
    source_document: ResumeDocument | None = None

    @field_validator("title", "content", mode="before")
    @classmethod
    def strip_text(cls, value):
        return value.strip() if isinstance(value, str) else value


class ResumeResponse(ResumeInput):
    model_config = ConfigDict(from_attributes=True)
    id: str
    created_at: int
    revision: int = 1
    content: str = Field(max_length=30000)


class TrialSessionResponse(BaseModel):
    user: UserResponse
    sample_resume: ResumeResponse
    sample_job_description: str


class StructureInput(BaseModel):
    consent: Literal[True]


class GenerationInput(BaseModel):
    resume_id: str
    job_description: str = Field(min_length=20, max_length=15000)
    consent: Literal[True]
    output_lang: Literal["zh", "en"] = "zh"

    @field_validator("job_description", mode="before")
    @classmethod
    def strip_text(cls, value):
        return value.strip() if isinstance(value, str) else value


EntryField = Literal[
    "",
    "name",
    "headline",
    "work_years",
    "phone",
    "email",
    "highest_education",
    "location",
    "job_status",
    "expected_city",
    "expected_salary",
    "work_type",
    "organization",
    "title",
    "period",
    "role",
    "description",
    "achievements",
    "degree",
    "major",
]


class EvidenceItem(BaseModel):
    model_config = ConfigDict(extra="forbid")
    text: str = Field(min_length=1, max_length=1500)
    source_quote: str = Field(min_length=1, max_length=1500)
    entry_id: str = Field(default="", max_length=40)
    field: EntryField = ""


SectionHeading = Literal[
    "个人简介", "技能", "工作经历", "项目经历", "教育经历", "资格证书"
]


class ResumeSection(BaseModel):
    model_config = ConfigDict(extra="forbid")
    heading: SectionHeading
    items: list[EvidenceItem] = Field(min_length=1, max_length=20)


class TailoredResult(BaseModel):
    model_config = ConfigDict(extra="forbid")
    sections: list[ResumeSection] = Field(min_length=1, max_length=10)
    gaps: list[str] = Field(max_length=20)
    suggestions: list[str] = Field(max_length=20)


class GenerationMetrics(BaseModel):
    request_id: str = ""
    model_name: str = ""
    prompt_version: str = ""
    streamed: bool = False
    duration_ms: int = 0
    model_ms: int = 0
    prompt_tokens: int | None = None
    completion_tokens: int | None = None
    total_tokens: int | None = None
    source_blocks: int = 0
    total_items: int = 0
    rewritten_items: int = 0
    verified_quotes: int = 0
    numeric_restored: int = 0
    stage_timings_ms: dict[str, int] = Field(default_factory=dict)


class GenerationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    resume_id: str
    source_text: str
    job_description: str
    status: str
    result: TailoredResult | None
    generated_text: str
    edited_text: str
    edited_resume: ResumeDocument | None = None
    revision: int
    error: str
    metrics: GenerationMetrics | None = None
    created_at: int

    @model_validator(mode="after")
    def supply_legacy_structure(self):
        if self.status == "succeeded" and self.edited_resume is None:
            self.edited_resume = document_from_text(self.edited_text)
        return self


class EditInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    edited_text: str | None = Field(default=None, min_length=1, max_length=30000)
    edited_resume: ResumeDocument | None = None
    revision: int = Field(ge=1)

    @field_validator("edited_text", mode="before")
    @classmethod
    def strip_legacy_text(cls, value):
        return value.strip() if isinstance(value, str) else value

    @model_validator(mode="after")
    def one_edit_format(self):
        if (self.edited_text is None) == (self.edited_resume is None):
            raise ValueError("请仅提供结构化简历或文本中的一种")
        return self

"""User-editable resume fields, independent from immutable model evidence."""

from pydantic import BaseModel, ConfigDict, Field, model_validator


class ResumeFields(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class PersonalInfo(ResumeFields):
    name: str = Field(default="", max_length=120)
    headline: str = Field(default="", max_length=200)
    email: str = Field(default="", max_length=254)
    phone: str = Field(default="", max_length=80)
    location: str = Field(default="", max_length=200)
    work_years: str = Field(default="", max_length=120)
    highest_education: str = Field(default="", max_length=200)
    job_status: str = Field(default="", max_length=120)
    expected_city: str = Field(default="", max_length=200)
    expected_salary: str = Field(default="", max_length=120)
    work_type: str = Field(default="", max_length=120)


class CareerEntry(ResumeFields):
    organization: str = Field(default="", max_length=200)
    title: str = Field(default="", max_length=200)
    period: str = Field(default="", max_length=120)
    role: str = Field(default="", max_length=200)
    description: str = Field(default="", max_length=15000)
    achievements: str = Field(default="", max_length=15000)
    degree: str = Field(default="", max_length=200)
    major: str = Field(default="", max_length=200)
    items: list[str] = Field(default_factory=list, max_length=100)


class ExtraSection(ResumeFields):
    heading: str = Field(min_length=1, max_length=120)
    items: list[str] = Field(default_factory=list, max_length=100)


class ResumeDocument(ResumeFields):
    personal: PersonalInfo = Field(default_factory=PersonalInfo)
    summary: list[str] = Field(default_factory=list, max_length=100)
    skills: list[str] = Field(default_factory=list, max_length=100)
    experience: list[CareerEntry] = Field(default_factory=list, max_length=30)
    projects: list[CareerEntry] = Field(default_factory=list, max_length=30)
    education: list[CareerEntry] = Field(default_factory=list, max_length=30)
    extras: list[ExtraSection] = Field(default_factory=list, max_length=30)
    certificates: list[str] = Field(default_factory=list, max_length=100)

    @model_validator(mode="after")
    def validate_content(self):
        def strings(value):
            if isinstance(value, str):
                yield value
            elif isinstance(value, dict):
                for child in value.values():
                    yield from strings(child)
            elif isinstance(value, list):
                for child in value:
                    yield from strings(child)

        values = list(strings(self.model_dump()))
        if not any(value.strip() for value in values):
            raise ValueError("简历至少需要填写一项内容")
        if sum(map(len, values)) > 30000:
            raise ValueError("简历内容不能超过30000字符")
        return self

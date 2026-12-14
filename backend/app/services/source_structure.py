"""Extract before tailoring, retaining the original text for human review."""

import re

from app.integrations.llm import ModelError, source_blocks
from app.schemas.structured_resume import ExtraSection, ResumeDocument
from app.services.documents import redact_contacts
from app.services.resume_structure import GROUPS, document_from_result


def recognize_source(content, generator):
    source = redact_contacts(content)
    result = generator.extract(source)
    used = {}
    for section in result.sections:
        for item in section.items:
            if item.source_quote not in source or item.text not in item.source_quote:
                raise ModelError(
                    "结构识别包含改写或无法追溯的内容，请重试或手动核对原文"
                )
            used.setdefault(item.source_quote, []).append(item.text)
    document = document_from_result(result)
    # Unreferenced blocks stay visible; they must not vanish during extraction.
    remaining = []
    for text in source_blocks(source).values():
        rest = text
        for part in sorted(set(used.get(text, [])), key=len, reverse=True):
            rest = rest.replace(part, "")
        if (
            re.search(r"[\w\u4e00-\u9fff]", rest)
            and rest.strip().rstrip(":：") not in GROUPS
        ):
            remaining.append(text)
    for start in range(0, len(remaining), 100):
        document.extras.append(
            ExtraSection(heading="待核对原文", items=remaining[start : start + 100])
        )
    data = document.model_dump()
    # Contacts stay local and are restored only when the source has one candidate.
    for field, pattern in [
        ("email", r"[\w.+-]+@[\w.-]+\.[a-zA-Z]{2,}"),
        ("phone", r"(?<!\d)(?:\+?86[- ]?)?1[3-9]\d{9}(?!\d)"),
    ]:
        matches = set(re.findall(pattern, content))
        if len(matches) == 1:
            data["personal"][field] = matches.pop()
    return ResumeDocument.model_validate(data)

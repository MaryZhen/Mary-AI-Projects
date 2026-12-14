"""Lossless text fallback and deterministic structured-document rendering."""

from app.schemas.structured_resume import ResumeDocument

GROUPS = {
    "个人简介": "summary",
    "技能": "skills",
    "专业技能": "skills",
    "工作经历": "experience",
    "项目经历": "projects",
    "项目经验": "projects",
    "教育经历": "education",
    "资格证书": "certificates",
    "证书": "certificates",
}


def document_from_result(result) -> ResumeDocument:
    """Assemble each employer/project/school separately before template rendering."""
    data = {"personal": {}}
    groups = {}
    for section in result.sections:
        key = GROUPS[section.heading]
        entries = data.setdefault(key, [])
        unclassified = []
        for item in section.items:
            if key in {"experience", "projects", "education"}:
                if not item.entry_id or not item.field:
                    unclassified.append(item.text)
                    continue
                group_key = (key, item.entry_id)
                if group_key not in groups:
                    groups[group_key] = {}
                    entries.append(groups[group_key])
                entry = groups[group_key]
                separator = (
                    "\n" if item.field in {"description", "achievements"} else " "
                )
                previous = entry.get(item.field, "")
                entry[item.field] = (
                    previous + separator + item.text if previous else item.text
                )
            elif key == "summary" and item.field:
                data["personal"][item.field] = item.text
            else:
                entries.append(item.text)
        if unclassified:
            # Old model responses have no grouping; retain text without guessing.
            entries.append({"items": unclassified})
    return ResumeDocument.model_validate(data)


def document_from_text(text: str) -> ResumeDocument:
    # Do not infer employers, dates or contact data from ambiguous old text.
    data = {
        "summary": [],
        "skills": [],
        "experience": [],
        "projects": [],
        "education": [],
        "extras": [],
        "certificates": [],
    }
    target = []
    data["extras"].append({"heading": "补充内容", "items": target})
    for line in text.splitlines():
        if not line.strip():
            continue
        kind = GROUPS.get(line.strip().rstrip(":："))
        if kind in ("summary", "skills", "certificates"):
            target = data[kind]
        elif kind:
            target = []
            data[kind].append({"items": target})
        else:
            target.append(line)
    data["extras"] = [section for section in data["extras"] if section["items"]]
    return ResumeDocument.model_validate(data)


def document_rows(document: ResumeDocument) -> list[tuple[str, str]]:
    rows = []

    def add(text, kind="paragraph"):
        if text.strip():
            rows.append((text, kind))

    def labeled(label, value):
        return f"{label}：{value}" if value.strip() else ""

    personal = document.personal
    add(personal.name, "name")
    info = [
        labeled(label, value)
        for label, value in [
            ("求职意向", personal.headline),
            ("工作年限", personal.work_years),
            ("联系电话", personal.phone),
            ("邮箱", personal.email),
            ("最高学历", personal.highest_education),
            ("所在地", personal.location),
            ("求职状态", personal.job_status),
            ("期望城市", personal.expected_city),
            ("期望薪资", personal.expected_salary),
            ("工作类型", personal.work_type),
        ]
    ]
    legacy = [item for item in document.summary if item.strip()]
    legacy += (
        [labeled("专业技能", "；".join(document.skills))]
        if any(document.skills)
        else []
    )
    legacy += [
        labeled(section.heading, "\n".join(section.items))
        for section in document.extras
        if any(section.items)
    ]
    if any(info) or any(legacy):
        add("个人简介", "heading")
        for item in info + legacy:
            add(item)
    for key, heading in [
        ("experience", "工作经历"),
        ("projects", "项目经验"),
        ("education", "教育经历"),
    ]:
        content = [
            entry
            for entry in getattr(document, key)
            if any(
                [
                    entry.organization,
                    entry.title,
                    entry.period,
                    entry.role,
                    entry.description,
                    entry.achievements,
                    entry.degree,
                    entry.major,
                    *entry.items,
                ]
            )
        ]
        if not content:
            continue
        add(heading, "heading")
        for entry in content:
            if key == "experience":
                fields = [entry.organization, entry.title, entry.period]
            elif key == "projects":
                fields = [entry.title, entry.role, entry.period]
            else:
                fields = [
                    entry.organization,
                    entry.degree or entry.title,
                    entry.major,
                    entry.period,
                ]
            title = " | ".join(value for value in fields if value)
            description = entry.description or "\n".join(entry.items)
            # Even entries without metadata need a visible gap from the previous one.
            if title:
                add(title, "entry")
            elif description or entry.achievements:
                rows.append(("", "entry-gap"))
            if key == "projects" and entry.organization:
                add(labeled("所属单位", entry.organization))
            add(
                labeled(
                    "工作内容"
                    if key == "experience"
                    else "项目简介"
                    if key == "projects"
                    else "补充说明",
                    description,
                )
            )
            if key != "education":
                add(labeled("主要业绩", entry.achievements))
    certificates = [item for item in document.certificates if item.strip()]
    if certificates:
        add("资格证书", "heading")
        for item in certificates:
            add(item, "certificate")
    return rows


def document_text(document: ResumeDocument) -> str:
    return "\n".join(text for text, _ in document_rows(document) if text)

"""Five single-column DOCX styles; always render the saved edited text."""

import re
from dataclasses import asdict, dataclass
from io import BytesIO

from docx import Document
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

from app.schemas.structured_resume import ResumeDocument
from app.services.resume_structure import document_rows

SECTION_HEADINGS = (
    "个人简介",
    "技能",
    "工作经历",
    "项目经历",
    "教育经历",
    "专业技能",
    "联系方式",
    "个人信息",
    "求职意向",
    "自我评价",
    "证书",
)

# Preserve existing markers instead of adding a second bullet.
ITEM_MARKER = re.compile(r"^\s*(?:[-*]\s+|[•●▪·]\s*|\d{1,3}[.)、．](?!\d)\s*)")
ITEM_LABEL = re.compile(r"^\s*[^：:\n]{1,24}(?:：|:\s)")


@dataclass(frozen=True)
class ResumeTemplate:
    id: str
    name: str
    description: str
    accent: str
    font_family: str = "Arial"
    font_size: float = 10.5
    heading_size: float = 13
    line_spacing: float = 1.25
    paragraph_spacing: float = 6
    margin_cm: float = 2
    heading_style: str = "line"


TEMPLATES = (
    ResumeTemplate("professional", "简洁专业", "黑白单栏，清晰通用", "253238"),
    ResumeTemplate(
        "engineer",
        "技术工程师",
        "深蓝分区，突出技能与项目",
        "1E4D78",
        heading_style="shade",
    ),
    ResumeTemplate(
        "business",
        "经典商务",
        "衬线字体，正式稳重",
        "493D32",
        font_family="Times New Roman",
        heading_size=14,
        line_spacing=1.4,
        margin_cm=2.3,
    ),
    ResumeTemplate(
        "modern",
        "现代简约",
        "青绿标题，轻盈留白",
        "176554",
        heading_size=14,
        paragraph_spacing=8,
        margin_cm=2.2,
        heading_style="plain",
    ),
    ResumeTemplate(
        "compact",
        "紧凑高效",
        "缩小间距，适合经历较多的简历",
        "404952",
        font_size=10,
        heading_size=11.5,
        line_spacing=1.1,
        paragraph_spacing=3,
        margin_cm=1.5,
    ),
)


def template_catalog():
    return {
        "templates": [asdict(item) for item in TEMPLATES],
        "section_headings": SECTION_HEADINGS,
    }


def export_docx(
    text: str,
    template_id: str = "professional",
    structured: ResumeDocument | None = None,
) -> bytes:
    template = next((item for item in TEMPLATES if item.id == template_id), None)
    if template is None:
        raise ValueError("不支持该简历模板")
    document = Document()
    page = document.sections[0]
    page.page_width, page.page_height = Cm(21), Cm(29.7)
    page.top_margin = page.bottom_margin = Cm(template.margin_cm)
    page.left_margin = page.right_margin = Cm(template.margin_cm)
    for name, size in [
        ("Normal", template.font_size),
        ("List Bullet", template.font_size),
        ("Heading 1", template.heading_size),
    ]:
        style = document.styles[name]
        style.font.name = template.font_family
        style.font.size = Pt(size)
        style.element.rPr.rFonts.set(qn("w:eastAsia"), "Microsoft YaHei")
        style.paragraph_format.line_spacing = template.line_spacing
        style.paragraph_format.space_after = Pt(template.paragraph_spacing)
        style.paragraph_format.widow_control = True
    heading = document.styles["Heading 1"]
    heading.font.color.rgb = RGBColor.from_string(template.accent)
    heading.font.bold = True
    heading.paragraph_format.space_before = Pt(12)
    heading.paragraph_format.keep_with_next = True
    item_style = document.styles["List Bullet"]
    item_style.paragraph_format.left_indent = Cm(0.55)
    item_style.paragraph_format.first_line_indent = Cm(-0.3)
    item_style.paragraph_format.space_after = Pt(max(template.paragraph_spacing, 6))

    rows = (
        document_rows(structured)
        if structured
        else [
            (
                line,
                "heading" if line.strip().rstrip(":：") in SECTION_HEADINGS else "item",
            )
            for line in text.splitlines()
        ]
    )
    for index, (line, kind) in enumerate(rows):
        line = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", line)
        is_heading = kind == "heading"
        is_item = bool(line.strip()) and kind in ("item", "certificate")
        style_name = "Heading 1" if is_heading else "Normal"
        if is_item and not ITEM_MARKER.match(line):
            style_name = "List Bullet"
        paragraph = document.add_paragraph(style=style_name)
        label = ITEM_LABEL.match(line) if is_item or kind == "paragraph" else None
        if label:
            paragraph.add_run(line[: label.end()]).bold = True
            paragraph.add_run(line[label.end() :])
        else:
            paragraph.add_run(line)
        if kind in ("name", "subheading", "entry"):
            paragraph.runs[0].bold = True
            paragraph.paragraph_format.keep_with_next = kind != "entry" or (
                index + 1 < len(rows) and rows[index + 1][1] == "paragraph"
            )
            paragraph.paragraph_format.space_before = Pt(16 if kind == "entry" else 8)
            if kind == "name":
                paragraph.runs[0].font.size = Pt(20)
        if kind == "entry-gap":
            paragraph.paragraph_format.space_after = Pt(12)
        if kind == "certificate":
            paragraph.paragraph_format.space_before = Pt(8)
        if is_item:
            paragraph.paragraph_format.space_after = Pt(
                max(template.paragraph_spacing, 6)
            )
            if ITEM_MARKER.match(line):
                paragraph.paragraph_format.left_indent = Cm(0.55)
                paragraph.paragraph_format.first_line_indent = Cm(-0.3)
        if is_heading and template.heading_style != "plain":
            properties = paragraph._p.get_or_add_pPr()
            if template.heading_style == "shade":
                shade = OxmlElement("w:shd")
                shade.set(qn("w:fill"), "EDF2F7")
                properties.append(shade)
            else:
                borders = OxmlElement("w:pBdr")
                bottom = OxmlElement("w:bottom")
                for key, value in {
                    "val": "single",
                    "sz": "6",
                    "space": "4",
                    "color": template.accent,
                }.items():
                    bottom.set(qn("w:" + key), value)
                borders.append(bottom)
                properties.append(borders)
    output = BytesIO()
    document.save(output)
    return output.getvalue()

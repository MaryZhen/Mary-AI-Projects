"""Five distinct single-column DOCX styles; always render the saved edited text."""

import re
from dataclasses import asdict, dataclass
from io import BytesIO

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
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
    secondary: str = "475569"
    surface: str = "F8FAFC"
    header_style: str = "top-bar"
    border_style: str = "single"
    bullet_char: str = "•"
    font_family: str = "Arial"
    font_size: float = 10.5
    heading_size: float = 13
    line_spacing: float = 1.25
    paragraph_spacing: float = 6
    margin_cm: float = 2
    heading_style: str = "line"


TEMPLATES = (
    ResumeTemplate(
        "professional",
        "简洁专业",
        "靛蓝眉条 · 精致左对齐，通用精英风",
        "1D4ED8",
        secondary="3B82F6",
        surface="EFF6FF",
        header_style="top-bar",
        border_style="single",
        bullet_char="▪",
        font_family="Arial",
        font_size=10.5,
        heading_size=12.5,
        line_spacing=1.28,
        paragraph_spacing=6,
        margin_cm=1.9,
        heading_style="line",
    ),
    ResumeTemplate(
        "engineer",
        "技术工程师",
        "深海蓝科技横幅 · 突出技术栈与核心业绩",
        "0284C7",
        secondary="0F172A",
        surface="EEF6FF",
        header_style="dark-banner",
        border_style="left-bar",
        bullet_char="▸",
        font_family="Arial",
        font_size=10.5,
        heading_size=12.5,
        line_spacing=1.26,
        paragraph_spacing=5.5,
        margin_cm=1.8,
        heading_style="shade",
    ),
    ResumeTemplate(
        "business",
        "经典商务",
        "居中衬线鎏金双线 · 投行与管理稳重风",
        "92400E",
        secondary="B45309",
        surface="FEFCE8",
        header_style="centered-classic",
        border_style="double",
        bullet_char="◆",
        font_family="Times New Roman",
        font_size=10.5,
        heading_size=13.5,
        line_spacing=1.38,
        paragraph_spacing=6,
        margin_cm=2.2,
        heading_style="line",
    ),
    ResumeTemplate(
        "modern",
        "现代简约",
        "翠绿胶囊标题 · 左侧色带与轻盈呼吸感",
        "0F766E",
        secondary="14B8A6",
        surface="F0FDFA",
        header_style="left-ribbon",
        border_style="pill",
        bullet_char="●",
        font_family="Arial",
        font_size=10.5,
        heading_size=13,
        line_spacing=1.32,
        paragraph_spacing=7.5,
        margin_cm=2.1,
        heading_style="plain",
    ),
    ResumeTemplate(
        "compact",
        "紧凑高效",
        "碳灰高密分栏眉 · 精炼间距，适合多段经历",
        "312E81",
        secondary="18181B",
        surface="F4F4F5",
        header_style="split-compact",
        border_style="single",
        bullet_char="–",
        font_family="Arial",
        font_size=10,
        heading_size=11.5,
        line_spacing=1.14,
        paragraph_spacing=3.5,
        margin_cm=1.5,
        heading_style="line",
    ),
)


def template_catalog():
    return {
        "templates": [asdict(item) for item in TEMPLATES],
        "section_headings": SECTION_HEADINGS,
    }


def _set_shading(paragraph, fill_hex: str):
    properties = paragraph._p.get_or_add_pPr()
    shade = OxmlElement("w:shd")
    shade.set(qn("w:val"), "clear")
    shade.set(qn("w:fill"), fill_hex)
    properties.append(shade)


def _add_border(
    paragraph,
    side: str,
    color_hex: str,
    size: str = "6",
    val: str = "single",
    space: str = "4",
):
    properties = paragraph._p.get_or_add_pPr()
    borders = properties.find(qn("w:pBdr"))
    if borders is None:
        borders = OxmlElement("w:pBdr")
        properties.append(borders)
    edge = OxmlElement(f"w:{side}")
    for key, value in {
        "val": val,
        "sz": size,
        "space": space,
        "color": color_hex,
    }.items():
        edge.set(qn("w:" + key), value)
    borders.append(edge)


def export_docx(
    text: str,
    template_id: str = "professional",
    structured: ResumeDocument | None = None,
    lang: str = "zh",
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

    accent_rgb = RGBColor.from_string(template.accent)
    secondary_rgb = RGBColor.from_string(template.secondary)

    rows = (
        document_rows(structured, lang=lang)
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
            lead = paragraph.add_run(line[: label.end()])
            lead.bold = True
            if line[: label.end()].startswith(
                ("主要业绩", "专业技能", "Key Achievements", "Skills")
            ):
                lead.font.color.rgb = accent_rgb
            paragraph.add_run(line[label.end() :])
        else:
            paragraph.add_run(line)

        if kind == "name":
            run = paragraph.runs[0]
            run.bold = True
            run.font.size = Pt(22 if template.header_style != "split-compact" else 19)
            paragraph.paragraph_format.keep_with_next = True
            paragraph.paragraph_format.space_before = Pt(0)
            paragraph.paragraph_format.space_after = Pt(8)
            if template.header_style == "dark-banner":
                run.font.color.rgb = RGBColor.from_string("FFFFFF")
                _set_shading(paragraph, template.secondary)
                _add_border(paragraph, "bottom", template.accent, size="18", space="8")
            elif template.header_style == "centered-classic":
                paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
                run.font.color.rgb = RGBColor.from_string("1C1917")
                _add_border(
                    paragraph,
                    "bottom",
                    template.accent,
                    size="12",
                    val="double",
                    space="6",
                )
            elif template.header_style == "left-ribbon":
                run.font.color.rgb = accent_rgb
                _add_border(paragraph, "left", template.accent, size="24", space="10")
            elif template.header_style == "split-compact":
                run.font.color.rgb = secondary_rgb
                _add_border(
                    paragraph, "bottom", template.secondary, size="12", space="4"
                )
            else:
                run.font.color.rgb = RGBColor.from_string("0F172A")
                _add_border(paragraph, "top", template.accent, size="18", space="8")
                _add_border(paragraph, "bottom", "CBD5E1", size="4", space="6")
        elif kind in ("subheading", "entry"):
            paragraph.runs[0].bold = True
            paragraph.runs[0].font.color.rgb = (
                secondary_rgb
                if template.id in ("engineer", "compact")
                else RGBColor.from_string("111827")
            )
            paragraph.paragraph_format.keep_with_next = kind != "entry" or (
                index + 1 < len(rows) and rows[index + 1][1] == "paragraph"
            )
            paragraph.paragraph_format.space_before = Pt(16 if kind == "entry" else 8)
            if kind == "entry" and template.id in ("modern", "compact"):
                _set_shading(paragraph, template.surface)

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
            if template.heading_style == "shade":
                _set_shading(paragraph, template.surface)
                _add_border(paragraph, "left", template.accent, size="18", space="8")
            else:
                border_val = "double" if template.border_style == "double" else "single"
                border_sz = "8" if template.border_style == "double" else "6"
                _add_border(
                    paragraph,
                    "bottom",
                    template.accent,
                    size=border_sz,
                    val=border_val,
                    space="4",
                )
                if template.id == "professional":
                    _add_border(
                        paragraph, "left", template.accent, size="16", space="6"
                    )
    output = BytesIO()
    document.save(output)
    return output.getvalue()

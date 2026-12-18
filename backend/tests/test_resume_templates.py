from io import BytesIO

import pytest
from docx import Document
from docx.oxml.ns import qn

from app.schemas.structured_resume import ResumeDocument
from app.services.resume_templates import TEMPLATES, export_docx
from tests.test_mvp import create_draft


@pytest.mark.parametrize("template", TEMPLATES, ids=lambda item: item.id)
def test_templates_preserve_content_and_apply_word_styles(template):
    text = (
        "个人简介\n使用React开发业务系统。\n\n"
        "技能：\nPython、SQL\n自定义栏目\n本人补充的信息。"
    )
    document = Document(BytesIO(export_docx(text, template.id)))
    assert [p.text for p in document.paragraphs] == text.splitlines()
    assert document.paragraphs[0].style.name == "Heading 1"
    assert document.paragraphs[3].style.name == "Heading 1"
    assert document.paragraphs[5].style.name == "List Bullet"
    assert document.styles["Heading 1"].paragraph_format.keep_with_next
    assert document.styles["Normal"].font.size.pt == template.font_size
    assert document.sections[0].page_width.cm == pytest.approx(21, abs=0.01)
    assert document.sections[0].left_margin.cm == pytest.approx(
        template.margin_cm, abs=0.01
    )
    properties = document.paragraphs[0]._p.pPr
    if template.heading_style == "line":
        assert properties.find(qn("w:pBdr")) is not None
    elif template.heading_style == "shade":
        assert properties.find(qn("w:shd")) is not None
    else:
        assert properties.find(qn("w:pBdr")) is None
        assert properties.find(qn("w:shd")) is None


def test_export_all_templates_uses_saved_edits_without_regeneration(
    client, resume, application
):
    draft = create_draft(client, resume)
    edited = (
        "个人简介\n本人保存的新内容，不使用AI原稿。\n\n项目经历\n这是已确认的项目说明。"
    )
    assert (
        client.patch(
            f"/api/generations/{draft['id']}",
            json={"edited_text": edited, "revision": draft["revision"]},
        ).status_code
        == 200
    )
    catalog = client.get("/api/generations/templates").json()
    assert len(catalog["templates"]) == 5
    assert "项目经历" in catalog["section_headings"]

    def unexpected_generation(*args):
        pytest.fail("Export must not call the model")

    application.state.generator.generate = unexpected_generation
    exports = []
    for template in catalog["templates"]:
        response = client.get(
            f"/api/generations/{draft['id']}/export",
            params={"template": template["id"]},
        )
        assert response.status_code == 200
        assert "attachment" in response.headers["content-disposition"]
        assert "wordprocessingml.document" in response.headers["content-type"]
        document = Document(BytesIO(response.content))
        assert [p.text for p in document.paragraphs] == edited.splitlines()
        exports.append(document.element.xml.encode("utf-8"))
    assert len(set(exports)) == 5
    assert (
        client.get(
            f"/api/generations/{draft['id']}/export?template=unknown"
        ).status_code
        == 422
    )


def test_templates_require_login(client):
    assert client.get("/api/generations/templates").status_code == 401


@pytest.mark.parametrize("template", TEMPLATES, ids=lambda item: item.id)
def test_items_have_bullets_and_emphasis_without_duplicate_markers(template):
    text = (
        "工作经历\n技术栈：React、TypeScript\n负责开发业务系统。\n"
        "1. 已有编号\n• 已有项目符号\n- 已有短横线\n\n项目经历\n"
        "职责: 负责接口联调\n3.0版本适配\n-20%为本人确认的原文指标"
    )
    document = Document(BytesIO(export_docx(text, template.id)))
    paragraphs = document.paragraphs
    assert [p.text for p in paragraphs] == text.splitlines()
    assert paragraphs[0].style.name == "Heading 1"
    assert paragraphs[1].style.name == "List Bullet"
    assert paragraphs[1].runs[0].text == "技术栈："
    assert paragraphs[1].runs[0].bold is True
    assert paragraphs[1].runs[1].bold is not True
    assert paragraphs[1].paragraph_format.space_after.pt >= 6
    assert document.styles["List Bullet"].element.pPr.numPr is not None
    for index in (3, 4, 5):
        assert paragraphs[index].style.name == "Normal"
    assert paragraphs[6].text == ""
    assert paragraphs[8].runs[0].bold is True
    assert paragraphs[9].style.name == "List Bullet"
    assert paragraphs[10].style.name == "List Bullet"


def test_export_english_structured_headings_and_lang_validation(client, resume):
    structured = ResumeDocument.model_validate(
        {
            "personal": {
                "name": "Alex Chen",
                "headline": "Staff Frontend Engineer",
                "phone": "13800000000",
                "email": "alex@example.com",
            },
            "summary": ["10 years building web workbenches."],
            "skills": ["React", "TypeScript"],
            "experience": [
                {
                    "organization": "Acme Cloud",
                    "title": "Lead Engineer",
                    "period": "2022 - Present",
                    "description": "Led design system rollout",
                    "achievements": "Cut bundle size by 35%",
                }
            ],
            "projects": [
                {
                    "title": "Resume Studio",
                    "role": "Owner",
                    "description": "Built structured editor",
                }
            ],
            "education": [
                {
                    "organization": "State University",
                    "major": "CS",
                    "degree": "B.S.",
                }
            ],
            "certificates": ["AWS SAA"],
        }
    )
    en_doc = Document(BytesIO(export_docx("", "engineer", structured, lang="en")))
    en_lines = [p.text for p in en_doc.paragraphs]
    for heading in ("Summary", "Experience", "Projects", "Education", "Certificates"):
        assert heading in en_lines
    assert any(line.startswith("Target Role: ") for line in en_lines)
    assert any(line.startswith("Key Achievements: ") for line in en_lines)

    draft = create_draft(client, resume)
    assert (
        client.get(
            f"/api/generations/{draft['id']}/export",
            params={"template": "engineer", "lang": "en"},
        ).status_code
        == 200
    )
    assert (
        client.get(
            f"/api/generations/{draft['id']}/export",
            params={"template": "engineer", "lang": "fr"},
        ).status_code
        == 422
    )

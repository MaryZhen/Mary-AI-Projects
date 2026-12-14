import json
from io import BytesIO

import pytest
from docx import Document

from app.integrations.llm import ModelError, resolve_references, source_blocks
from app.schemas.structured_resume import ResumeDocument
from app.services.resume_structure import document_from_text, document_rows
from app.services.resume_templates import TEMPLATES, export_docx
from tests.test_mvp import create_draft


def test_structured_edit_roundtrip_export_and_immutable_evidence(client, resume):
    draft = create_draft(client, resume)
    document = draft["edited_resume"]
    document["personal"] = {"name": "示例姓名", "email": "sample@example.com"}
    document["experience"] = [
        {
            "organization": "示例公司",
            "title": "前端工程师",
            "period": "2020—2023",
            "items": ["负责页面开发。", "负责自动化测试。"],
        }
    ]
    document["education"] = [
        {
            "organization": "示例大学",
            "title": "计算机专业",
            "period": "2016—2020",
            "items": [],
        }
    ]
    saved = client.patch(
        f"/api/generations/{draft['id']}",
        json={
            "edited_resume": document,
            "revision": draft["revision"],
        },
    )
    assert saved.status_code == 200
    record = saved.json()
    assert record["result"] == draft["result"]
    assert record["generated_text"] == draft["generated_text"]
    assert record["edited_resume"]["experience"][0]["organization"] == "示例公司"
    assert "sample@example.com" in record["edited_text"]
    assert client.get(f"/api/generations/{draft['id']}").json() == record
    exported = client.get(f"/api/generations/{draft['id']}/export")
    paragraphs = Document(BytesIO(exported.content)).paragraphs
    assert paragraphs[0].text == "示例姓名"
    assert paragraphs[0].runs[0].bold
    assert "示例公司 | 前端工程师 | 2020—2023" in [p.text for p in paragraphs]
    assert any("负责自动化测试。" in p.text for p in paragraphs)
    assert (
        client.patch(
            f"/api/generations/{draft['id']}",
            json={
                "edited_resume": document,
                "revision": draft["revision"],
            },
        ).status_code
        == 409
    )


def test_legacy_text_preserves_ambiguous_content_without_guessing():
    source = (
        "张三 电话信息\n技能\nReact\n工作经历\n公司和日期待本人确认\n负责开发页面。"
    )
    document = document_from_text(source)
    assert document.personal.name == ""
    assert document.extras[0].items == ["张三 电话信息"]
    assert document.skills == ["React"]
    assert document.experience[0].organization == ""
    assert document.experience[0].items == ["公司和日期待本人确认", "负责开发页面。"]


@pytest.mark.parametrize("template", TEMPLATES, ids=lambda item: item.id)
def test_fixed_sections_inline_metadata_and_spacing(template):
    document = ResumeDocument.model_validate(
        {
            "personal": {
                "headline": "前端工程师",
                "work_years": "10年",
                "phone": "示例电话",
                "email": "sample@example.com",
                "highest_education": "硕士",
            },
            "experience": [
                {
                    "organization": f"公司{i}",
                    "title": "工程师",
                    "period": "2020—2023",
                    "description": "负责开发。",
                    "achievements": "本人核实的成果。",
                }
                for i in range(2)
            ],
            "projects": [
                {
                    "title": f"项目{i}",
                    "role": "前端负责人",
                    "period": "2021—2022",
                    "description": "项目简介文字。",
                    "achievements": "项目业绩文字。",
                }
                for i in range(2)
            ],
            "education": [
                {
                    "organization": f"学校{i}",
                    "degree": "本科",
                    "major": "计算机",
                    "period": "2016—2020",
                }
                for i in range(2)
            ],
            "certificates": ["证书A", "证书B"],
        }
    )
    rows = document_rows(document)
    assert [text for text, kind in rows if kind == "heading"] == [
        "个人简介",
        "工作经历",
        "项目经验",
        "教育经历",
        "资格证书",
    ]
    paragraphs = Document(BytesIO(export_docx("", template.id, document))).paragraphs
    expected = [
        "公司1 | 工程师 | 2020—2023",
        "项目1 | 前端负责人 | 2021—2022",
        "学校1 | 本科 | 计算机 | 2016—2020",
    ]
    for text in expected:
        paragraph = next(p for p in paragraphs if p.text == text)
        assert paragraph.runs[0].bold
        assert paragraph.paragraph_format.space_before.pt >= 16
    assert [p.text for p in paragraphs][-2:] == ["证书A", "证书B"]
    assert any(p.text == "主要业绩：本人核实的成果。" for p in paragraphs)
    assert next(p for p in paragraphs if p.text.startswith("工作内容：")).runs[0].bold


def test_structured_validation_and_legacy_patch_compatibility(client, resume):
    draft = create_draft(client, resume)
    url = f"/api/generations/{draft['id']}"
    for payload in [
        {"edited_text": "   "},
        {"edited_resume": {}},
        {"edited_resume": {"invented_field": "x"}},
        {"edited_text": "text", "edited_resume": draft["edited_resume"]},
        {"edited_resume": {"summary": ["x" * 30001]}},
    ]:
        assert client.patch(url, json={**payload, "revision": 1}).status_code == 422
    text = "用户过去保存的任意一整段自定义内容。\n旧的条目不丢失。"
    saved = client.patch(url, json={"edited_text": text, "revision": 1})
    assert saved.status_code == 200
    assert saved.json()["edited_text"] == text
    assert saved.json()["edited_resume"]["extras"][0]["items"] == text.splitlines()


def test_generation_groups_multiple_jobs_projects_and_schools(
    client, resume, application
):
    sections = []
    lines = []
    for heading, fields in [
        (
            "工作经历",
            {
                "organization": "公司",
                "title": "工程师",
                "period": "2020—2023",
                "description": "负责开发。",
                "achievements": "完成上线。",
            },
        ),
        (
            "项目经历",
            {
                "title": "项目",
                "role": "开发负责人",
                "period": "2021—2022",
                "description": "内部工具。",
                "achievements": "交付工具。",
            },
        ),
        (
            "教育经历",
            {
                "organization": "学校",
                "degree": "本科",
                "major": "计算机",
                "period": "2016—2020",
            },
        ),
    ]:
        items = []
        # Interleaved facts prove grouping follows entry_id, not adjacent lines.
        for field, value in fields.items():
            for i in range(2):
                text = value + (str(i) if field in {"organization", "title"} else "")
                lines.append(text)
                items.append(
                    {
                        "text": text,
                        "source_id": f"S{len(lines)}",
                        "entry_id": f"entry{i}",
                        "field": field,
                    }
                )
        sections.append({"heading": heading, "items": items})
    source = "\n".join(lines)
    content = json.dumps({"sections": sections, "gaps": [], "suggestions": []})

    class GroupedGenerator:
        configured = True

        def generate(self, source, job):
            return resolve_references(content, source_blocks(source))

    application.state.generator = GroupedGenerator()
    saved_source = client.post(
        "/api/resumes", json={"title": "多段经历", "content": source}
    ).json()
    draft = create_draft(client, saved_source)
    assert draft["status"] == "succeeded"
    document = draft["edited_resume"]
    for key in ("experience", "projects", "education"):
        assert len(document[key]) == 2
        assert document[key][0]["items"] == []
    assert document["experience"][1]["organization"] == "公司1"
    assert document["experience"][1]["description"] == "负责开发。"
    assert document["experience"][1]["achievements"] == "完成上线。"
    assert document["projects"][1]["title"] == "项目1"
    assert document["projects"][1]["role"] == "开发负责人"
    assert document["education"][1]["organization"] == "学校1"
    for template in TEMPLATES:
        exported = client.get(
            f"/api/generations/{draft['id']}/export?template={template.id}"
        )
        paragraphs = Document(BytesIO(exported.content)).paragraphs
        assert sum(p.text.startswith("公司") for p in paragraphs) == 2
        assert (
            sum(p.text.startswith("项目") and " | " in p.text for p in paragraphs) == 2
        )
        assert sum(p.text.startswith("学校") for p in paragraphs) == 2
        assert sum(p.text.startswith("主要业绩：") for p in paragraphs) == 4


@pytest.mark.parametrize(
    "patch",
    [
        {"entry_id": "", "field": "organization", "text": "公司"},
        {"entry_id": "job1", "field": "degree", "text": "本科"},
        {"entry_id": "job1", "field": "organization", "text": "虚构公司"},
    ],
)
def test_reject_invalid_group_or_untraceable_metadata(patch):
    payload = {
        "sections": [{"heading": "工作经历", "items": [{"source_id": "S1", **patch}]}],
        "gaps": [],
        "suggestions": [],
    }
    with pytest.raises(ModelError):
        resolve_references(json.dumps(payload), {"S1": "示例公司 本科"})

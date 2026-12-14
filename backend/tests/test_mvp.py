"""Behavioral API tests: sessions, isolation, versioning and failure recovery."""

from io import BytesIO

import pytest
from docx import Document
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.integrations.llm import ModelError
from app.models.entities import User
from tests.conftest import JOB, SOURCE, FakeGenerator, register


def create_draft(client, resume):
    response = client.post(
        "/api/generations",
        json={
            "resume_id": resume["id"],
            "job_description": JOB,
            "consent": True,
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


def test_auth_cookie_logout_and_password_hash(client, application):
    register(client)
    assert client.get("/api/auth/me").status_code == 200
    with application.state.sessions() as db:
        assert db.scalar(select(User)).password_hash != "example-password-123"
    assert client.post("/api/auth/logout").status_code == 204
    assert client.get("/api/auth/me").status_code == 401
    assert (
        client.post(
            "/api/auth/login",
            json={
                "email": "test@example.com",
                "password": "example-password-123",
            },
        ).status_code
        == 200
    )


def test_login_failure_and_duplicate_registration(client):
    register(client)
    assert (
        client.post(
            "/api/auth/register",
            json={
                "email": "test@example.com",
                "password": "another-password",
            },
        ).status_code
        == 409
    )
    assert (
        client.post(
            "/api/auth/login",
            json={
                "email": "test@example.com",
                "password": "wrong-password",
            },
        ).status_code
        == 401
    )


def test_mutation_requires_csrf_header(application):
    with TestClient(application) as client:
        assert (
            client.post(
                "/api/auth/register",
                json={
                    "email": "test@example.com",
                    "password": "long-password",
                },
            ).status_code
            == 403
        )


def test_registration_invitation_and_disable(client, application):
    from pydantic import SecretStr

    application.state.settings.invite_code = SecretStr("example-invite")
    assert (
        client.post(
            "/api/auth/register",
            json={
                "email": "test@example.com",
                "password": "long-password",
            },
        ).status_code
        == 403
    )
    application.state.settings.registration_enabled = False
    assert (
        client.post(
            "/api/auth/register",
            json={
                "email": "test@example.com",
                "password": "long-password",
                "invite_code": "example-invite",
            },
        ).status_code
        == 403
    )


def test_complete_generation_edit_export_and_delete(client, resume):
    draft = create_draft(client, resume)
    assert draft["status"] == "succeeded"
    assert draft["result"]["gaps"]
    edited = draft["edited_text"] + "\n本人确认的补充内容"
    saved = client.patch(
        f"/api/generations/{draft['id']}",
        json={
            "edited_text": edited,
            "revision": draft["revision"],
        },
    ).json()
    assert saved["generated_text"] == draft["generated_text"]
    assert saved["edited_text"] == edited
    assert saved["revision"] == 2
    assert (
        client.patch(
            f"/api/generations/{draft['id']}",
            json={
                "edited_text": "旧页面的内容",
                "revision": 1,
            },
        ).status_code
        == 409
    )
    exported = client.get(f"/api/generations/{draft['id']}/export")
    assert exported.status_code == 200
    document = Document(BytesIO(exported.content))
    assert "本人确认的补充内容" in "\n".join(p.text for p in document.paragraphs)
    assert client.delete(f"/api/resumes/{resume['id']}").status_code == 204
    assert client.get(f"/api/generations/{draft['id']}").status_code == 404
    assert client.get("/api/generations").json() == []


def test_other_user_cannot_access_records(client, resume):
    draft = create_draft(client, resume)
    client.post("/api/auth/logout")
    register(client, "other@example.com")
    assert client.get("/api/resumes").json() == []
    assert client.get("/api/generations").json() == []
    for method, path, kwargs in [
        ("get", f"/api/generations/{draft['id']}", {}),
        ("get", f"/api/generations/{draft['id']}/export", {}),
        ("delete", f"/api/generations/{draft['id']}", {}),
        ("delete", f"/api/resumes/{resume['id']}", {}),
        (
            "patch",
            f"/api/generations/{draft['id']}",
            {"json": {"edited_text": "修改", "revision": 1}},
        ),
        (
            "post",
            "/api/generations",
            {
                "json": {
                    "resume_id": resume["id"],
                    "job_description": JOB,
                    "consent": True,
                }
            },
        ),
    ]:
        assert getattr(client, method)(path, **kwargs).status_code == 404


def test_model_failure_preserves_previous_success(client, resume, application):
    first = create_draft(client, resume)

    class FailingGenerator(FakeGenerator):
        def generate(self, source, job):
            raise ModelError("模型响应超时，请稍后重试")

    application.state.generator = FailingGenerator()
    failed = create_draft(client, resume)
    assert failed["status"] == "failed"
    assert failed["error"] == "模型响应超时，请稍后重试"
    assert client.get(f"/api/generations/{first['id']}").json()["status"] == "succeeded"
    assert client.get(f"/api/generations/{failed['id']}/export").status_code == 409


@pytest.mark.parametrize("kind", ["quote", "number"])
def test_unsupported_evidence_is_rejected(client, resume, application, kind):
    class BadGenerator(FakeGenerator):
        def generate(self, source, job):
            result = super().generate(source, job)
            item = result.sections[0].items[0]
            if kind == "quote":
                item.source_quote = "原文不存在的经历"
            else:
                item.text += "提升了90%性能"
            return result

    application.state.generator = BadGenerator()
    draft = create_draft(client, resume)
    if kind == "quote":
        assert draft["status"] == "failed"
    else:
        assert draft["status"] == "succeeded"
        assert "90%" not in draft["generated_text"]
        item = draft["result"]["sections"][0]["items"][0]
        assert item["text"] == item["source_quote"]
        assert draft["result"]["suggestions"][0].startswith("数字核验：")


def test_consent_and_input_validation(client, resume):
    for change in [{"consent": False}, {"job_description": " " * 30}]:
        body = {
            "resume_id": resume["id"],
            "job_description": JOB,
            "consent": True,
            **change,
        }
        assert client.post("/api/generations", json=body).status_code == 422


def test_user_quota(client, resume, application):
    application.state.settings.daily_user_limit = 1
    assert create_draft(client, resume)["status"] == "succeeded"
    assert (
        client.post(
            "/api/generations",
            json={
                "resume_id": resume["id"],
                "job_description": JOB,
                "consent": True,
            },
        ).status_code
        == 429
    )


def test_local_quota_switch_disables_both_limits(client, resume, application):
    settings = application.state.settings
    settings.daily_user_limit = 1
    settings.daily_global_limit = 1
    # Exhaust both quotas, then turn off limits without resetting any stored data.
    assert create_draft(client, resume)["status"] == "succeeded"
    settings.quota_enabled = False
    assert client.get("/api/config").json()["daily_limit"] is None
    for _ in range(2):
        assert create_draft(client, resume)["status"] == "succeeded"
    settings.quota_enabled = True
    assert client.get("/api/config").json()["daily_limit"] == 1
    assert (
        client.post(
            "/api/generations",
            json={
                "resume_id": resume["id"],
                "job_description": JOB,
                "consent": True,
            },
        ).status_code
        == 429
    )


def test_missing_model_does_not_generate_fake_output(client, resume, application):
    application.state.generator.configured = False
    assert (
        client.post(
            "/api/generations",
            json={
                "resume_id": resume["id"],
                "job_description": JOB,
                "consent": True,
            },
        ).status_code
        == 503
    )
    assert client.get("/api/generations").json() == []


def test_global_quota_is_shared_between_users(client, resume, application):
    application.state.settings.daily_global_limit = 1
    create_draft(client, resume)
    client.post("/api/auth/logout")
    register(client, "second@example.com")
    other = client.post(
        "/api/resumes", json={"title": "简历", "content": SOURCE}
    ).json()
    assert (
        client.post(
            "/api/generations",
            json={
                "resume_id": other["id"],
                "job_description": JOB,
                "consent": True,
            },
        ).status_code
        == 429
    )


def test_docx_parsing_and_confirmation(client, resume):
    document = Document()
    document.add_paragraph(SOURCE)
    table = document.add_table(rows=1, cols=1)
    table.cell(0, 0).text = "表格中的项目经历"
    output = BytesIO()
    document.save(output)
    response = client.post(
        "/api/resumes/parse",
        files={
            "file": ("resume.docx", output.getvalue(), "application/octet-stream"),
        },
    )
    assert response.status_code == 200
    assert "表格中的项目经历" in response.json()["content"]
    # Parsing does not silently persist unconfirmed text.
    assert len(client.get("/api/resumes").json()) == 1


def test_parsed_draft_can_be_listed_confirmed_and_updated_without_duplication(client):
    register(client)
    draft = client.post(
        "/api/resumes",
        json={
            "title": "上传简历",
            "content": SOURCE,
            "confirmed": False,
        },
    ).json()
    assert draft["confirmed"] is False
    assert client.get("/api/resumes").json()[0]["id"] == draft["id"]
    assert client.get(f"/api/resumes/{draft['id']}").json()["content"] == SOURCE
    assert (
        client.post(
            "/api/generations",
            json={
                "resume_id": draft["id"],
                "job_description": JOB,
                "consent": True,
            },
        ).status_code
        == 409
    )
    content = SOURCE + "\n本人核对后的补充内容"
    response = client.patch(
        f"/api/resumes/{draft['id']}",
        json={
            "title": "确认简历",
            "content": content,
            "confirmed": True,
        },
    )
    assert response.status_code == 200
    assert response.json()["confirmed"] is True
    assert response.json()["content"] == content
    assert len(client.get("/api/resumes").json()) == 1


def test_resume_read_and_update_enforce_ownership(client, resume):
    client.post("/api/auth/logout")
    register(client, "outsider@example.com")
    path = f"/api/resumes/{resume['id']}"
    assert client.get(path).status_code == 404
    assert (
        client.patch(
            path,
            json={
                "title": "不允许修改",
                "content": SOURCE,
                "confirmed": True,
            },
        ).status_code
        == 404
    )


@pytest.mark.parametrize(
    "name, data",
    [
        ("bad.docx", b"not-a-docx"),
        ("image.png", b"fake-image"),
        ("empty.pdf", b""),
        ("large.pdf", b"a" * (5 * 1024 * 1024 + 1)),
    ],
    ids=["corrupt-docx", "unsupported-file", "empty-file", "oversized-file"],
)
def test_invalid_uploads_are_rejected(client, resume, name, data):
    assert (
        client.post("/api/resumes/parse", files={"file": (name, data)}).status_code
        == 422
    )

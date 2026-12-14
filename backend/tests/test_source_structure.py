from tests.conftest import SOURCE, FakeGenerator, register
from tests.test_mvp import create_draft


def test_extract_review_confirm_generate_preserves_original(client, resume):
    url = f"/api/resumes/{resume['id']}"
    assert client.post(url + "/structure", json={"consent": False}).status_code == 422
    parsed = client.post(url + "/structure", json={"consent": True})
    assert parsed.status_code == 200
    record = parsed.json()
    assert record["content"] == SOURCE
    assert record["confirmed"] is False
    document = record["source_document"]
    assert document["experience"][0]["organization"] == "示例公司"
    assert document["experience"][0]["achievements"] == ""
    assert any("2020年加入" in text for s in document["extras"] for text in s["items"])
    assert create_draft_unconfirmed(client, resume["id"]) == 409
    document["experience"][0]["organization"] = "本人核对后的公司"
    saved = client.patch(
        url,
        json={
            "title": "已核对",
            "content": SOURCE,
            "source_document": document,
            "confirmed": True,
        },
    )
    assert saved.status_code == 200
    draft = create_draft(client, saved.json())
    assert draft["status"] == "succeeded"
    assert "本人核对后的公司" in draft["source_text"]
    assert client.get(url).json()["content"] == SOURCE


def create_draft_unconfirmed(client, resume_id):
    return client.post(
        "/api/generations",
        json={
            "resume_id": resume_id,
            "job_description": "招聘熟悉React和TypeScript的前端开发工程师。",
            "consent": True,
        },
    ).status_code


def test_extraction_failure_keeps_saved_source_and_structure(
    client, resume, application
):
    class RewritingGenerator(FakeGenerator):
        def extract(self, source):
            result = super().extract(source)
            result.sections[0].items[0].text = "虚构公司"
            return result

    application.state.generator = RewritingGenerator()
    url = f"/api/resumes/{resume['id']}"
    assert client.post(url + "/structure", json={"consent": True}).status_code == 502
    record = client.get(url).json()
    assert record["source_document"] is None
    assert record["content"] == SOURCE
    assert record["confirmed"] is True


def test_extract_requires_owner_and_retains_unused_contacts_locally(
    client, application
):
    register(client)
    content = SOURCE + "\n邮箱 sample@example.com 电话 13800138000"
    resume = client.post(
        "/api/resumes", json={"title": "原始", "content": content}
    ).json()

    class ContactCheckingGenerator(FakeGenerator):
        def extract(self, source):
            assert "sample@example.com" not in source
            assert "13800138000" not in source
            return super().extract(source)

    application.state.generator = ContactCheckingGenerator()
    result = client.post(
        f"/api/resumes/{resume['id']}/structure", json={"consent": True}
    ).json()
    assert result["source_document"]["personal"]["email"] == "sample@example.com"
    assert result["source_document"]["personal"]["phone"] == "13800138000"
    client.post("/api/auth/logout")
    register(client, "other@example.com")
    assert (
        client.post(
            f"/api/resumes/{resume['id']}/structure", json={"consent": True}
        ).status_code
        == 404
    )

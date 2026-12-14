from tests.conftest import JOB, SOURCE, register


def new_draft(client, **extra):
    response = client.post(
        "/api/resume-drafts", json={"title": "求职简历", "content": SOURCE, **extra}
    )
    assert response.status_code == 201, response.text
    return response.json()


def recognize(client, draft):
    response = client.post(
        f"/api/resume-drafts/{draft['id']}/recognize",
        json={"consent": True, "revision": draft["revision"]},
    )
    assert response.status_code == 200, response.text
    return response.json()


def publish(client, draft):
    return client.post(
        f"/api/resume-drafts/{draft['id']}/publish",
        json={"revision": draft["revision"]},
    )


def test_autosave_publish_removes_draft_and_preserves_formal_until_next_publish(client):
    register(client)
    draft = new_draft(client)
    assert client.get("/api/resumes?confirmed_only=true").json() == []
    assert len(client.get("/api/resume-drafts").json()) == 1
    assert publish(client, draft).status_code == 422
    assert (
        client.post(
            "/api/generations",
            json={"resume_id": draft["id"], "job_description": JOB, "consent": True},
        ).status_code
        == 409
    )
    draft = recognize(client, draft)
    formal = publish(client, draft)
    assert formal.status_code == 200, formal.text
    formal = formal.json()
    assert client.get("/api/resume-drafts").json() == []
    assert len(client.get("/api/resumes?confirmed_only=true").json()) == 1
    assert client.get(f"/api/resume-drafts/{draft['id']}").status_code == 404
    edit = new_draft(
        client, parent_resume_id=formal["id"], source_document=formal["source_document"]
    )
    edit["source_document"]["experience"][0]["organization"] = "核对后的公司"
    saved = client.patch(
        f"/api/resume-drafts/{edit['id']}",
        json={k: edit[k] for k in ["title", "content", "source_document", "revision"]},
    )
    assert saved.status_code == 200
    assert (
        client.get(f"/api/resumes/{formal['id']}").json()["source_document"][
            "experience"
        ][0]["organization"]
        == "示例公司"
    )
    updated = publish(client, saved.json())
    assert updated.status_code == 200
    assert updated.json()["id"] == formal["id"]
    assert (
        updated.json()["source_document"]["experience"][0]["organization"]
        == "核对后的公司"
    )
    assert client.get("/api/resume-drafts").json() == []


def test_stale_autosave_publish_and_parallel_formal_edits_do_not_overwrite(client):
    register(client)
    draft = recognize(client, new_draft(client))
    payload = {k: draft[k] for k in ["title", "content", "source_document", "revision"]}
    saved = client.patch(f"/api/resume-drafts/{draft['id']}", json=payload).json()
    assert (
        client.patch(f"/api/resume-drafts/{draft['id']}", json=payload).status_code
        == 409
    )
    assert publish(client, draft).status_code == 409
    formal = publish(client, saved).json()
    a = new_draft(
        client, parent_resume_id=formal["id"], source_document=formal["source_document"]
    )
    b = new_draft(
        client, parent_resume_id=formal["id"], source_document=formal["source_document"]
    )
    assert publish(client, a).status_code == 200
    assert publish(client, b).status_code == 409
    assert client.get(f"/api/resume-drafts/{b['id']}").status_code == 200


def test_incomplete_draft_and_owner_isolation(client):
    register(client)
    draft = new_draft(
        client, content="", source_document={"personal": {"name": "尚未完成"}}
    )
    assert client.get("/api/resumes").status_code == 200
    assert publish(client, draft).status_code == 422
    client.post("/api/auth/logout")
    register(client, "another@example.com")
    path = f"/api/resume-drafts/{draft['id']}"
    assert client.get(path).status_code == 404
    assert (
        client.patch(
            path, json={"title": "篡改", "content": "", "revision": 1}
        ).status_code
        == 404
    )
    assert publish(client, draft).status_code == 404
    assert client.delete(path).status_code == 404


def test_publish_legacy_unconfirmed_source_keeps_generation_history(client, resume):
    from tests.test_mvp import create_draft

    generation = create_draft(client, resume)
    legacy = client.post(
        f"/api/resumes/{resume['id']}/structure", json={"consent": True}
    ).json()
    assert client.delete(f"/api/resume-drafts/{resume['id']}").status_code == 409
    published = publish(client, legacy)
    assert published.status_code == 200
    saved = client.get(f"/api/generations/{generation['id']}").json()
    assert saved["resume_id"] == published.json()["id"]
    assert saved["generated_text"] == generation["generated_text"]
    assert saved["source_text"] == generation["source_text"]

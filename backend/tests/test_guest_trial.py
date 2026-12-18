"""Guest trial onboarding, data isolation, and multi-layer token quota tests."""

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.models.entities import TrialQuota
from tests.conftest import JOB, SOURCE, register


def make_ip_client(application, host: str) -> TestClient:
    return TestClient(
        application,
        client=(host, 50000),
        headers={"X-Requested-With": "JobResume"},
    )


def test_trial_onboarding_reuses_cookie_and_generates_from_sample(application):
    with make_ip_client(application, "203.0.113.10") as guest:
        started = guest.post("/api/auth/trial")
        assert started.status_code == 200, started.text
        body = started.json()
        assert body["user"]["is_guest"] is True
        assert body["user"]["trial_limit"] == 2
        assert body["user"]["trial_remaining"] == 2
        assert body["sample_resume"]["confirmed"] is True
        assert body["sample_resume"]["source_document"]["personal"]["name"]
        assert len(body["sample_job_description"]) >= 40

        # Repeated clicks in the same browser reuse the guest session & sample resume.
        again = guest.post("/api/auth/trial").json()
        assert again["user"]["id"] == body["user"]["id"]
        assert again["sample_resume"]["id"] == body["sample_resume"]["id"]

        # Guest accounts cannot be logged into via password credentials.
        assert (
            guest.post(
                "/api/auth/login",
                json={"email": body["user"]["email"], "password": "!guest-password"},
            ).status_code
            == 401
        )

        created = guest.post(
            "/api/generations",
            json={
                "resume_id": body["sample_resume"]["id"],
                "job_description": body["sample_job_description"],
                "consent": True,
            },
        )
        assert created.status_code == 201, created.text
        assert created.json()["status"] == "succeeded"
        assert guest.get("/api/auth/me").json()["trial_remaining"] == 1


def test_trial_quota_blocks_cookie_clearing_even_when_regular_quota_disabled(
    application,
):
    # Even if local APP_QUOTA_ENABLED=false, guest trial limits remain enforced.
    application.state.settings.quota_enabled = False
    calls = 0
    original_generate = application.state.generator.generate

    def counted_generate(source, job):
        nonlocal calls
        calls += 1
        return original_generate(source, job)

    application.state.generator.generate = counted_generate

    with make_ip_client(application, "203.0.113.25") as first_browser:
        trial = first_browser.post("/api/auth/trial").json()
        resume_id = trial["sample_resume"]["id"]
        for _ in range(2):
            resp = first_browser.post(
                "/api/generations",
                json={"resume_id": resume_id, "job_description": JOB, "consent": True},
            )
            assert resp.status_code == 201
        assert first_browser.get("/api/auth/me").json()["trial_remaining"] == 0
        blocked = first_browser.post(
            "/api/generations",
            json={"resume_id": resume_id, "job_description": JOB, "consent": True},
        )
        assert blocked.status_code == 429
        assert "体验模式今日免费额度" in blocked.json()["detail"]

    # Clearing cookies / opening a new incognito session on the same IP cannot bypass.
    with make_ip_client(application, "203.0.113.25") as incognito_browser:
        fresh = incognito_browser.post("/api/auth/trial").json()
        assert fresh["user"]["id"] != trial["user"]["id"]
        assert fresh["user"]["trial_remaining"] == 0
        # Data from the first guest session is isolated from the second guest session.
        assert incognito_browser.get(f"/api/resumes/{resume_id}").status_code == 404

        bypass_attempt = incognito_browser.post(
            "/api/generations",
            json={
                "resume_id": fresh["sample_resume"]["id"],
                "job_description": JOB,
                "consent": True,
            },
        )
        assert bypass_attempt.status_code == 429

        # Draft structure recognition also shares the same trial token guard.
        draft = incognito_browser.post(
            "/api/resume-drafts",
            json={"title": "草稿", "content": SOURCE},
        ).json()
        rec_attempt = incognito_browser.post(
            f"/api/resume-drafts/{draft['id']}/recognize",
            json={"consent": True, "revision": draft["revision"]},
        )
        assert rec_attempt.status_code == 429

    assert calls == 2
    with application.state.sessions() as db:
        keys = db.scalars(select(TrialQuota.scope_key)).all()
        assert all("203.0.113.25" not in key for key in keys)


def test_trial_global_cap_and_disable_switch_do_not_block_registered_users(application):
    settings = application.state.settings
    settings.trial_user_limit = 2
    settings.trial_ip_daily_limit = 2
    settings.trial_daily_global_limit = 2

    with make_ip_client(application, "198.51.100.1") as guest_one:
        trial_one = guest_one.post("/api/auth/trial").json()
        for _ in range(2):
            assert (
                guest_one.post(
                    "/api/generations",
                    json={
                        "resume_id": trial_one["sample_resume"]["id"],
                        "job_description": JOB,
                        "consent": True,
                    },
                ).status_code
                == 201
            )

    with make_ip_client(application, "198.51.100.2") as guest_two:
        trial_two = guest_two.post("/api/auth/trial").json()
        assert trial_two["user"]["trial_remaining"] == 0
        capped = guest_two.post(
            "/api/generations",
            json={
                "resume_id": trial_two["sample_resume"]["id"],
                "job_description": JOB,
                "consent": True,
            },
        )
        assert capped.status_code == 429
        assert "今日体验总名额已满" in capped.json()["detail"]

    # Registered accounts still work under their own regular quota.
    with make_ip_client(application, "198.51.100.2") as formal_client:
        register(formal_client, "member@example.com")
        formal_resume = formal_client.post(
            "/api/resumes", json={"title": "正式简历", "content": SOURCE}
        ).json()
        assert (
            formal_client.post(
                "/api/generations",
                json={
                    "resume_id": formal_resume["id"],
                    "job_description": JOB,
                    "consent": True,
                },
            ).status_code
            == 201
        )

    settings.trial_enabled = False
    with make_ip_client(application, "198.51.100.3") as guest_three:
        assert guest_three.post("/api/auth/trial").status_code == 403

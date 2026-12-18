"""Tests for SSE streaming, Request-ID tracing, telemetry metrics, and evals."""

import json

import httpx
from pydantic import SecretStr

from app.core.config import Settings
from app.integrations.llm import ModelError, ResumeGenerator
from evals.run_eval import render_markdown, run_offline_eval

JOB_TEXT = (
    "招聘高级前端与 AI 全栈工程师，要求熟练使用 React、TypeScript 与性能优化，"
    "具备前后端接口联调经验。"
)


def _parse_sse(raw: str) -> list[tuple[str, dict]]:
    events: list[tuple[str, dict]] = []
    for frame in raw.strip().split("\n\n"):
        if not frame.strip():
            continue
        event_name = "message"
        data_lines: list[str] = []
        for line in frame.splitlines():
            if line.startswith("event:"):
                event_name = line[6:].strip()
            elif line.startswith("data:"):
                data_lines.append(line[5:].strip())
        if data_lines:
            events.append((event_name, json.loads("\n".join(data_lines))))
    return events


def test_request_id_header_echoed_and_sanitized(client):
    ok = client.get("/api/health", headers={"X-Request-ID": "trace-abc_123"})
    assert ok.status_code == 200
    assert ok.headers["x-request-id"] == "trace-abc_123"

    sanitized = client.get("/api/health", headers={"X-Request-ID": "bad id!@#"})
    assert sanitized.status_code == 200
    assert sanitized.headers["x-request-id"] != "bad id!@#"
    assert len(sanitized.headers["x-request-id"]) == 16


def test_sync_generation_persists_guardrail_metrics(client, resume):
    response = client.post(
        "/api/generations",
        json={"resume_id": resume["id"], "job_description": JOB_TEXT, "consent": True},
        headers={"X-Request-ID": "sync-req-001"},
    )
    assert response.status_code == 201
    data = response.json()
    metrics = data["metrics"]
    assert metrics is not None
    assert metrics["request_id"] == "sync-req-001"
    assert metrics["streamed"] is False
    assert metrics["source_blocks"] >= 1
    assert metrics["total_items"] >= 1
    assert metrics["verified_quotes"] == metrics["total_items"]
    assert metrics["numeric_restored"] == 0
    assert "redacting" in metrics["stage_timings_ms"]
    assert "verifying" in metrics["stage_timings_ms"]


def test_stream_generation_emits_ordered_sse_stages_and_persists_metrics(
    client, resume
):
    response = client.post(
        "/api/generations/stream",
        json={"resume_id": resume["id"], "job_description": JOB_TEXT, "consent": True},
        headers={"X-Request-ID": "sse-req-001"},
    )
    assert response.status_code == 200
    assert "text/event-stream" in response.headers["content-type"]
    assert response.headers["x-request-id"] == "sse-req-001"

    events = _parse_sse(response.text)
    event_names = [name for name, _ in events]
    assert "stage" in event_names
    assert "delta" in event_names
    assert event_names[-1] == "done"

    done_stages = [
        payload["stage"]
        for name, payload in events
        if name == "stage" and payload.get("status") == "done"
    ]
    assert done_stages == [
        "redacting",
        "calling_model",
        "verifying_quotes",
        "verifying_numbers",
        "assembling",
    ]

    done_payload = events[-1][1]
    assert done_payload["status"] == "succeeded"
    assert done_payload["metrics"]["streamed"] is True
    assert done_payload["metrics"]["request_id"] == "sse-req-001"
    assert (
        done_payload["metrics"]["verified_quotes"]
        == done_payload["metrics"]["total_items"]
    )

    fetched = client.get(f"/api/generations/{done_payload['id']}")
    assert fetched.status_code == 200
    assert fetched.json()["metrics"]["streamed"] is True


def test_stream_generation_error_emits_error_event_without_faking_success(
    client, resume, application
):
    def boom(*_args):
        raise ModelError("上游模型暂时限流")

    application.state.generator.generate = boom
    response = client.post(
        "/api/generations/stream",
        json={"resume_id": resume["id"], "job_description": JOB_TEXT, "consent": True},
    )
    assert response.status_code == 200
    events = _parse_sse(response.text)
    assert events[-1][0] == "error"
    assert "上游模型暂时限流" in events[-1][1]["detail"]

    generation_id = events[-1][1]["generation_id"]
    record = client.get(f"/api/generations/{generation_id}").json()
    assert record["status"] == "failed"
    assert record["metrics"]["streamed"] is True


def test_offline_eval_harness_passes_all_guardrails():
    summary = run_offline_eval()
    m = summary["metrics"]
    assert summary["cases_evaluated"] >= 3
    assert m["schema_compliance_rate"] == 1.0
    assert m["contact_redaction_rate"] == 1.0
    assert m["quote_grounding_rate"] == 1.0
    assert m["numeric_hallucination_catch_rate"] == 1.0
    assert m["adversarial_guardrail_block_rate"] == 1.0
    assert m["avg_jd_keyword_hit_rate"] >= 0.8
    report = render_markdown(summary)
    assert "AI Guardrail & Quality Evaluation Report" in report


def test_readiness_probe_reports_database_and_model_status(client):
    resp = client.get("/api/health/ready")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ready"
    assert body["database"] == "ok"
    assert isinstance(body["schema_revision"], str)
    assert body["model_configured"] is True


def test_english_trial_sample_and_output_lang_generation(client, application):
    from app.schemas.resume import TailoredResult

    seen_langs: list[str] = []

    def english_stub(source: str, job: str, *, output_lang: str = "zh"):
        seen_langs.append(output_lang)
        first_line = source.splitlines()[0]
        return TailoredResult.model_validate(
            {
                "sections": [
                    {
                        "heading": "个人简介",
                        "items": [
                            {
                                "text": first_line,
                                "source_quote": first_line,
                                "entry_id": "",
                                "field": "name",
                            }
                        ],
                    }
                ],
                "gaps": ["Kubernetes"],
                "suggestions": ["Verify production metrics"],
            }
        )

    application.state.generator.generate = english_stub

    trial = client.post("/api/auth/trial?lang=en")
    assert trial.status_code == 200
    body = trial.json()
    assert "Alex Lin" in body["sample_resume"]["content"]
    assert "Senior AI Full-Stack Engineer" in body["sample_job_description"]

    res = client.post(
        "/api/generations/stream",
        json={
            "resume_id": body["sample_resume"]["id"],
            "job_description": body["sample_job_description"],
            "consent": True,
            "output_lang": "en",
        },
    )
    assert res.status_code == 200
    events = _parse_sse(res.text)
    assert events[-1][0] == "done"
    assert events[-1][1]["status"] == "succeeded"
    assert seen_langs == ["en"]


def test_llm_router_falls_back_on_transient_503_without_retrying_400(monkeypatch):
    calls: list[str] = []
    valid_content = json.dumps(
        {
            "sections": [
                {
                    "heading": "个人简介",
                    "items": [
                        {
                            "text": "Alex Lin",
                            "source_id": "S1",
                            "entry_id": "",
                            "field": "name",
                        }
                    ],
                }
            ],
            "gaps": [],
            "suggestions": [],
        }
    )

    class FakeClient:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def post(self, url, headers=None, json=None):
            calls.append(json["model"])
            req = httpx.Request("POST", url)
            if json["model"] == "primary-model":
                return httpx.Response(503, request=req, json={"error": "overloaded"})
            return httpx.Response(
                200,
                request=req,
                json={
                    "choices": [{"message": {"content": valid_content}}],
                    "usage": {
                        "prompt_tokens": 100,
                        "completion_tokens": 50,
                        "total_tokens": 150,
                    },
                },
            )

    monkeypatch.setattr(httpx, "Client", FakeClient)
    settings = Settings(
        model_base_url="https://primary.example/v1",
        model_api_key=SecretStr("k1"),
        model_name="primary-model",
        model_fallback_base_url="https://backup.example/v1",
        model_fallback_api_key=SecretStr("k2"),
        model_fallback_name="backup-model",
        model_max_retries=0,
    )
    gen = ResumeGenerator(settings)
    result = gen.generate(
        "Alex Lin\nSenior AI Full-Stack Engineer", "Hiring engineer", output_lang="en"
    )
    assert result.sections[0].items[0].text == "Alex Lin"
    assert calls == ["primary-model", "backup-model"]
    assert gen.last_model_name == "backup-model"
    assert gen.last_usage == {
        "prompt_tokens": 100,
        "completion_tokens": 50,
        "total_tokens": 150,
    }

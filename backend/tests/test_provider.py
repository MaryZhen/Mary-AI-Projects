"""Exercise the actual HTTP adapter, replacing only the network transport."""

import json

import httpx
import pytest

from app.core.config import Settings
from app.integrations.llm import (
    ModelError,
    ResumeGenerator,
    resolve_references,
    source_blocks,
)
from tests.conftest import JOB, SOURCE, FakeGenerator


@pytest.mark.parametrize(
    "case",
    ["valid", "invalid-json", "http-error", "timeout", "unknown-id", "copied-quote"],
)
@pytest.mark.parametrize("deepseek", [False, True])
def test_http_adapter(monkeypatch, case, deepseek):
    original_client = httpx.Client

    def respond(request):
        assert request.headers["authorization"] == "Bearer test-key"
        assert request.url.path == "/v1/chat/completions"
        payload = json.loads(request.content)
        if deepseek:
            assert payload["thinking"] == {"type": "disabled"}
        else:
            assert "thinking" not in payload
        assert payload["max_tokens"] == 3500
        model_input = json.loads(payload["messages"][1]["content"])
        assert "resume" not in model_input
        assert model_input["resume_blocks"]["S2"] in SOURCE
        if case == "timeout":
            raise httpx.ReadTimeout("test", request=request)
        if case == "http-error":
            return httpx.Response(503)
        result = FakeGenerator().generate(SOURCE, JOB).model_dump()
        for section in result["sections"]:
            for item in section["items"]:
                quote = item.pop("source_quote")
                item["source_id"] = next(
                    key
                    for key, value in model_input["resume_blocks"].items()
                    if value == quote
                )
                if case == "unknown-id":
                    item["source_id"] = "S999999"
                if case == "copied-quote":
                    item["source_quote"] = "模型自行改写的引用"
        content = "not-json" if case == "invalid-json" else json.dumps(result)
        return httpx.Response(
            200, json={"choices": [{"message": {"content": content}}]}
        )

    monkeypatch.setattr(
        httpx,
        "Client",
        lambda **kwargs: original_client(
            transport=httpx.MockTransport(respond), **kwargs
        ),
    )
    generator = ResumeGenerator(
        Settings(
            _env_file=None,
            model_base_url=(
                "https://api.deepseek.com/v1"
                if deepseek
                else "https://example.invalid/v1"
            ),
            model_api_key="test-key",
            model_name="test-model",
        )
    )
    if case == "valid":
        generated = generator.generate(SOURCE, JOB)
        assert (
            generated.sections[0].items[0].source_quote == source_blocks(SOURCE)["S2"]
        )
    else:
        with pytest.raises(ModelError):
            generator.generate(SOURCE, JOB)


def test_source_blocks_preserve_verbatim_text_and_bound_long_paragraphs():
    source = (
        "  使用 React 18 开发。\r\n\r\n" + "项目描述。" * 500 + "\n重复经历\n重复经历"
    )
    blocks = source_blocks(source)
    assert blocks["S1"] == "使用 React 18 开发。"
    assert all(text in source and len(text) <= 1000 for text in blocks.values())
    assert list(blocks.values()).count("重复经历") == 2
    assert "".join(list(blocks.values())[1:-2]) == "项目描述。" * 500


def test_resolved_quote_comes_only_from_selected_source():
    blocks = {"S1": "负责React页面开发。", "S2": "参与另一个项目。"}
    content = json.dumps(
        {
            "sections": [
                {
                    "heading": "工作经历",
                    "items": [
                        {"text": "负责前端页面开发。", "source_id": "S1"},
                    ],
                }
            ],
            "gaps": [],
            "suggestions": [],
        }
    )
    result = resolve_references(content, blocks)
    assert result.sections[0].items[0].source_quote == blocks["S1"]

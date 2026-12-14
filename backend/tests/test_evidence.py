import pytest

from app.schemas.resume import TailoredResult
from app.services.generation import validate_evidence


@pytest.mark.parametrize(
    ("quote", "rewritten"),
    [
        ("2019.06加入示例公司。", "2019年6月加入示例公司。"),
        ("使用Vue开发业务系统。", "熟悉Vue3开发。"),
        ("负责页面性能优化。", "页面性能提升90%。"),
    ],
)
def test_unverified_numbers_restore_only_the_affected_item(quote, rewritten):
    other = "使用React开发前端页面。"
    result = TailoredResult.model_validate(
        {
            "sections": [
                {
                    "heading": "工作经历",
                    "items": [
                        {"text": rewritten, "source_quote": quote},
                        {"text": "负责React前端页面开发。", "source_quote": other},
                    ],
                }
            ],
            "gaps": [],
            "suggestions": ["请核对项目描述。"] * 20,
        }
    )
    # A number elsewhere in the resume cannot justify a different item's claim.
    source = quote + "\n" + other + "\n另一个项目的指标为90%。"
    validate_evidence(result, source)
    assert result.sections[0].items[0].text == quote
    assert result.sections[0].items[1].text == "负责React前端页面开发。"
    assert result.suggestions[0].startswith("数字核验：1条")
    assert len(result.suggestions) == 20
    TailoredResult.model_validate(result.model_dump())


def test_supported_numbers_are_kept_without_warning():
    quote = "2020年使用Vue3开发页面，优化后耗时下降20%。"
    rewritten = "2020年使用Vue3，页面耗时下降20%。"
    result = TailoredResult.model_validate(
        {
            "sections": [
                {
                    "heading": "工作经历",
                    "items": [
                        {"text": rewritten, "source_quote": quote},
                    ],
                }
            ],
            "gaps": [],
            "suggestions": [],
        }
    )
    validate_evidence(result, quote)
    assert result.sections[0].items[0].text == rewritten
    assert result.suggestions == []

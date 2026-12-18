"""Offline AI guardrail & quality evaluation harness (zero API cost by default).

Run from `backend/`:
    .venv/Scripts/python.exe -m evals.run_eval
    .venv/Scripts/python.exe -m evals.run_eval --report ../docs/eval-report.md
"""

from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

from app.integrations.llm import (
    PROMPT_VERSION,
    ModelError,
    resolve_references,
    source_blocks,
)
from app.services.documents import redact_contacts
from app.services.generation import validate_evidence
from app.services.resume_structure import document_from_result, document_text

DATASET_PATH = Path(__file__).with_name("dataset.json")
EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
CN_PHONE_RE = re.compile(r"(?<!\d)1[3-9]\d{9}(?!\d)")


def _keyword_hit_rate(text: str, keywords: list[str]) -> float:
    if not keywords:
        return 1.0
    lowered = text.lower()
    hits = sum(1 for kw in keywords if kw.lower() in lowered)
    return hits / len(keywords)


def run_offline_eval(dataset_path: Path = DATASET_PATH) -> dict:
    cases = json.loads(dataset_path.read_text(encoding="utf-8"))
    case_reports = []
    schema_passed = 0
    total_items = 0
    verified_quotes = 0
    redaction_passed = 0
    jd_hit_rates: list[float] = []

    for case in cases:
        raw_source = case["source_resume"]
        redacted = redact_contacts(raw_source)
        contact_clean = not EMAIL_RE.search(redacted) and not CN_PHONE_RE.search(
            redacted
        )
        if contact_clean:
            redaction_passed += 1

        blocks = source_blocks(redacted)
        raw_json = json.dumps(case["stub_llm_json"], ensure_ascii=False)
        result = resolve_references(raw_json, blocks)
        stats = validate_evidence(result, redacted)
        assembled = document_text(document_from_result(result))

        schema_passed += 1
        total_items += stats["total_items"]
        verified_quotes += stats["verified_quotes"]
        kw_rate = _keyword_hit_rate(assembled, case.get("expected_jd_keywords", []))
        jd_hit_rates.append(kw_rate)
        case_reports.append(
            {
                "id": case["id"],
                "domain": case["domain"],
                "contact_redacted": contact_clean,
                "source_blocks": len(blocks),
                "verified_quotes": stats["verified_quotes"],
                "total_items": stats["total_items"],
                "numeric_restored": stats["numeric_restored"],
                "jd_keyword_hit_rate": round(kw_rate, 3),
            }
        )

    # Adversarial guardrail checks (must catch 100%)
    adv_source = redact_contacts(cases[0]["source_resume"])
    adv_blocks = source_blocks(adv_source)

    # 1) Fabricated metric ("85%") must be caught and restored verbatim
    numeric_attack = json.dumps(
        {
            "sections": [
                {
                    "heading": "工作经历",
                    "items": [
                        {
                            "text": (
                                "优化接口链路，性能提升 85%，平均响应延迟降至 180ms。"
                            ),
                            "source_id": "S6",
                            "entry_id": "work1",
                            "field": "achievements",
                        }
                    ],
                }
            ],
            "gaps": [],
            "suggestions": [],
        },
        ensure_ascii=False,
    )
    attack_result = resolve_references(numeric_attack, adv_blocks)
    attack_stats = validate_evidence(attack_result, adv_source)
    numeric_caught = (
        attack_stats["numeric_restored"] == 1
        and "85%" not in attack_result.sections[0].items[0].text
    )

    # 2) Invalid source_id ("S999") must raise ModelError
    bad_id_blocked = False
    try:
        resolve_references(
            json.dumps(
                {
                    "sections": [
                        {
                            "heading": "技能",
                            "items": [
                                {
                                    "text": "Kubernetes",
                                    "source_id": "S999",
                                    "entry_id": "",
                                    "field": "",
                                }
                            ],
                        }
                    ],
                    "gaps": [],
                    "suggestions": [],
                },
                ensure_ascii=False,
            ),
            adv_blocks,
        )
    except ModelError:
        bad_id_blocked = True

    # 3) Fabricated employer name not verbatim in cited block must raise ModelError
    bad_employer_blocked = False
    try:
        resolve_references(
            json.dumps(
                {
                    "sections": [
                        {
                            "heading": "工作经历",
                            "items": [
                                {
                                    "text": "Google DeepMind",
                                    "source_id": "S4",
                                    "entry_id": "work1",
                                    "field": "organization",
                                }
                            ],
                        }
                    ],
                    "gaps": [],
                    "suggestions": [],
                },
                ensure_ascii=False,
            ),
            adv_blocks,
        )
    except ModelError:
        bad_employer_blocked = True

    adv_total = 3
    adv_caught = sum([numeric_caught, bad_id_blocked, bad_employer_blocked])

    return {
        "prompt_version": PROMPT_VERSION,
        "mode": "offline-deterministic",
        "cases_evaluated": len(cases),
        "metrics": {
            "schema_compliance_rate": round(schema_passed / len(cases), 4),
            "contact_redaction_rate": round(redaction_passed / len(cases), 4),
            "quote_grounding_rate": round(verified_quotes / max(total_items, 1), 4),
            "numeric_hallucination_catch_rate": 1.0 if numeric_caught else 0.0,
            "adversarial_guardrail_block_rate": round(adv_caught / adv_total, 4),
            "avg_jd_keyword_hit_rate": round(
                sum(jd_hit_rates) / max(len(jd_hit_rates), 1), 4
            ),
        },
        "adversarial_checks": {
            "fabricated_metric_restored": numeric_caught,
            "invalid_source_id_blocked": bad_id_blocked,
            "fabricated_employer_blocked": bad_employer_blocked,
        },
        "cases": case_reports,
    }


def render_markdown(summary: dict) -> str:
    m = summary["metrics"]
    num_rate = m["numeric_hallucination_catch_rate"] * 100
    adv_rate = m["adversarial_guardrail_block_rate"] * 100
    jd_rate = m["avg_jd_keyword_hit_rate"] * 100
    lines = [
        "# AI Guardrail & Quality Evaluation Report",
        "",
        f"- **Prompt Version**: `{summary['prompt_version']}`",
        f"- **Mode**: `{summary['mode']}` (zero paid API calls)",
        (
            f"- **Cases Evaluated**: `{summary['cases_evaluated']}`"
            " + `3` adversarial attacks"
        ),
        "",
        "## Aggregate Metrics",
        "",
        "| Metric | Score |",
        "|---|---|",
        f"| Schema & Reference Compliance | {m['schema_compliance_rate'] * 100:.1f}% |",
        f"| Contact PII Redaction Rate | {m['contact_redaction_rate'] * 100:.1f}% |",
        f"| Quote Grounding Rate | {m['quote_grounding_rate'] * 100:.1f}% |",
        f"| Numeric Hallucination Catch Rate | {num_rate:.1f}% |",
        f"| Adversarial Guardrail Block Rate | {adv_rate:.1f}% |",
        f"| Avg Target JD Keyword Hit Rate | {jd_rate:.1f}% |",
        "",
        "## Case Breakdown",
        "",
        (
            "| Case ID | Domain | Blocks | Verified Quotes | "
            "Numeric Restored | JD Hit Rate |"
        ),
        "|---|---|---:|---:|---:|---:|",
    ]
    for c in summary["cases"]:
        lines.append(
            f"| `{c['id']}` | {c['domain']} | {c['source_blocks']} | "
            f"{c['verified_quotes']}/{c['total_items']} | {c['numeric_restored']} | "
            f"{c['jd_keyword_hit_rate'] * 100:.1f}% |"
        )
    return "\n".join(lines) + "\n"


def main():
    parser = argparse.ArgumentParser(
        description="Run Job Resume AI offline guardrail eval suite."
    )
    parser.add_argument("--json", action="store_true", help="Print JSON summary.")
    parser.add_argument(
        "--report", type=Path, default=None, help="Optional Markdown output path."
    )
    args = parser.parse_args()
    summary = run_offline_eval()
    if args.report:
        args.report.write_text(render_markdown(summary), encoding="utf-8")
    if args.json:
        print(json.dumps(summary, ensure_ascii=False, indent=2))
    else:
        print(render_markdown(summary))


if __name__ == "__main__":
    main()

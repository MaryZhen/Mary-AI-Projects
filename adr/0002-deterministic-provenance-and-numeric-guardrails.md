# ADR-0002: Deterministic Provenance & Numeric Guardrails

- **Status**: Accepted
- **Date**: 2026-12-18

## Context

The highest-severity failure mode in AI resume tools is **hallucination**: inventing employers, inflating dates, or fabricating impressive metrics (e.g., adding "improved latency by 85%" when the candidate never wrote that). Asking an LLM to "please be truthful" or running a second LLM-as-a-Judge call adds latency, doubles token cost, and remains non-deterministic.

## Decision

Enforce a **two-layer deterministic guardrail** in `backend/app/integrations/llm.py` and `backend/app/services/generation.py`:

1. **Indexed Source-Block Provenance (`source_id`)**:
   - Before calling the model, the backend redacts common contact PII and splits the candidate's confirmed resume into exact numbered blocks (`S1..Sn`, max 1,000 chars each).
   - The LLM is forbidden from echoing free-form quotes; it must cite an existing `source_id` per item.
   - The backend resolves `source_quote = blocks[source_id]` directly from server memory. Invalid IDs or non-verbatim header/employer/date fields immediately fail validation (`ModelError`) without exposing unverified content.

2. **Deterministic Numeric Consistency Guardrail**:
   - Every numeric token (integers, decimals, percentages, dates, version numbers) in a rewritten `item.text` is checked against the numeric set extracted from its resolved `source_quote`.
   - If any new/unverified number appears, the backend **automatically reverts that single item verbatim to `source_quote`** and prepends an explicit verification notice to `suggestions` — zero extra LLM tokens spent.

3. **Offline Adversarial Eval Gate (`backend/evals/run_eval.py`)**:
   - Every CI run executes synthetic multi-domain cases plus three adversarial hallucination attacks (fabricated `85%` metric, invalid `S999` ID, fabricated employer) at zero API cost.

## Consequences

- **Positive**: 100% deterministic, sub-millisecond verification latency, zero extra API cost, and transparent observability (`verified_quotes`, `numeric_restored`) surfaced directly to the user.
- **Trade-off**: Legitimate unit conversions by the model (e.g., rewriting `"1000ms"` as `"1s"`) are conservatively reverted to the original phrasing — an intentional bias toward factual safety over stylistic aggressiveness.

# ADR-0003: Zero-Dependency Client Word Diff & Live ATS Keyword Scoring

- **Status**: Accepted
- **Date**: 2026-12-18

## Context

In the refinement workbench (`ResultPage`), users need two fast feedback loops while manually editing their tailored resume:
1. Understanding **exactly what changed** between their original resume and each AI rewrite, with one-click recovery if they dislike a phrasing change.
2. Knowing **which target JD keywords** are covered or still missing as they edit — without paying LLM token costs or waiting seconds per keystroke.

## Decision

Implement both engines as **pure, zero-dependency TypeScript modules** running deterministically in the browser:

1. **Bilingual Word/CJK LCS Diff (`frontend/src/utils/textDiff.ts`)**:
   - Tokenizes ASCII/English terms as whole words (`[A-Za-z0-9_+#.-]+`) and CJK ideographs individually (`[\u4e00-\u9fff]`) so mixed Chinese-English technical resumes produce clean, natural inline diffs.
   - Trims common prefix/suffix tokens before computing an LCS table (capped at 360 middle tokens with graceful coarse fallback) to guarantee sub-millisecond frame times.
   - Pairs with `restoreSnippetInDocument()`, which immutably reverts a chosen rewrite in the structured `ResumeDocument` and pushes onto the Undo/Redo stack (`useUndoRedo`).

2. **Deterministic Live ATS Matcher (`frontend/src/utils/atsMatcher.ts`)**:
   - Combines a curated bilingual engineering taxonomy (with alias normalization such as `TS`/`TypeScript`, `K8s`/`Kubernetes`, `容器化`/`Docker`) and dynamic uppercase tech-term extraction from the target JD.
   - Recomputes matched/missing chips and score delta vs. the original resume on every edit via `useMemo` at zero token cost.

## Consequences

- **Positive**: Instantaneous (<2 ms) visual feedback on every keystroke, zero external bundle bloat, works offline, and cleanly separated from LLM factual rewriting (explicit UI disclaimer reminds users never to add skills they don't genuinely have).
- **Trade-off**: Lexical matching does not capture deep semantic synonyms outside the curated alias map; this is intentionally positioned as a fast coverage aid complementing the LLM's semantic `gaps` analysis.

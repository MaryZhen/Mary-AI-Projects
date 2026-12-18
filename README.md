# Job Resume AI

**English** | [简体中文](./README.zh-CN.md)

A production-oriented, **fact-grounded bilingual (EN / ZH) AI resume tailoring workbench** built with **React 19 + TypeScript + Vite** and **FastAPI + SQLAlchemy + Alembic**.

Unlike generic chat wrappers, every AI rewrite is constrained to a structured JSON contract, bound to a deterministic source block (`source_id`), verified against fabricated metrics, streamed over a 5-stage SSE pipeline with `AbortController` cancellation, and exported cleanly to 5 executive Word (`.docx`) templates or selectable-text vector PDF.

> **Live Demo**: http://43.153.119.205/
> - **Zero-signup walkthrough**: Switch to **EN** at the top right and click **Free Trial** to load a synthetic Senior Engineer resume + target JD immediately.
> - **Public demo safeguards**: Guest sessions include 2 free live AI generations (protected by per-IP & global daily quotas). Served over HTTP preview until a custom HTTPS domain is bound.

---

## Engineering Highlights

| Pillar | What's Implemented | Verified Result / Proof |
|---|---|---|
| **Anti-Hallucination Guardrails** | Source-block indexing (`S1..Sn`), verbatim header/employer checks, deterministic numeric verification (reverts unverified numbers to source verbatim) | **100%** schema compliance, **100%** quote grounding, **100%** adversarial catch rate in `backend/evals/run_eval.py` |
| **Streaming & Resilience** | `POST /api/generations/stream` (5-stage typed SSE pipeline + `AbortController` clean DB rollback), bounded exponential backoff on 429/5xx, optional fallback LLM route | Zero zombie `generating` rows on abort; never retries non-retryable 4xx / schema rejections |
| **Observability & Readiness** | Global `X-Request-ID` tracing, PII-safe structured JSON request logs, per-generation `metrics` persistence (latency, stage timings, tokens, guardrail stats), `/api/health/ready` | Full telemetry card surfaced in the Result workbench (`Match Analysis` tab) |
| **Frontend Workbench Craft** | `100vh` split refinement workbench, zero-dependency bilingual LCS Word Diff + one-click restore, real-time client-side ATS keyword matcher (0 LLM cost), Undo/Redo snapshot stack (`Ctrl+Z/Y/S`), A4 `ResizeObserver` pagination guides + vector PDF print | Entry JS chunk reduced **97.6%** (`1,216.45 kB` → `29.09 kB` via `React.lazy` + `manualChunks`) |
| **Security & Anti-Abuse** | Pre-send contact PII redaction, HttpOnly cookie sessions + custom CSRF header, anti-enumeration email password reset (single-use SHA-256 tokens + full session revocation via Resend/SMTP), SSRF DNS-pinned URL fetching, multi-layer atomic SQL quotas (user / IP-hash register & generation / global caps) | Zero plaintext IPs or raw resumes stored in logs; optimistic locking (`revision`) on edits & draft publishing |
| **True Bilingual UX (`EN` / `ZH`)** | One-click UI toggle syncing Ant Design locales, English/Chinese guest demo resumes (`?lang=en`), bilingual LLM output (`output_lang`), A4 preview headings, and `.docx` export (`?lang=en`) | Tested end-to-end across Vitest, Pytest, and Playwright (`1280×720` & `1440×900`) |

---

## System Architecture

```mermaid
flowchart LR
    subgraph Client["Frontend Workbench (React 19 · TS · Vite · Ant Design)"]
        UI["100vh Split Workbench\nWorkspace · Result · History"]
        SSEClient["fetch + ReadableStream\nAbortController SSE Client"]
        Engines["Zero-Dep Client Engines\nWord Diff · Live ATS · Undo/Redo"]
        A4["Isolated Light A4 Canvas\n5 Templates · Page Guides · Vector PDF"]
    end

    subgraph API["Backend API (FastAPI · SQLAlchemy · Alembic)"]
        MW["Middleware\nX-Request-ID · CSRF · Security Headers"]
        Gen["Generation Pipeline\nRedaction → Stream → Quote/Numeric Guardrails"]
        Router["Resilient LLM Router\nPrimary + Optional Fallback · 429/5xx Backoff"]
        Doc["Document & Export Services\nPDF/DOCX Parse · Local OCR · 5-Style DOCX"]
        Health["Probes\n/api/health · /api/health/ready"]
    end

    subgraph Storage["State & External Providers"]
        DB[("SQLite (Dev) /\nPostgreSQL (Prod)")]
        LLM["OpenAI-Compatible LLM\n(DeepSeek / Fallback)"]
    end

    UI --> SSEClient --> MW --> Gen
    UI --> Engines
    UI --> A4
    Gen --> Router --> LLM
    Gen --> DB
    Doc --> DB
    Health --> DB
```

---

## Architecture Decision Records (ADRs)

Key design trade-offs are documented in [`adr/`](./adr/):

1. [ADR-0001: Why SSE Streaming over WebSockets](./adr/0001-sse-streaming-over-websocket.md)
2. [ADR-0002: Deterministic Provenance & Numeric Guardrails](./adr/0002-deterministic-provenance-and-numeric-guardrails.md)
3. [ADR-0003: Zero-Dependency Client Word Diff & Live ATS Scoring](./adr/0003-zero-dependency-client-diff-and-ats-scoring.md)

---

## Quick Start (Local Development)

**Prerequisites**: Python `3.14`, Node `24`.

```bash
# 1. Install backend & frontend dependencies
python -m venv backend/.venv
# Windows PowerShell:
backend/.venv/Scripts/python.exe -m pip install -r backend/requirements-dev.lock
# macOS / Linux:
# backend/.venv/bin/python -m pip install -r backend/requirements-dev.lock
npm ci

# 2. (Optional) Configure a real LLM provider for live generation
cp backend/.env.example backend/.env
# Set APP_MODEL_BASE_URL, APP_MODEL_API_KEY, APP_MODEL_NAME (and optional FALLBACK_*)

# 3. Start backend (auto-runs Alembic migrations on :8000) and frontend (:5173)
npm run backend-dev
npm run dev
```

Open http://127.0.0.1:5173 — switch to **EN** at the top right and click **Free Trial** to explore the full workbench with pre-seeded synthetic English sample data.

---

## Testing, Offline AI Evals & Build

All automated tests and the offline evaluation suite use deterministic stubs and synthetic fixtures (**zero paid API calls**):

```bash
# Backend lint, format, unit/integration/migration suite, and offline AI guardrail evals
cd backend
.venv/Scripts/python.exe -m ruff check .
.venv/Scripts/python.exe -m ruff format --check .
.venv/Scripts/python.exe -m pytest -q
.venv/Scripts/python.exe -m evals.run_eval

# Frontend unit tests, typecheck + production bundle build, and Playwright E2E
cd ..
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

### Sample Offline Eval Output (`python -m evals.run_eval`)

| Metric | Score |
|---|---|
| Schema & Reference Compliance | `100.0%` |
| Contact PII Redaction Rate | `100.0%` |
| Quote Grounding Rate | `100.0%` |
| Numeric Hallucination Catch Rate | `100.0%` |
| Adversarial Guardrail Block Rate | `100.0%` |
| Avg Target JD Keyword Hit Rate | `100.0%` |

---

## Key API Endpoints

| Method & Path | Purpose |
|---|---|
| `GET /api/health` / `GET /api/health/ready` | Liveness probe & DB/migration/model readiness probe |
| `POST /api/auth/trial?lang=en` | Zero-signup guest sandbox with 3-layer atomic anti-abuse quota |
| `POST /api/generations/stream` | 5-stage typed SSE generation pipeline (`output_lang: "zh" \| "en"`) |
| `PATCH /api/generations/{id}` | Structured resume edits protected by optimistic locking (`revision`) |
| `GET /api/generations/{id}/export?template=engineer&lang=en` | Deterministic structured `.docx` export across 5 templates |
| `POST /api/jobs/from-link` / `POST /api/jobs/from-screenshot` | SSRF-hardened JD fetcher & local OCR screenshot extractor |

---

## Repository Structure

```text
├── adr/                        # Public Architecture Decision Records
├── backend/
│   ├── app/
│   │   ├── core/               # Settings, password hashing, opaque session tokens
│   │   ├── integrations/       # Resilient LLM router (streaming, backoff, fallback)
│   │   ├── models/             # SQLAlchemy ORM models
│   │   ├── repositories/       # User-scoped data access
│   │   ├── routers/            # auth, health, resumes, drafts, jobs, generations
│   │   ├── schemas/            # Strict Pydantic v2 contracts
│   │   └── services/           # SSE pipeline, guardrails, OCR, 5 DOCX templates
│   ├── evals/                  # Zero-cost offline AI guardrail benchmark suite
│   ├── migrations/             # Alembic schema migrations (0001..0008)
│   └── tests/                  # Pytest API, migration, streaming & eval tests
├── frontend/src/
│   ├── components/             # AppShell, ResumeDetailDrawer, StructuredResumeEditor, ResumeTemplates
│   ├── pages/                  # Lazy-loaded Login/Auth, Workspace, ResultPage, HistoryPage
│   ├── utils/                  # Bilingual LCS Word Diff & Live ATS Matcher
│   ├── i18n.tsx                # Zero-dependency EN/ZH localization context
│   └── useUndoRedo.ts          # Immutable snapshot history stack with coalescing
├── e2e/                        # Playwright visual & workflow E2E specs
└── DEPLOYMENT.md               # Docker, PostgreSQL Compose, and CI/CD reference
```

---

## Deployment & Honest Scope Boundaries

- Docker, PostgreSQL Compose, and GitHub Actions CI/CD workflows are documented in [DEPLOYMENT.md](./DEPLOYMENT.md).
- Automated CI runs against an isolated PostgreSQL 17 service for migrations and API tests, plus offline guardrail evals, Vitest, Vite build, and Playwright Chromium E2E.
- **Explicit non-goals**: automated job-board scraping/auto-apply, login-wall bypassing, or claiming zero semantic errors — provenance and numeric checks dramatically reduce fabrication risk, while final review always stays with the human user.

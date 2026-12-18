# ADR-0001: SSE Streaming over WebSockets for AI Generation Pipeline

- **Status**: Accepted
- **Date**: 2026-12-18

## Context

Tailoring a structured resume with an LLM takes 8–25 seconds end-to-end (redaction, model inference, quote grounding, numeric verification, and structured assembly). A plain synchronous `POST` blocks the UI in an opaque spinner, risks reverse-proxy timeouts, and gives users no way to abort or inspect pipeline progress.

We considered three transport options:
1. **Long-polling / background job queue** (Celery/Redis + status polling)
2. **WebSockets** (bidirectional persistent socket)
3. **Server-Sent Events (`POST /api/generations/stream` via `fetch` + `ReadableStream`)**

## Decision

Adopt **typed Server-Sent Events (SSE)** over standard HTTP `POST`, consumed on the client via `fetch()` + `ReadableStream` + `AbortController`, while preserving the synchronous `POST /api/generations` endpoint for backwards compatibility.

### Why `POST` + `fetch()` instead of native `EventSource`?
- Native `EventSource` only supports `GET` requests without custom headers or large request bodies.
- Our API enforces CSRF defense via `X-Requested-With: JobResume` + HttpOnly cookies and sends up to 15 KB job descriptions in JSON payloads.
- `fetch` + `ReadableStream` supports `POST`, custom headers, cookies, and native `AbortController` cancellation.

### Why SSE over WebSockets?
- Resume generation progress is strictly **unidirectional** (server → client: `stage`, `delta`, `done`, `error`).
- SSE works seamlessly over standard HTTP/1.1 & HTTP/2 reverse proxies (`Cache-Control: no-cache`, `X-Accel-Buffering: no`) without stateful connection brokers or sticky-session complexity.
- Pre-stream validation (auth, confirmed resume check, atomic quota deduction) runs **before** returning `StreamingResponse`, so clients receive standard HTTP `401 / 409 / 429 / 503` errors cleanly.

## Consequences

- **Positive**: Zero extra infrastructure (no Redis/broker needed), real-time 5-stage progress UX, clean `GeneratorExit` handling on client abort (persists `status = "failed"` instead of leaving orphan `generating` rows).
- **Trade-off**: Each active stream holds one FastAPI worker thread during LLM I/O; suitable for single-node / small-team concurrency and cleanly replaceable with an async queue if traffic scales orders of magnitude.

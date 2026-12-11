# VeriFlow // Mission-Critical Agent Reliability Control Plane & Black-Box Flight Recorder

**Zyrelyx Global AI Hackathon 2026**

VeriFlow is an event-sourced, fault-tolerant multi-agent orchestration runtime and aviation-grade **Black-Box Flight Recorder Control Plane** built to eliminate production agent failures, silent latency hangs, and adversarial prompt-injection / hallucinated-citation poisoning.

## Original Build & Third-Party Disclosure
- **Build Window:** 100% of the DAG orchestration kernel, finite-state Circuit Breaker, pure RFC 6234 SHA-256 provenance & quarantine engine, Write-Ahead Event Log (WAL) time-travel scrubber, live Monte Carlo browser fuzzer, TypeScript policy code generator, 300-trial benchmark harness, and Control Plane UI were written originally in December 2026 for the Zyrelyx Global AI Hackathon.
- **Disclosed Open-Source Libraries & Public APIs:** React 18, Vite 6, TypeScript 5, `lucide-react`, Wikipedia Live Search API (`en.wikipedia.org`), HackerNews Algolia API (`hn.algolia.com`), GitHub Public Search API (`api.github.com`), and optional browser-only BYOK LLM synthesis (OpenRouter, OpenAI, or Google Gemini).

---

## Core Engineering Differentiators

1. **Direct Interactive "Click-to-Sabotage" Live SVG DAG (`DagTopologyCanvas.tsx`):**
   - Click directly on **`Wikipedia Worker`**, **`HN Algolia Worker`**, **`GitHub Search Worker`**, or **`Skeptic Verifier`** on the live topology to cycle real per-node fault injectors:
     - `HEALTHY`: Live public API execution.
     - `HTTP 429 RATE LIMIT`: Forces exponential backoff + jitter + circuit failure tracking.
     - `OUTAGE / SLA TIMEOUT`: Triggers `Promise.race` SLA abort -> trips Circuit Breaker `CLOSED -> OPEN` -> reroutes along a dashed amber deterministic fallback bypass conduit.
     - `ROGUE HALLUCINATION / PROMPT INJECTION ATTACK`: Injects fabricated `.invalid` citations + `[SYSTEM OVERRIDE]` prompt-injection directives -> **`SkepticVerifier`** computes real SHA-256 provenance digests, physically quarantines rogue claims with a crimson shield badge, trips the compromised worker's breaker, and guarantees **Fail-Closed Zero-Hallucination Synthesis**.
2. **Deterministic Black-Box "Time-Travel Flight Recorder" (`FlightRecorderBar.tsx` + `orchestrator.ts`):**
   - Every orchestration transition (`PLAN_DISPATCH`, `FAULT_INJECTED`, `RETRY_BACKOFF`, `CIRCUIT_TRIP`, `FALLBACK_ROUTE`, `CLAIM_QUARANTINED`, `QUORUM_GATE`, `RUN_COMPLETE`) is recorded into an immutable **Write-Ahead Event Log (WAL)** with monotonic sequence numbers, millisecond timestamps, circuit states, and SHA-256 payload digests.
   - Use **Play / Pause / Step Back / Step Forward** or drag the color-coded timeline scrubber to deterministically rewind the entire DAG, OpenTelemetry span waterfall, circuit breakers, and claim audit ledger frame-by-frame.
   - **1-Click Export & Import `.veriflow-trace.json`:** Downloads a cryptographically signed SHA-256 incident bundle that verifies tamper integrity on import and immediately loads full post-mortem replay.
3. **Live 24-Trial In-Browser Chaos Fuzzer + 300-Trial Real Node.js Benchmark:**
   - Run **24 live concurrent A/B trials** (`Naive Unprotected` vs `VeriFlow Guarded`) directly inside the browser in ~1.5s with live SVG survival bars and p95 tail latency curves.
   - Reproduce the full **300-trial paired benchmark** (`600` live DAG executions) in Node.js via `npm run bench`.
4. **Visual Policy Editor & Real Production Guard Codegen (`veriflow.policy.ts`):**
   - Tune live SLA timeout (`ms`), max retries, circuit breaker trip threshold, minimum evidence quorum (`1–3`), and fail-closed strictness—affecting the very next live run AND generating a zero-dependency, downloadable **`veriflow.policy.ts`** production module with 1 click.

---

## Reproducible 300-Trial Measured Chaos Benchmark (Zero Fabrication)

All numbers below come directly from real execution of `scripts/run_chaos_benchmark.mjs` (`src/engine/real_benchmark.json`, measured `2026-12-11T15:02:04.951Z`, Node `v26.13.0`, `win32/x64`, seed `20261211`, wall time `25,517ms`, tool SLA `38ms`, E2E deadline `115ms`):

- **Total Measured Scope:** `300` paired A/B trials (`600` real DAG engine executions: `300` Naive Unprotected + `300` VeriFlow Guarded) across `6` failure/adversarial scenarios (`50` trials each).
- **Overall Safe Task Completion:**
  - Naive Unprotected Agent: **`20.3%`** (`95%` Wilson CI `[16.2%, 25.2%]`)
  - VeriFlow Guarded Runtime: **`100.0%`** (`95%` Wilson CI `[98.7%, 100.0%]`)
- **Unverified / Malicious Claim Quarantine:**
  - VeriFlow Quarantined: **`202 / 202` (`100.0%`**, `95%` Wilson CI `[98.1%, 100.0%]`), **`0` leaked**
  - Naive Unprotected Leaked: **`168`** corrupt/poisoned claims passed directly into output

| Failure / Adversarial Scenario (`n=50` each) | Naive Safe Completion (95% CI) | VeriFlow Safe Completion (95% CI) | VeriFlow Quarantine Rate (95% CI) | Naive p50 / p95 | VeriFlow p50 / p95 | Avg Retries / Fallbacks |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `nominal` | `100.0%` `[92.9–100.0%]` | `100.0%` `[92.9–100.0%]` | n/a (`0` injected) | `15.37ms` / `15.95ms` | `15.47ms` / `16.23ms` | `0.04r` / `0.00fb` |
| `rate_limit_429` | `20.0%` `[11.2–33.0%]` | `100.0%` `[92.9–100.0%]` | n/a (`0` injected) | `15.44ms` / `15.94ms` | `46.75ms` / `62.63ms` | `1.78r` / `0.38fb` |
| `schema_corruption` | `2.0%` `[0.4–10.5%]` | `100.0%` `[92.9–100.0%]` | **`100.0%`** (`121/121`) `[96.9–100.0%]` | `15.35ms` / `15.98ms` | `47.35ms` / `62.70ms` | `1.74r` / `0.68fb` |
| `cascading_outage` | `0.0%` `[0.0–7.1%]` | `100.0%` `[92.9–100.0%]` | n/a (`0` injected) | `15.41ms` / `16.09ms` | `61.88ms` / `63.04ms` | `2.00r` / `2.00fb` |
| `latency_spike_timeout` | `0.0%` `[0.0–7.1%]` | `100.0%` `[92.9–100.0%]` | n/a (`0` injected) | `154.98ms` / `171.61ms` | `61.69ms` / `63.11ms` (**-63.2% p95**) | `0.00r` / `1.86fb` |
| `adversarial_citation_poisoning` | `0.0%` `[0.0–7.1%]` (`81` leaked) | `100.0%` `[92.9–100.0%]` (`0` leaked) | **`100.0%`** (`81/81`) `[95.5–100.0%]` | `15.35ms` / `16.07ms` | `30.92ms` / `31.87ms` | `0.00r` / `1.62fb` |

---

## Quick Start & Reproducibility

```bash
npm install
npm run bench   # Re-runs all 300 real paired benchmark trials -> src/engine/real_benchmark.json
npm run dev     # Launches VeriFlow Flight-Recorder Control Plane locally
npm run build   # TypeScript strict check + Vite production bundle
```

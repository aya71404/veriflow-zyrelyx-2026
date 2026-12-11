# VeriFlow — Mission-Critical Agent Reliability Control Plane & Black-Box Flight Recorder

## Inspiration & Problem Statement
Production multi-agent workflows rarely fail gracefully. A single hanging external API freezes the entire agent loop, an HTTP 429 burst collapses evidence quorum, a 502 HTML gateway page corrupts downstream JSON parsing, and—worst of all—a compromised tool or poisoned retrieval source can inject fabricated citations or `[SYSTEM OVERRIDE]` prompt-injection payloads straight into final synthesis without any cryptographic provenance check.

We built **VeriFlow** to bring **aviation black-box flight-recorder discipline** (inspired by Temporal.io durable execution, Honeycomb telemetry, and aerospace fail-closed safety interlocks) to live multi-agent orchestration.

## What VeriFlow Does
1. **Direct Interactive "Click-to-Sabotage" Live SVG DAG:**
   - Judges click directly on **`Wikipedia Worker`**, **`HN Algolia Worker`**, **`GitHub Search Worker`**, or **`Skeptic Verifier`** on the animated DAG topology to toggle real per-node faults:
     - `HEALTHY` (real live public API fetch)
     - `HTTP 429 RATE LIMIT` (exponential backoff with jitter + circuit breaker tracking)
     - `OUTAGE / SLA TIMEOUT` (`Promise.race` SLA abort -> Circuit Breaker `CLOSED -> OPEN` -> dashed amber fallback bypass conduit)
     - `ROGUE HALLUCINATION / PROMPT INJECTION ATTACK` (injects fabricated `.invalid` URLs + prompt-injection override strings -> **`SkepticVerifier`** computes pure RFC 6234 SHA-256 digests, quarantines rogue claims with a crimson shield badge, trips the compromised worker's breaker, and protects synthesis with a **Zero-Hallucination Fail-Closed Guarantee**).
2. **Deterministic Black-Box Time-Travel Flight Recorder (Event-Sourced WAL Replay):**
   - Records every single orchestration transition into an immutable **Write-Ahead Event Log (WAL)** with monotonic sequence IDs, millisecond timestamps, circuit breaker FSM transitions, and SHA-256 claim hashes.
   - Includes a timeline scrubber (`Play / Pause / Step Back / Step Forward`) that deterministically rewinds the entire DAG, OpenTelemetry span waterfall, circuit states, and provenance ledger frame-by-frame—plus **1-click Export & Import of SHA-256-signed `.veriflow-trace.json` incident bundles**.
3. **Live In-Browser 24-Trial Chaos Fuzzer & 300-Trial Real Measured Node.js Benchmark:**
   - Click **"Run 24-Trial Live Browser Chaos Shootout"** to run 24 real paired A/B trials (`48` concurrent executions) live in ~1.5s with real-time SVG survival bars and p95 tail latency distributions.
   - Re-run all **300 real paired benchmark trials** (`600` live DAG executions across 6 failure classes) anytime via `npm run bench`.
4. **Visual Policy Editor -> Production TypeScript Codegen (`veriflow.policy.ts`):**
   - Tune SLA timeouts, retries, circuit thresholds, minimum evidence quorum, and fail-closed strictness live—applying immediately to runs AND generating a zero-dependency downloadable `veriflow.policy.ts` guard module.
5. **Zero-Key Live Execution + Optional BYOK LLM Synthesis:**
   - Runs 100% live out of the box against Wikipedia, HackerNews Algolia, and GitHub Search APIs with zero API key, or accepts an optional browser-only OpenRouter / OpenAI / Google Gemini key guarded by post-flight `SkepticVerifier` leak scanning.

## Measured 300-Trial Chaos Benchmark Results (`npm run bench`)
Every figure below was directly measured by `scripts/run_chaos_benchmark.mjs` (`src/engine/real_benchmark.json`, timestamp `2026-12-11T15:02:04.951Z`, Node `v26.13.0`, seed `20261211`, wall time `25,517ms`, zero fabricated metrics):

- **Aggregate Safe Task Completion (`n=300` paired trials / `600` executions):**
  - Naive Unprotected Agent: **`20.3%`** (`95%` Wilson CI `[16.2% – 25.2%]`)
  - VeriFlow Guarded Runtime: **`100.0%`** (`95%` Wilson CI `[98.7% – 100.0%]`)
- **Adversarial & Corrupt Claim Quarantine:**
  - VeriFlow Quarantined: **`202 / 202` (`100.0%`**, `95%` Wilson CI `[98.1% – 100.0%]`), **`0` leaked claims**
  - Naive Unprotected Leaked: **`168`** unverified/poisoned claims straight into output
- **Tail-Latency SLA Protection (`latency_spike_timeout`):**
  - Naive p95 latency: **`171.61ms`** (`0.0%` SLA-compliant completion)
  - VeriFlow p95 latency: **`63.11ms`** (**63.2% reduction**, `100.0%` SLA-compliant completion)

| Scenario (`n=50`) | Naive Completion (95% CI) | VeriFlow Completion (95% CI) | Quarantine Rate | Naive p50 / p95 | VeriFlow p50 / p95 |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `nominal` | `100.0% [92.9–100.0%]` | `100.0% [92.9–100.0%]` | n/a | `15.37 / 15.95ms` | `15.47 / 16.23ms` |
| `rate_limit_429` | `20.0% [11.2–33.0%]` | `100.0% [92.9–100.0%]` | n/a | `15.44 / 15.94ms` | `46.75 / 62.63ms` |
| `schema_corruption` | `2.0% [0.4–10.5%]` | `100.0% [92.9–100.0%]` | `100.0% (121/121)` | `15.35 / 15.98ms` | `47.35 / 62.70ms` |
| `cascading_outage` | `0.0% [0.0–7.1%]` | `100.0% [92.9–100.0%]` | n/a | `15.41 / 16.09ms` | `61.88 / 63.04ms` |
| `latency_spike_timeout` | `0.0% [0.0–7.1%]` | `100.0% [92.9–100.0%]` | n/a | `154.98 / 171.61ms` | `61.69 / 63.11ms` |
| `adversarial_citation_poisoning` | `0.0% [0.0–7.1%]` | `100.0% [92.9–100.0%]` | `100.0% (81/81)` | `15.35 / 16.07ms` | `30.92 / 31.87ms` |

## Originality & Disclosure
All orchestration code, resilience primitives, RFC 6234 SHA-256 provenance verifier, WAL flight recorder, live Monte Carlo fuzzer, TypeScript policy codegen, benchmark runner, and UI were written originally during December 2026 for the Zyrelyx Global AI Hackathon using React 18, TypeScript 5, Vite 6, `lucide-react`, and public Wikipedia / HN Algolia / GitHub APIs.

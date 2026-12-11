# VeriFlow — Mission-Critical Agent Reliability Control Plane & Black-Box Flight Recorder

## Inspiration & Problem Statement
Production multi-agent workflows rarely fail gracefully. A single hanging external API freezes the entire agent loop, an HTTP 429 burst collapses evidence quorum, a 502 HTML gateway page corrupts downstream JSON parsing, and—worst of all—a compromised tool or poisoned retrieval source can inject fabricated citations or `[SYSTEM OVERRIDE]` prompt-injection payloads straight into final synthesis without any cryptographic provenance check.

We built **VeriFlow** to bring **aviation black-box flight-recorder discipline** (inspired by Temporal.io durable execution, Honeycomb telemetry, and aerospace fail-closed safety interlocks) to live multi-agent orchestration.

## What VeriFlow Does
1. **Direct Interactive "Click-to-Sabotage" Live SVG DAG with Telemetry Light Packets:**
   - Judges click directly on **`Wikipedia Worker`**, **`HN Algolia Worker`**, **`GitHub Search Worker`**, or **`Skeptic Verifier`** on the animated DAG topology to toggle real per-node faults:
     - `HEALTHY` (real live public API fetch with smooth directional SVG `<animateMotion>` telemetry light packets)
     - `HTTP 429 RATE LIMIT` (AWS Full-Jitter exponential backoff + circuit breaker tracking)
     - `OUTAGE / SLA TIMEOUT` (`Promise.race` SLA abort -> Circuit Breaker `CLOSED -> OPEN` with glowing amber reroute pulse -> animated amber fallback bypass conduit)
     - `ROGUE HALLUCINATION / PROMPT INJECTION ATTACK` (injects fabricated `.invalid` URLs + prompt-injection override strings -> **`SkepticVerifier`** computes pure RFC 6234 SHA-256 digests, intercepts rogue packets with a pulsing crimson **Quarantine Shield**, trips the compromised worker's breaker, and protects synthesis with a **Zero-Hallucination Fail-Closed Guarantee**).
2. **Cryptographically Hash-Chained Black-Box Flight Recorder & True A/B Dual Timeline Flip:**
   - Every orchestration transition is appended to a **hash-chained Write-Ahead Event Log (WAL)** where each frame cryptographically links `prevFrameSha256 -> frameSha256` from `GENESIS` up to a verifiable **`walChainRoot`** using pure RFC 6234 SHA-256.
   - Importing a `.veriflow-trace.json` bundle walks and verifies **every historical frame's hash link**—rejecting even a **1-byte tamper** in any frame and pinpointing the exact corrupted frame index.
   - **True A/B Flight Recorder Flip Toggle:** After `⚡ A/B Shootout`, toggle seamlessly between **`Run B (VeriFlow)`** and **`Run A (Naive)`** directly on the A/B verdict banner to scrub BOTH the crashing/leaking Naive timeline and the self-healing VeriFlow timeline frame-by-frame across the DAG, Span Waterfall, and Proof panel.
   - **1-Click Export SRE Post-Mortem (`.md`):** Compiles an instant Markdown incident post-mortem directly from the active run with root cause, circuit breaker trips, fallback & Full-Jitter latencies, quarantined payload SHA-256 digests, and the WAL chain root.
3. **Multi-Segment OpenTelemetry Span Waterfall & SLA Budget Bar:**
   - Records real per-attempt timing segments (`primary`, AWS `Full-Jitter backoff`, `fallback`) on every node and renders color-coded sub-bars (`[429 Fail] → [Full-Jitter Backoff] → [Retry/Fallback]`) alongside an inline **SLA Budget Utilization Bar**.
   - Clicking any row in the Waterfall jumps the WAL Flight Recorder directly to that node's key incident frame.
4. **Live In-Browser 24-Trial Chaos Fuzzer & 300-Trial Real Measured Node.js Benchmark:**
   - Click **"Run 24-Trial Live Chaos Shootout"** to run 24 real paired A/B trials (`48` concurrent executions) live in ~1.5s with real-time SVG survival bars and p95 tail latency distributions.
   - Re-run all **300 real paired benchmark trials** (`600` live DAG executions across 6 failure classes) anytime via `npm run bench`.
5. **Production Codegen (`veriflow.policy.ts` + `veriflow-chaos-gate.yml`) & Inline Untrusted Payload Auditor:**
   - Tune SLA timeouts, retries, circuit thresholds, minimum evidence quorum, and fail-closed strictness live—compiling BOTH a zero-dependency **`veriflow.policy.ts`** TypeScript guard module AND a drop-in GitHub Actions **`veriflow-chaos-gate.yml`** CI workflow that fails builds if chaos guardrails regress.
   - Paste any custom JSON claim, prompt-injection payload, or URL into the inline **"Audit Your Own Untrusted Payload" SkepticVerifier Sandbox** to run live `auditWorkerItems()` with real RFC 6234 SHA-256 digests.
6. **Zero-Key Live Execution Out of the Box:**
   - Runs 100% live out of the box against public Wikipedia, HackerNews Algolia, and GitHub Search CORS APIs with zero API keys required and deterministic SHA-256 citation-grounded synthesis.

## Measured 300-Trial Chaos Benchmark Results (`npm run bench`)
Every figure below was directly measured by `scripts/run_chaos_benchmark.mjs` (`src/engine/real_benchmark.json`, timestamp `2026-12-11T16:35:49.532Z`, Node `v26.13.0`, seed `20261211`, wall time `25,620ms`, zero fabricated metrics):

- **Aggregate Safe Task Completion (`n=300` paired trials / `600` executions):**
  - Naive Unprotected Agent: **`20.3%`** (`95%` Wilson CI `[16.2% – 25.2%]`)
  - VeriFlow Guarded Runtime: **`100.0%`** (`95%` Wilson CI `[98.7% – 100.0%]`)
- **Adversarial & Corrupt Claim Quarantine:**
  - VeriFlow Quarantined: **`202 / 202` (`100.0%`**, `95%` Wilson CI `[98.1% – 100.0%]`), **`0` leaked claims**
  - Naive Unprotected Leaked: **`168`** unverified/poisoned claims straight into output
- **Tail-Latency SLA Protection (`latency_spike_timeout`):**
  - Naive p95 latency: **`170.94ms`** (`0.0%` SLA-compliant completion)
  - VeriFlow p95 latency: **`63.00ms`** (**63.1% reduction**, `100.0%` SLA-compliant completion)

| Scenario (`n=50`) | Naive Completion (95% CI) | VeriFlow Completion (95% CI) | Quarantine Rate | Naive p50 / p95 | VeriFlow p50 / p95 |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `nominal` | `100.0% [92.9–100.0%]` | `100.0% [92.9–100.0%]` | n/a | `15.50 / 16.33ms` | `15.63 / 16.71ms` |
| `rate_limit_429` | `20.0% [11.2–33.0%]` | `100.0% [92.9–100.0%]` | n/a | `15.31 / 16.10ms` | `46.92 / 62.48ms` |
| `schema_corruption` | `2.0% [0.4–10.5%]` | `100.0% [92.9–100.0%]` | `100.0% (121/121)` | `15.32 / 15.84ms` | `48.05 / 63.25ms` |
| `cascading_outage` | `0.0% [0.0–7.1%]` | `100.0% [92.9–100.0%]` | n/a | `15.40 / 16.03ms` | `62.02 / 63.29ms` |
| `latency_spike_timeout` | `0.0% [0.0–7.1%]` | `100.0% [92.9–100.0%]` | n/a | `154.96 / 170.94ms` | `62.03 / 63.00ms` |
| `adversarial_citation_poisoning` | `0.0% [0.0–7.1%]` | `100.0% [92.9–100.0%]` | `100.0% (81/81)` | `15.59 / 16.04ms` | `31.16 / 31.89ms` |

## Originality & Disclosure
All orchestration code, resilience primitives, AWS Full-Jitter backoff, RFC 6234 SHA-256 provenance verifier, hash-chained WAL flight recorder, SRE post-mortem generator, live Monte Carlo fuzzer, TypeScript & GitHub Actions CI codegen, benchmark runner, and UI were written originally during December 2026 for the Zyrelyx Global AI Hackathon using React 18, TypeScript 5, Vite 6, `lucide-react`, and public Wikipedia / HN Algolia / GitHub APIs.

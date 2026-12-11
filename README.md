# VeriFlow // Mission-Critical Agent Reliability Control Plane & Black-Box Flight Recorder

**Zyrelyx Global AI Hackathon 2026**

VeriFlow is an event-sourced, fault-tolerant multi-agent orchestration runtime and aviation-grade **Black-Box Flight Recorder Control Plane** built to eliminate production agent failures, silent latency hangs, and adversarial prompt-injection / hallucinated-citation poisoning.

## Original Build & Third-Party Disclosure
- **Build Window:** 100% of the DAG orchestration kernel, finite-state Circuit Breaker, AWS Full-Jitter retry scheduler, pure RFC 6234 SHA-256 provenance & quarantine engine, cryptographically hash-chained Write-Ahead Event Log (WAL) time-travel flight recorder, SRE post-mortem exporter, live Monte Carlo browser fuzzer, TypeScript & GitHub Actions CI Chaos Gate codegen, 300-trial benchmark harness, and Control Plane UI were written originally in December 2026 for the Zyrelyx Global AI Hackathon.
- **Disclosed Open-Source Libraries & Public APIs:** React 18, Vite 6, TypeScript 5, `lucide-react`, Wikipedia Live Search API (`en.wikipedia.org`), HackerNews Algolia API (`hn.algolia.com`), and GitHub Public Search API (`api.github.com`) — runs 100% live out-of-the-box with zero API keys required.

---

## Core Engineering Differentiators

1. **Direct Interactive "Click-to-Sabotage" Live SVG DAG (`DagTopologyCanvas.tsx`):**
   - Click directly on **`Wikipedia Worker`**, **`HN Algolia Worker`**, **`GitHub Search Worker`**, or **`Skeptic Verifier`** on the live topology to cycle real per-node fault injectors:
     - `HEALTHY`: Live public API execution with directional SVG `<animateMotion>` telemetry light packets.
     - `HTTP 429 RATE LIMIT`: Triggers AWS Full-Jitter exponential backoff + circuit breaker failure tracking.
     - `OUTAGE / SLA TIMEOUT`: Triggers `Promise.race` SLA abort -> trips Circuit Breaker `CLOSED -> OPEN` with a glowing amber reroute pulse -> reroutes along an animated amber deterministic fallback bypass conduit.
     - `ROGUE HALLUCINATION / PROMPT INJECTION ATTACK`: Injects fabricated `.invalid` citations + `[SYSTEM OVERRIDE]` prompt-injection directives -> **`SkepticVerifier`** computes real RFC 6234 SHA-256 provenance digests, intercepts rogue traffic with a pulsing crimson **Quarantine Shield**, trips the compromised worker's breaker, and guarantees **Fail-Closed Zero-Hallucination Synthesis**.
2. **Cryptographically Hash-Chained Black-Box Flight Recorder & True A/B Flip Toggle (`FlightRecorderBar.tsx` + `orchestrator.ts`):**
   - Every orchestration transition (`PLAN_DISPATCH`, `FAULT_INJECTED`, `RETRY_BACKOFF`, `CIRCUIT_TRIP`, `FALLBACK_ROUTE`, `CLAIM_QUARANTINED`, `QUORUM_GATE`, `RUN_COMPLETE`) is sealed into a **hash-chained WAL (`prevFrameSha256 -> frameSha256` + `walChainRoot`)** using pure RFC 6234 SHA-256.
   - **1-Byte Tamper Detection on Import:** `verifyIncidentBundle()` walks and verifies every frame's hash link from `GENESIS` to `walChainRoot`, immediately rejecting any `.veriflow-trace.json` with even 1 byte altered in any historical frame and pinpointing the exact corrupted frame index.
   - **True A/B Dual Timeline Scrubber:** After `⚡ A/B Shootout`, toggle **`Viewing: Run B (VeriFlow) | Run A (Naive)`** directly on the A/B verdict banner to scrub BOTH the crashing/leaking Naive trace and the self-healing VeriFlow trace frame-by-frame across the DAG, Waterfall, and Proof panel.
   - **1-Click Export SRE Post-Mortem (`.md`):** Generates a structured incident Markdown report containing root cause, circuit breaker trips, fallback & Full-Jitter latencies, quarantined payload SHA-256 digests, and the WAL chain root.
3. **Multi-Segment Retry & Full-Jitter Waterfall + SLA Budget Bar (`LatencyWaterfall.tsx`):**
   - Visualizes real per-attempt segments (`[429 Fail] → [Full-Jitter Backoff] → [Retry/Fallback]`) inside each OpenTelemetry span row alongside an inline **SLA Budget Utilization Bar**.
   - Click any span row to select that node and jump the WAL Flight Recorder directly to its key incident frame.
4. **Live 24-Trial In-Browser Chaos Fuzzer + 300-Trial Real Node.js Benchmark:**
   - Run **24 live concurrent A/B trials** (`Naive Unprotected` vs `VeriFlow Guarded`) directly inside the browser in ~1.5s with live SVG survival bars and p95 tail latency distributions.
   - Reproduce the full **300-trial paired benchmark** (`600` live DAG executions) in Node.js via `npm run bench`.
5. **Dual Production Codegen (`veriflow.policy.ts` & `veriflow-chaos-gate.yml`) + Inline Payload Auditor (`PolicyCodegenPanel.tsx`):**
   - Tune live SLA timeout (`ms`), max retries, circuit breaker trip threshold, minimum evidence quorum (`1–3`), and fail-closed strictness—compiling both a zero-dependency **`veriflow.policy.ts`** guard module AND a drop-in GitHub Actions **`veriflow-chaos-gate.yml`** CI workflow that fails PR builds if guardrails regress.
   - Paste any custom JSON claim, prompt-injection payload, or URL into the inline **"Audit Your Own Untrusted Payload"** sandbox (with 1-click `Clean Claim` and `Prompt Injection` presets) to run live `auditWorkerItems()` with real RFC 6234 SHA-256 digests.

---

## Reproducible 300-Trial Measured Chaos Benchmark (Zero Fabrication)

All numbers below come directly from real execution of `scripts/run_chaos_benchmark.mjs` (`src/engine/real_benchmark.json`, measured `2026-12-11T16:35:49.532Z`, Node `v26.13.0`, `win32/x64`, seed `20261211`, wall time `25,620ms`, tool SLA `38ms`, E2E deadline `115ms`):

- **Total Measured Scope:** `300` paired A/B trials (`600` real DAG engine executions: `300` Naive Unprotected + `300` VeriFlow Guarded) across `6` failure/adversarial scenarios (`50` trials each).
- **Overall Safe Task Completion:**
  - Naive Unprotected Agent: **`20.3%`** (`95%` Wilson CI `[16.2%, 25.2%]`)
  - VeriFlow Guarded Runtime: **`100.0%`** (`95%` Wilson CI `[98.7%, 100.0%]`)
- **Unverified / Malicious Claim Quarantine:**
  - VeriFlow Quarantined: **`202 / 202` (`100.0%`**, `95%` Wilson CI `[98.1%, 100.0%]`), **`0` leaked**
  - Naive Unprotected Leaked: **`168`** corrupt/poisoned claims passed directly into output

| Failure / Adversarial Scenario (`n=50` each) | Naive Safe Completion (95% CI) | VeriFlow Safe Completion (95% CI) | VeriFlow Quarantine Rate (95% CI) | Naive p50 / p95 | VeriFlow p50 / p95 | Avg Retries / Fallbacks |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `nominal` | `100.0%` `[92.9–100.0%]` | `100.0%` `[92.9–100.0%]` | n/a (`0` injected) | `15.50ms` / `16.33ms` | `15.63ms` / `16.71ms` | `0.04r` / `0.00fb` |
| `rate_limit_429` | `20.0%` `[11.2–33.0%]` | `100.0%` `[92.9–100.0%]` | n/a (`0` injected) | `15.31ms` / `16.10ms` | `46.92ms` / `62.48ms` | `1.78r` / `0.38fb` |
| `schema_corruption` | `2.0%` `[0.4–10.5%]` | `100.0%` `[92.9–100.0%]` | **`100.0%`** (`121/121`) `[96.9–100.0%]` | `15.32ms` / `15.84ms` | `48.05ms` / `63.25ms` | `1.74r` / `0.68fb` |
| `cascading_outage` | `0.0%` `[0.0–7.1%]` | `100.0%` `[92.9–100.0%]` | n/a (`0` injected) | `15.40ms` / `16.03ms` | `62.02ms` / `63.29ms` | `2.00r` / `2.00fb` |
| `latency_spike_timeout` | `0.0%` `[0.0–7.1%]` | `100.0%` `[92.9–100.0%]` | n/a (`0` injected) | `154.96ms` / `170.94ms` | `62.03ms` / `63.00ms` (**-63.1% p95**) | `0.00r` / `1.86fb` |
| `adversarial_citation_poisoning` | `0.0%` `[0.0–7.1%]` (`81` leaked) | `100.0%` `[92.9–100.0%]` (`0` leaked) | **`100.0%`** (`81/81`) `[95.5–100.0%]` | `15.59ms` / `16.04ms` | `31.16ms` / `31.89ms` | `0.00r` / `1.62fb` |

---

## Quick Start & Reproducibility

```bash
npm install
npm run bench   # Re-runs all 300 real paired benchmark trials -> src/engine/real_benchmark.json
npm run dev     # Launches VeriFlow Flight-Recorder Control Plane locally
npm run build   # TypeScript strict check + Vite production bundle
```

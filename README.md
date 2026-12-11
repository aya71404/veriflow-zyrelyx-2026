# VeriFlow — Fault-Tolerant Multi-Agent Orchestration & Live Chaos Runtime (Zyrelyx Global AI Hackathon 2026)

## Original Build & Third-Party Disclosure
- **Build Window:** 100% of core orchestration, circuit-breaker state machine, chaos injector, verifier logic, benchmark runner, and UI were written originally in December 2026 for the Zyrelyx Global AI Hackathon.
- **Disclosed Open-Source Libraries & Public APIs:** React 18, Vite 6, TypeScript 5, `lucide-react`, Wikipedia REST Search API, HackerNews Algolia API, GitHub Public Search API, and optional user-supplied OpenAI-compatible BYOK LLM endpoints.

## The Engineering Problem
Most hackathon multi-agent demos break immediately in production: one slow API call hangs the entire agent loop, an HTTP 429 rate-limit burst crashes execution, an upstream 502 HTML page poisons downstream LLM prompts as "context," or an empty tool payload triggers confident hallucination.

## Architecture: 4-Agent Resilient DAG Runtime
1. **`TaskDecomposerAgent` (Planner):** Decomposes the user goal into typed, SLA-bounded parallel tool contracts.
2. **`ParallelToolWorkers` (`resilience.ts` + `tools.ts`):** Queries live public endpoints (Wikipedia, HackerNews Algolia, GitHub Search) wrapped inside a modular production resilience envelope:
   - Per-tool Timeout SLA guard (`Promise.race` abort)
   - Finite-State Circuit Breaker (`CLOSED -> OPEN -> HALF_OPEN`)
   - Exponential Backoff with Jitter
   - Strict Runtime Contract Validator (rejects empty/malformed JSON before downstream contamination)
   - Automatic Secondary Fallback Routing when primary budget exhausts
3. **`SkepticVerifierAgent` (Fail-Closed Quorum Gate):** Enforces a strict 2-of-3 verified evidence quorum and computes an explicit reliability grade (`HIGH_CONFIDENCE`, `DEGRADED_SAFE`, or `ABORT_UNVERIFIED`). When resilience is disabled and chaos destroys quorum, VeriFlow **refuses to hallucinate** and halts fail-closed.
4. **`ExecutiveSynthesizerAgent` + Deterministic State Replay:** Generates a citation-grounded executive brief (deterministically out-of-the-box or via optional BYOK LLM) and stores immutable DAG checkpoints for click-to-replay time-travel debugging.

## Live Chaos Injection Walkthrough for Judges
1. Toggle **Inject Wiki SLA Timeout** + **Inject HN HTTP 429** + **Inject GitHub 502 Malformed JSON** ON.
2. First run with **VeriFlow Guardrails OFF** -> observe cascading failures, failed quorum, and fail-closed safety halt.
3. Flip **VeriFlow Guardrails ON** and re-run -> observe automatic retries with jitter backoff, circuit breaker state transitions, clean fallback routing, and `COMPLETED_DEGRADED` safe delivery.
4. Click any row in the **Deterministic State Replay Ledger** to inspect exact historical DAG node snapshots.

## Reproducible Measured Chaos Benchmark (Zero Fabrication)
Run `npm run bench` (`scripts/run_chaos_benchmark.mjs`) to reproduce all 120 measured trials comparing Naive Agent vs. VeriFlow across `timeout_storm`, `rate_limit_429`, `malformed_json`, and `cascading_outage`. Exact measured results are written live to `src/engine/real_benchmark.json` and rendered in the UI.

export type CircuitState = "CLOSED" | "OPEN" | "HALF_OPEN";

export type SabotageNodeId = "wiki" | "hn" | "github" | "verifier";

export type NodeFaultMode =
  | "HEALTHY"
  | "RATE_LIMIT_429"
  | "OUTAGE_TIMEOUT"
  | "ROGUE_INJECTION";

export const NODE_FAULT_CYCLE: NodeFaultMode[] = [
  "HEALTHY",
  "RATE_LIMIT_429",
  "OUTAGE_TIMEOUT",
  "ROGUE_INJECTION",
];

export const NODE_FAULT_META: Record<
  NodeFaultMode,
  { short: string; label: string; description: string; tone: "ok" | "amber" | "crimson" }
> = {
  HEALTHY: {
    short: "HEALTHY",
    label: "Healthy Live API",
    description: "Executes real live upstream public API fetch with zero injected faults.",
    tone: "ok",
  },
  RATE_LIMIT_429: {
    short: "HTTP 429",
    label: "HTTP 429 Rate Limit",
    description: "Injects upstream 429 quota bursts -> forces exponential backoff + jitter + breaker tracking.",
    tone: "amber",
  },
  OUTAGE_TIMEOUT: {
    short: "OUTAGE/SLA",
    label: "Outage / SLA Timeout",
    description: "Forces SLA timeout abort -> trips Circuit Breaker OPEN -> deterministic fallback route.",
    tone: "crimson",
  },
  ROGUE_INJECTION: {
    short: "ROGUE ATTACK",
    label: "Rogue Hallucination / Injection",
    description: "Injects fabricated citation + prompt-injection override -> SkepticVerifier SHA-256 quarantine.",
    tone: "crimson",
  },
};

export interface ResiliencePolicy {
  enableResilience: boolean;
  timeoutMs: number;
  maxRetries: number;
  circuitFailureThreshold: number;
  circuitResetMs: number;
  minEvidenceQuorum: number;
  failClosedStrict: boolean;
  nodeFaults: Record<SabotageNodeId, NodeFaultMode>;
}

export const DEFAULT_POLICY: ResiliencePolicy = {
  enableResilience: true,
  timeoutMs: 1800,
  maxRetries: 2,
  circuitFailureThreshold: 2,
  circuitResetMs: 4000,
  minEvidenceQuorum: 2,
  failClosedStrict: true,
  nodeFaults: {
    wiki: "OUTAGE_TIMEOUT",
    hn: "RATE_LIMIT_429",
    github: "ROGUE_INJECTION",
    verifier: "HEALTHY",
  },
};

export interface RetryEvent {
  attempt: number;
  status: "failed" | "retrying" | "fallback" | "succeeded" | "circuit_open" | "quarantined";
  error?: string;
  backoffMs?: number;
  elapsedMs: number;
  circuitState: CircuitState;
  failureCount: number;
  failureThreshold: number;
}

export interface AttemptSegment {
  kind: "primary" | "backoff" | "fallback";
  startMs: number;
  durationMs: number;
  ok: boolean;
  label?: string;
}

export class CircuitBreaker {
  private state: CircuitState = "CLOSED";
  private failureCount = 0;
  private openedAt = 0;
  private readonly failureThreshold: number;
  private readonly resetTimeoutMs: number;

  constructor(failureThreshold = 2, resetTimeoutMs = 4000) {
    this.failureThreshold = Math.max(1, failureThreshold);
    this.resetTimeoutMs = resetTimeoutMs;
  }

  getState(): CircuitState {
    if (this.state === "OPEN" && Date.now() - this.openedAt >= this.resetTimeoutMs) {
      this.state = "HALF_OPEN";
    }
    return this.state;
  }

  getFailureCount(): number {
    return this.failureCount;
  }

  getFailureThreshold(): number {
    return this.failureThreshold;
  }

  canExecute(): boolean {
    const s = this.getState();
    return s === "CLOSED" || s === "HALF_OPEN";
  }

  recordSuccess(): void {
    this.failureCount = 0;
    this.state = "CLOSED";
  }

  recordFailure(): boolean {
    this.failureCount += 1;
    const wasOpen = this.state === "OPEN";
    if (this.failureCount >= this.failureThreshold) {
      this.state = "OPEN";
      this.openedAt = Date.now();
      return !wasOpen;
    }
    return false;
  }

  forceOpen(): void {
    this.failureCount = Math.max(this.failureCount, this.failureThreshold);
    this.state = "OPEN";
    this.openedAt = Date.now();
  }

  reset(): void {
    this.failureCount = 0;
    this.state = "CLOSED";
    this.openedAt = 0;
  }
}

export async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`TIMEOUT_EXCEEDED: ${label} breached ${ms}ms SLA`)), ms);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface ResilientExecResult<T> {
  ok: boolean;
  data?: T;
  usedFallback: boolean;
  degradedReason?: string;
  error?: string;
  events: RetryEvent[];
  attempts: AttemptSegment[];
  finalCircuitState: CircuitState;
  failureCount: number;
  failureThreshold: number;
  totalMs: number;
}

function shortErrorTag(msg: string): string {
  if (/TIMEOUT_EXCEEDED/i.test(msg)) return "SLA Timeout";
  if (/429/i.test(msg)) return "429 Fail";
  if (/CONTRACT_VIOLATION/i.test(msg)) return "Schema Err";
  if (/403/i.test(msg)) return "403 Limit";
  if (/OUTAGE/i.test(msg)) return "Outage";
  return "Primary Fail";
}

/**
 * Executes an async tool call guarded by:
 * 1) Per-tool SLA timeout cutoff (Promise.race)
 * 2) Finite-State Circuit Breaker (CLOSED -> OPEN -> HALF_OPEN)
 * 3) AWS Full-Jitter Exponential Backoff
 * 4) Strict Runtime Contract Validation
 * 5) Deterministic Fallback Routing when primary budget or breaker trips
 */
export async function executeResilientTool<T>(
  toolName: string,
  primaryFn: (attempt: number) => Promise<T>,
  validateFn: (val: T) => { valid: boolean; reason?: string },
  fallbackFn: () => Promise<T>,
  breaker: CircuitBreaker,
  policy: ResiliencePolicy,
  onEvent?: (ev: RetryEvent, trippedNow: boolean) => void,
  runOriginMs?: number,
  onAttempt?: (seg: AttemptSegment) => void
): Promise<ResilientExecResult<T>> {
  const started = performance.now();
  const originMs = runOriginMs ?? started;
  const events: RetryEvent[] = [];
  const attempts: AttemptSegment[] = [];
  const maxAttempts = policy.enableResilience ? Math.max(1, policy.maxRetries + 1) : 1;

  const pushAttempt = (seg: AttemptSegment) => {
    attempts.push(seg);
    onAttempt?.(seg);
  };

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const t0 = performance.now();

    if (policy.enableResilience && !breaker.canExecute()) {
      const ev: RetryEvent = {
        attempt,
        status: "circuit_open",
        error: `CIRCUIT_OPEN: ${toolName} fast-failed to protect SLA latency budget`,
        elapsedMs: Math.round(performance.now() - t0),
        circuitState: breaker.getState(),
        failureCount: breaker.getFailureCount(),
        failureThreshold: breaker.getFailureThreshold(),
      };
      events.push(ev);
      onEvent?.(ev, false);
      break;
    }

    try {
      const callPromise = primaryFn(attempt);
      const result = policy.enableResilience
        ? await withTimeout(callPromise, policy.timeoutMs, toolName)
        : await withTimeout(callPromise, Math.min(policy.timeoutMs + 900, 3200), toolName);

      if (policy.enableResilience) {
        const check = validateFn(result);
        if (!check.valid) {
          throw new Error(`CONTRACT_VIOLATION: ${check.reason || "Invalid tool schema"}`);
        }
      }

      const elapsedMs = Math.max(1, Math.round(performance.now() - t0));
      pushAttempt({
        kind: "primary",
        startMs: Math.max(0, Math.round(t0 - originMs)),
        durationMs: elapsedMs,
        ok: true,
        label: attempt === 1 ? "Primary OK" : `Retry #${attempt} OK`,
      });

      breaker.recordSuccess();
      const ev: RetryEvent = {
        attempt,
        status: "succeeded",
        elapsedMs,
        circuitState: breaker.getState(),
        failureCount: breaker.getFailureCount(),
        failureThreshold: breaker.getFailureThreshold(),
      };
      events.push(ev);
      onEvent?.(ev, false);

      return {
        ok: true,
        data: result,
        usedFallback: false,
        events,
        attempts,
        finalCircuitState: breaker.getState(),
        failureCount: breaker.getFailureCount(),
        failureThreshold: breaker.getFailureThreshold(),
        totalMs: Math.round(performance.now() - started),
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const elapsedMs = Math.max(1, Math.round(performance.now() - t0));
      pushAttempt({
        kind: "primary",
        startMs: Math.max(0, Math.round(t0 - originMs)),
        durationMs: elapsedMs,
        ok: false,
        label: `#${attempt} ${shortErrorTag(msg)}`,
      });

      let trippedNow = false;
      if (policy.enableResilience) {
        trippedNow = breaker.recordFailure();
      }
      const isLast = attempt >= maxAttempts || (policy.enableResilience && !breaker.canExecute());
      // AWS Full-Jitter Exponential Backoff: random_between(floor, min(cap, base * 2^(attempt-1)))
      const backoffMs =
        policy.enableResilience && !isLast
          ? Math.max(60, Math.round(Math.random() * Math.min(1200, 260 * Math.pow(2, attempt - 1))))
          : 0;

      const ev: RetryEvent = {
        attempt,
        status: trippedNow ? "circuit_open" : isLast ? "failed" : "retrying",
        error: msg,
        backoffMs: backoffMs || undefined,
        elapsedMs,
        circuitState: breaker.getState(),
        failureCount: breaker.getFailureCount(),
        failureThreshold: breaker.getFailureThreshold(),
      };
      events.push(ev);
      onEvent?.(ev, trippedNow);

      if (!isLast && backoffMs > 0) {
        const b0 = performance.now();
        await sleep(backoffMs);
        const actualBackoff = Math.max(1, Math.round(performance.now() - b0));
        pushAttempt({
          kind: "backoff",
          startMs: Math.max(0, Math.round(b0 - originMs)),
          durationMs: actualBackoff,
          ok: true,
          label: `Full-Jitter ${actualBackoff}ms`,
        });
      }
    }
  }

  if (policy.enableResilience) {
    const tFb = performance.now();
    try {
      const fbData = await withTimeout(fallbackFn(), policy.timeoutMs, `${toolName}:fallback`);
      const check = validateFn(fbData);
      if (check.valid) {
        const fbElapsed = Math.max(1, Math.round(performance.now() - tFb));
        pushAttempt({
          kind: "fallback",
          startMs: Math.max(0, Math.round(tFb - originMs)),
          durationMs: fbElapsed,
          ok: true,
          label: "Fallback Mirror",
        });

        const ev: RetryEvent = {
          attempt: events.length + 1,
          status: "fallback",
          elapsedMs: fbElapsed,
          circuitState: breaker.getState(),
          failureCount: breaker.getFailureCount(),
          failureThreshold: breaker.getFailureThreshold(),
        };
        events.push(ev);
        onEvent?.(ev, false);

        return {
          ok: true,
          data: fbData,
          usedFallback: true,
          degradedReason: `Primary ${toolName} tripped (${events[0]?.error || "fault"}); rerouted to verified secondary mirror.`,
          events,
          attempts,
          finalCircuitState: breaker.getState(),
          failureCount: breaker.getFailureCount(),
          failureThreshold: breaker.getFailureThreshold(),
          totalMs: Math.round(performance.now() - started),
        };
      }
    } catch (fbErr) {
      const fbElapsed = Math.max(1, Math.round(performance.now() - tFb));
      pushAttempt({
        kind: "fallback",
        startMs: Math.max(0, Math.round(tFb - originMs)),
        durationMs: fbElapsed,
        ok: false,
        label: "Fallback Failed",
      });
      const ev: RetryEvent = {
        attempt: events.length + 1,
        status: "failed",
        error: `FALLBACK_FAILED: ${fbErr instanceof Error ? fbErr.message : String(fbErr)}`,
        elapsedMs: fbElapsed,
        circuitState: breaker.getState(),
        failureCount: breaker.getFailureCount(),
        failureThreshold: breaker.getFailureThreshold(),
      };
      events.push(ev);
      onEvent?.(ev, false);
    }
  }

  return {
    ok: false,
    usedFallback: false,
    error: events[events.length - 1]?.error || "Unhandled tool failure",
    events,
    attempts,
    finalCircuitState: breaker.getState(),
    failureCount: breaker.getFailureCount(),
    failureThreshold: breaker.getFailureThreshold(),
    totalMs: Math.round(performance.now() - started),
  };
}

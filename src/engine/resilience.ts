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
  finalCircuitState: CircuitState;
  failureCount: number;
  failureThreshold: number;
  totalMs: number;
}

/**
 * Executes an async tool call guarded by:
 * 1) Per-tool SLA timeout cutoff (Promise.race)
 * 2) Finite-State Circuit Breaker (CLOSED -> OPEN -> HALF_OPEN)
 * 3) Exponential Backoff with Jitter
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
  onEvent?: (ev: RetryEvent, trippedNow: boolean) => void
): Promise<ResilientExecResult<T>> {
  const started = performance.now();
  const events: RetryEvent[] = [];
  const maxAttempts = policy.enableResilience ? Math.max(1, policy.maxRetries + 1) : 1;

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

      breaker.recordSuccess();
      const ev: RetryEvent = {
        attempt,
        status: "succeeded",
        elapsedMs: Math.round(performance.now() - t0),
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
        finalCircuitState: breaker.getState(),
        failureCount: breaker.getFailureCount(),
        failureThreshold: breaker.getFailureThreshold(),
        totalMs: Math.round(performance.now() - started),
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      let trippedNow = false;
      if (policy.enableResilience) {
        trippedNow = breaker.recordFailure();
      }
      const isLast = attempt >= maxAttempts || (policy.enableResilience && !breaker.canExecute());
      const backoffMs =
        policy.enableResilience && !isLast
          ? Math.round(160 * Math.pow(2, attempt - 1) + Math.random() * 80)
          : 0;

      const ev: RetryEvent = {
        attempt,
        status: trippedNow ? "circuit_open" : isLast ? "failed" : "retrying",
        error: msg,
        backoffMs: backoffMs || undefined,
        elapsedMs: Math.round(performance.now() - t0),
        circuitState: breaker.getState(),
        failureCount: breaker.getFailureCount(),
        failureThreshold: breaker.getFailureThreshold(),
      };
      events.push(ev);
      onEvent?.(ev, trippedNow);

      if (!isLast && backoffMs > 0) {
        await sleep(backoffMs);
      }
    }
  }

  if (policy.enableResilience) {
    const tFb = performance.now();
    try {
      const fbData = await withTimeout(fallbackFn(), policy.timeoutMs, `${toolName}:fallback`);
      const check = validateFn(fbData);
      if (check.valid) {
        const ev: RetryEvent = {
          attempt: events.length + 1,
          status: "fallback",
          elapsedMs: Math.round(performance.now() - tFb),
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
          finalCircuitState: breaker.getState(),
          failureCount: breaker.getFailureCount(),
          failureThreshold: breaker.getFailureThreshold(),
          totalMs: Math.round(performance.now() - started),
        };
      }
    } catch (fbErr) {
      const ev: RetryEvent = {
        attempt: events.length + 1,
        status: "failed",
        error: `FALLBACK_FAILED: ${fbErr instanceof Error ? fbErr.message : String(fbErr)}`,
        elapsedMs: Math.round(performance.now() - tFb),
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
    finalCircuitState: breaker.getState(),
    failureCount: breaker.getFailureCount(),
    failureThreshold: breaker.getFailureThreshold(),
    totalMs: Math.round(performance.now() - started),
  };
}

export type CircuitState = "CLOSED" | "OPEN" | "HALF_OPEN";

export interface ChaosConfig {
  injectTimeout: boolean;
  injectRateLimit429: boolean;
  injectMalformedJson: boolean;
  injectEmptyPayload: boolean;
  enableResilience: boolean; // Toggle OFF to see naive agent crash vs VeriFlow recovery!
  timeoutMs: number;
  maxRetries: number;
}

export interface RetryEvent {
  attempt: number;
  status: "failed" | "retrying" | "fallback" | "succeeded";
  error?: string;
  backoffMs?: number;
  elapsedMs: number;
  circuitState: CircuitState;
}

export class CircuitBreaker {
  private state: CircuitState = "CLOSED";
  private failureCount = 0;
  private openedAt = 0;
  private readonly failureThreshold: number;
  private readonly resetTimeoutMs: number;

  constructor(failureThreshold = 2, resetTimeoutMs = 4500) {
    this.failureThreshold = failureThreshold;
    this.resetTimeoutMs = resetTimeoutMs;
  }

  getState(): CircuitState {
    if (this.state === "OPEN" && Date.now() - this.openedAt >= this.resetTimeoutMs) {
      this.state = "HALF_OPEN";
    }
    return this.state;
  }

  canExecute(): boolean {
    const s = this.getState();
    return s === "CLOSED" || s === "HALF_OPEN";
  }

  recordSuccess(): void {
    this.failureCount = 0;
    this.state = "CLOSED";
  }

  recordFailure(): void {
    this.failureCount += 1;
    if (this.failureCount >= this.failureThreshold) {
      this.state = "OPEN";
      this.openedAt = Date.now();
    }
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
    timer = setTimeout(() => reject(new Error(`TIMEOUT_EXCEEDED: ${label} exceeded ${ms}ms SLA`)), ms);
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
  totalMs: number;
}

/**
 * Executes an async tool call guarded by:
 * 1) Per-tool timeout SLA
 * 2) Circuit breaker state machine
 * 3) Exponential backoff with jitter
 * 4) Contract validation (rejects malformed/empty payloads BEFORE poisoning downstream agents)
 * 5) Deterministic fallback provider routing when primary exhausts budget
 */
export async function executeResilientTool<T>(
  toolName: string,
  primaryFn: (attempt: number) => Promise<T>,
  validateFn: (val: T) => { valid: boolean; reason?: string },
  fallbackFn: () => Promise<T>,
  breaker: CircuitBreaker,
  chaos: ChaosConfig
): Promise<ResilientExecResult<T>> {
  const started = performance.now();
  const events: RetryEvent[] = [];
  const maxAttempts = chaos.enableResilience ? Math.max(1, chaos.maxRetries + 1) : 1;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const t0 = performance.now();

    if (chaos.enableResilience && !breaker.canExecute()) {
      events.push({
        attempt,
        status: "fallback",
        error: `CIRCUIT_OPEN: ${toolName} fast-failed to protect latency budget`,
        elapsedMs: Math.round(performance.now() - t0),
        circuitState: breaker.getState(),
      });
      break;
    }

    try {
      const result = await withTimeout(primaryFn(attempt), chaos.timeoutMs, toolName);
      const check = validateFn(result);
      if (!check.valid) {
        throw new Error(`CONTRACT_VIOLATION: ${check.reason || "Invalid tool schema"}`);
      }
      breaker.recordSuccess();
      events.push({
        attempt,
        status: "succeeded",
        elapsedMs: Math.round(performance.now() - t0),
        circuitState: breaker.getState(),
      });
      return {
        ok: true,
        data: result,
        usedFallback: false,
        events,
        finalCircuitState: breaker.getState(),
        totalMs: Math.round(performance.now() - started),
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (chaos.enableResilience) {
        breaker.recordFailure();
      }
      const isLast = attempt >= maxAttempts;
      const backoffMs = chaos.enableResilience && !isLast
        ? Math.round((180 * Math.pow(2, attempt - 1)) + Math.random() * 90)
        : 0;

      events.push({
        attempt,
        status: isLast ? "failed" : "retrying",
        error: msg,
        backoffMs: backoffMs || undefined,
        elapsedMs: Math.round(performance.now() - t0),
        circuitState: breaker.getState(),
      });

      if (!isLast && backoffMs > 0) {
        await sleep(backoffMs);
      }
    }
  }

  // Fallback routing only when VeriFlow resilience guardrails are active
  if (chaos.enableResilience) {
    const tFb = performance.now();
    try {
      const fbData = await withTimeout(fallbackFn(), chaos.timeoutMs, `${toolName}:fallback`);
      const check = validateFn(fbData);
      if (check.valid) {
        events.push({
          attempt: events.length + 1,
          status: "fallback",
          elapsedMs: Math.round(performance.now() - tFb),
          circuitState: breaker.getState(),
        });
        return {
          ok: true,
          data: fbData,
          usedFallback: true,
          degradedReason: `Primary ${toolName} failed (${events[0]?.error || "fault"}); routed cleanly to verified fallback provider.`,
          events,
          finalCircuitState: breaker.getState(),
          totalMs: Math.round(performance.now() - started),
        };
      }
    } catch (fbErr) {
      events.push({
        attempt: events.length + 1,
        status: "failed",
        error: `FALLBACK_FAILED: ${fbErr instanceof Error ? fbErr.message : String(fbErr)}`,
        elapsedMs: Math.round(performance.now() - tFb),
        circuitState: breaker.getState(),
      });
    }
  }

  return {
    ok: false,
    usedFallback: false,
    error: events[events.length - 1]?.error || "Unhandled tool failure",
    events,
    finalCircuitState: breaker.getState(),
    totalMs: Math.round(performance.now() - started),
  };
}

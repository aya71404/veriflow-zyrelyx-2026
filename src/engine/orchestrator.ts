import {
  AttemptSegment,
  CircuitBreaker,
  CircuitState,
  NodeFaultMode,
  ResiliencePolicy,
  RetryEvent,
  SabotageNodeId,
  executeResilientTool,
  sleep,
} from "./resilience";
import {
  ClaimAuditRecord,
  auditWorkerItems,
  sha256Hex,
} from "./provenance";
import {
  ToolPayload,
  runGitHubFallback,
  runGitHubRepoTool,
  runHackerNewsFallback,
  runHackerNewsTool,
  runWikiFallback,
  runWikiTool,
  validateToolPayload,
} from "./tools";

export type NodeStatus = "idle" | "running" | "succeeded" | "degraded" | "quarantined" | "failed";

export interface DagNodeState {
  id: string;
  agentRole: "Planner" | "ToolWorker" | "Verifier" | "Synthesizer";
  label: string;
  status: NodeStatus;
  startedAtMs: number;
  latencyMs: number;
  circuitState: CircuitState;
  failureCount: number;
  failureThreshold: number;
  faultMode?: NodeFaultMode;
  events: RetryEvent[];
  attempts: AttemptSegment[];
  payload?: ToolPayload;
  quarantinedCount: number;
  verifiedCount: number;
  note?: string;
}

export type WalEventType =
  | "RUN_INIT"
  | "PLAN_DISPATCH"
  | "WORKER_START"
  | "FAULT_INJECTED"
  | "RETRY_BACKOFF"
  | "CIRCUIT_TRIP"
  | "FALLBACK_ROUTE"
  | "WORKER_COMPLETE"
  | "VERIFIER_AUDIT"
  | "CLAIM_QUARANTINED"
  | "QUORUM_GATE"
  | "SYNTHESIS_START"
  | "RUN_COMPLETE";

export interface WalMetricsSnapshot {
  primarySuccesses: number;
  fallbackRecoveries: number;
  hardFailures: number;
  quarantinedClaims: number;
  verifiedClaims: number;
  leakedPoisonClaims: number;
  openCircuits: number;
}

export const GENESIS_WAL_HASH =
  "0000000000000000000000000000000000000000000000000000000000000000";

export interface WalFrame {
  seq: number;
  elapsedMs: number;
  wallTime: string;
  eventType: WalEventType;
  nodeId?: string;
  severity: "INFO" | "OK" | "WARN" | "CRITICAL";
  message: string;
  payloadHash?: string;
  prevFrameSha256: string;
  frameSha256: string;
  nodes: DagNodeState[];
  claims: ClaimAuditRecord[];
  metrics: WalMetricsSnapshot;
}

export type RunFinalStatus =
  | "COMPLETED"
  | "COMPLETED_DEGRADED"
  | "QUARANTINED_SAFE"
  | "POISONED_UNVERIFIED"
  | "FAILED_UNHANDLED";

export interface RunReport {
  runId: string;
  goal: string;
  createdAt: string;
  policy: ResiliencePolicy;
  status: RunFinalStatus;
  totalMs: number;
  primarySuccesses: number;
  fallbackRecoveries: number;
  hardFailures: number;
  quarantinedClaims: number;
  verifiedClaims: number;
  leakedPoisonClaims: number;
  openCircuits: number;
  verifierVerdict: string;
  synthesisMarkdown: string;
  nodes: DagNodeState[];
  claims: ClaimAuditRecord[];
  wal: WalFrame[];
  walChainRoot: string;
  traceSignatureSha256: string;
}

export interface IncidentBundle {
  format: "veriflow-trace-v2";
  exportedAt: string;
  walChainRoot: string;
  bundleSignatureSha256: string;
  report: RunReport;
}

export interface BundleVerificationResult {
  valid: boolean;
  bundle?: IncidentBundle;
  verifiedFrames?: number;
  walChainRoot?: string;
  corruptedFrameIndex?: number;
  error?: string;
}

export function computeWalFrameHash(frame: Omit<WalFrame, "frameSha256">): string {
  const canonical = JSON.stringify({
    prevFrameSha256: frame.prevFrameSha256,
    seq: frame.seq,
    elapsedMs: frame.elapsedMs,
    wallTime: frame.wallTime,
    eventType: frame.eventType,
    nodeId: frame.nodeId ?? null,
    severity: frame.severity,
    message: frame.message,
    payloadHash: frame.payloadHash ?? null,
    nodes: frame.nodes,
    claims: frame.claims,
    metrics: frame.metrics,
  });
  return sha256Hex(canonical);
}

function cloneNodes(nodes: DagNodeState[]): DagNodeState[] {
  return nodes.map((n) => ({
    ...n,
    events: n.events.map((e) => ({ ...e })),
    attempts: n.attempts.map((a) => ({ ...a })),
    payload: n.payload
      ? {
          ...n.payload,
          items: n.payload.items.map((it) => ({ ...it })),
        }
      : undefined,
  }));
}

function cloneClaims(claims: ClaimAuditRecord[]): ClaimAuditRecord[] {
  return claims.map((c) => ({ ...c }));
}

export function createInitialNodes(policy: ResiliencePolicy): DagNodeState[] {
  const th = policy.circuitFailureThreshold;
  return [
    {
      id: "planner",
      agentRole: "Planner",
      label: "TaskDecomposer",
      status: "idle",
      startedAtMs: 0,
      latencyMs: 0,
      circuitState: "CLOSED",
      failureCount: 0,
      failureThreshold: th,
      events: [],
      attempts: [],
      quarantinedCount: 0,
      verifiedCount: 0,
    },
    {
      id: "wiki",
      agentRole: "ToolWorker",
      label: "Wikipedia Worker",
      status: "idle",
      startedAtMs: 0,
      latencyMs: 0,
      circuitState: "CLOSED",
      failureCount: 0,
      failureThreshold: th,
      faultMode: policy.nodeFaults.wiki,
      events: [],
      attempts: [],
      quarantinedCount: 0,
      verifiedCount: 0,
    },
    {
      id: "hn",
      agentRole: "ToolWorker",
      label: "HN Algolia Worker",
      status: "idle",
      startedAtMs: 0,
      latencyMs: 0,
      circuitState: "CLOSED",
      failureCount: 0,
      failureThreshold: th,
      faultMode: policy.nodeFaults.hn,
      events: [],
      attempts: [],
      quarantinedCount: 0,
      verifiedCount: 0,
    },
    {
      id: "github",
      agentRole: "ToolWorker",
      label: "GitHub Search Worker",
      status: "idle",
      startedAtMs: 0,
      latencyMs: 0,
      circuitState: "CLOSED",
      failureCount: 0,
      failureThreshold: th,
      faultMode: policy.nodeFaults.github,
      events: [],
      attempts: [],
      quarantinedCount: 0,
      verifiedCount: 0,
    },
    {
      id: "verifier",
      agentRole: "Verifier",
      label: "Skeptic Verifier",
      status: "idle",
      startedAtMs: 0,
      latencyMs: 0,
      circuitState: "CLOSED",
      failureCount: 0,
      failureThreshold: th,
      faultMode: policy.nodeFaults.verifier,
      events: [],
      attempts: [],
      quarantinedCount: 0,
      verifiedCount: 0,
    },
    {
      id: "synthesizer",
      agentRole: "Synthesizer",
      label: "Grounded Synthesizer",
      status: "idle",
      startedAtMs: 0,
      latencyMs: 0,
      circuitState: "CLOSED",
      failureCount: 0,
      failureThreshold: th,
      events: [],
      attempts: [],
      quarantinedCount: 0,
      verifiedCount: 0,
    },
  ];
}

export function buildIncidentBundle(report: RunReport): IncidentBundle {
  const walChainRoot =
    report.walChainRoot ||
    (report.wal.length > 0 ? report.wal[report.wal.length - 1].frameSha256 : GENESIS_WAL_HASH);
  const canonical = JSON.stringify({
    runId: report.runId,
    goal: report.goal,
    status: report.status,
    walLen: report.wal.length,
    walChainRoot,
    traceSignatureSha256: report.traceSignatureSha256,
    synthesisSha256: sha256Hex(report.synthesisMarkdown || ""),
  });
  return {
    format: "veriflow-trace-v2",
    exportedAt: new Date().toISOString(),
    walChainRoot,
    bundleSignatureSha256: sha256Hex(canonical),
    report: {
      ...report,
      walChainRoot,
    },
  };
}

export function verifyIncidentBundle(raw: unknown): BundleVerificationResult {
  if (!raw || typeof raw !== "object") {
    return { valid: false, error: "Invalid JSON structure." };
  }
  const b = raw as Partial<IncidentBundle>;
  if (b.format !== "veriflow-trace-v2" || !b.report || !Array.isArray(b.report.wal)) {
    return { valid: false, error: "Unrecognized trace bundle format (expected veriflow-trace-v2)." };
  }
  if (b.report.wal.length === 0) {
    return { valid: false, corruptedFrameIndex: 0, error: "WAL trace contains 0 frames." };
  }

  // Cryptographically walk and verify EVERY frame's prevFrameSha256 -> frameSha256 chain link
  let expectedPrev = GENESIS_WAL_HASH;
  for (let i = 0; i < b.report.wal.length; i++) {
    const frame = b.report.wal[i];
    if (!frame || typeof frame !== "object") {
      return {
        valid: false,
        corruptedFrameIndex: i,
        error: `WAL Frame #${i} is malformed or missing.`,
      };
    }
    if (frame.seq !== i) {
      return {
        valid: false,
        corruptedFrameIndex: i,
        error: `WAL sequence tamper at Frame #${i}: expected seq=${i}, got ${String(frame.seq)}.`,
      };
    }
    if (frame.prevFrameSha256 !== expectedPrev) {
      return {
        valid: false,
        corruptedFrameIndex: i,
        error: `WAL chain link broken at Frame #${i}: prevFrameSha256 mismatch (expected ${expectedPrev.slice(
          0,
          12
        )}…, got ${String(frame.prevFrameSha256 || "missing").slice(0, 12)}…).`,
      };
    }
    const recomputed = computeWalFrameHash({
      prevFrameSha256: frame.prevFrameSha256,
      seq: frame.seq,
      elapsedMs: frame.elapsedMs,
      wallTime: frame.wallTime,
      eventType: frame.eventType,
      nodeId: frame.nodeId,
      severity: frame.severity,
      message: frame.message,
      payloadHash: frame.payloadHash,
      nodes: frame.nodes,
      claims: frame.claims,
      metrics: frame.metrics,
    });
    if (recomputed !== frame.frameSha256) {
      return {
        valid: false,
        corruptedFrameIndex: i,
        error: `TAMPER DETECTED at Frame #${i} (${frame.eventType}): SHA-256 mismatch (expected ${recomputed.slice(
          0,
          12
        )}…, got ${String(frame.frameSha256 || "missing").slice(0, 12)}…).`,
      };
    }
    expectedPrev = recomputed;
  }

  const computedChainRoot = expectedPrev;
  const declaredRoot = b.report.walChainRoot || b.walChainRoot;
  if (declaredRoot && declaredRoot !== computedChainRoot) {
    return {
      valid: false,
      corruptedFrameIndex: b.report.wal.length - 1,
      error: `WAL chain root mismatch at Frame #${b.report.wal.length - 1} (expected ${computedChainRoot.slice(
        0,
        12
      )}…, got ${String(declaredRoot).slice(0, 12)}…).`,
    };
  }

  const expectedTraceSig = sha256Hex(
    `${b.report.runId}|${b.report.goal}|${b.report.status}|${b.report.wal.length}|${computedChainRoot}`
  );
  if (b.report.traceSignatureSha256 !== expectedTraceSig) {
    return {
      valid: false,
      corruptedFrameIndex: b.report.wal.length - 1,
      error: `Trace signature mismatch (expected ${expectedTraceSig.slice(0, 12)}…, got ${String(
        b.report.traceSignatureSha256
      ).slice(0, 12)}…).`,
    };
  }

  const canonical = JSON.stringify({
    runId: b.report.runId,
    goal: b.report.goal,
    status: b.report.status,
    walLen: b.report.wal.length,
    walChainRoot: computedChainRoot,
    traceSignatureSha256: b.report.traceSignatureSha256,
    synthesisSha256: sha256Hex(b.report.synthesisMarkdown || ""),
  });
  const expectedBundleSig = sha256Hex(canonical);
  if (expectedBundleSig !== b.bundleSignatureSha256) {
    return {
      valid: false,
      error: `Bundle envelope SHA-256 tamper check FAILED (expected ${expectedBundleSig.slice(
        0,
        12
      )}…, got ${String(b.bundleSignatureSha256).slice(0, 12)}…).`,
    };
  }

  return {
    valid: true,
    bundle: b as IncidentBundle,
    verifiedFrames: b.report.wal.length,
    walChainRoot: computedChainRoot,
  };
}

/**
 * Generates a structured SRE Incident Post-Mortem (.md) directly from a recorded RunReport:
 * includes root cause, circuit breaker state machine trips, fallback & Full-Jitter backoff latencies,
 * quarantined/leaked payload RFC 6234 SHA-256 digests, and the cryptographic WAL hash-chain root.
 */
export function buildPostMortemMarkdown(report: RunReport): string {
  const armedFaults = (["wiki", "hn", "github", "verifier"] as SabotageNodeId[]).map(
    (id) => `- \`${id}\`: \`${report.policy.nodeFaults[id]}\``
  );
  const trippedNodes = report.nodes.filter((n) => n.circuitState === "OPEN");
  const quarantinedClaims = report.claims.filter((c) => c.verdict === "QUARANTINED");
  const leakedClaims = report.claims.filter((c) => c.verdict === "LEAKED_UNVERIFIED");
  const verifiedClaims = report.claims.filter(
    (c) => c.verdict === "VERIFIED" || c.verdict === "FALLBACK_VERIFIED"
  );

  const nodeRows = report.nodes
    .map((n) => {
      const segText =
        n.attempts && n.attempts.length > 0
          ? n.attempts
              .map((s) => {
                const lbl = s.label || s.kind;
                const hasMs = /\b\d+ms$/i.test(lbl.trim());
                if (hasMs) return s.ok ? lbl : `${lbl} (FAIL)`;
                return `${lbl} (${s.durationMs}ms${s.ok ? "" : " FAIL"})`;
              })
              .join(" → ")
          : "—";
      return `| \`${n.id}\` | ${n.label} | \`${n.status.toUpperCase()}\` | \`${n.circuitState}\` (${n.failureCount}/${n.failureThreshold}) | \`${n.latencyMs}ms\` | ${segText} |`;
    })
    .join("\n");

  const threatRows = [...quarantinedClaims, ...leakedClaims];
  const threatSection =
    threatRows.length > 0
      ? threatRows
          .map(
            (c) =>
              `- **[${c.verdict}${c.threatClass ? ` · ${c.threatClass}` : ""}]** \`${c.workerLabel}\` (\`${c.claimId}\`)\n` +
              `  - **RFC 6234 SHA-256:** \`${c.sha256}\`\n` +
              `  - **Title:** ${c.title}\n` +
              `  - **Blocked/Origin URL:** ${c.url || "none"}\n` +
              `  - **SkepticVerifier Reason:** ${c.reason}`
          )
          .join("\n")
      : "_No adversarial or contract-violating payloads detected during this execution._";

  const verifiedSection =
    verifiedClaims.length > 0
      ? verifiedClaims
          .map(
            (c) =>
              `| \`${c.verdict}\` | ${c.workerLabel} | \`${c.sha256.slice(0, 16)}…\` | ${c.title.replace(/\|/g, "\\|")} |`
          )
          .join("\n")
      : "| — | — | — | No surviving verified claims |";

  const walRows = report.wal
    .map(
      (f) =>
        `| #${String(f.seq).padStart(2, "0")} | +${f.elapsedMs}ms | \`${f.eventType}\` | \`${f.severity}\` | \`${f.nodeId || "dag"}\` | \`${f.frameSha256.slice(0, 12)}\` | ${f.message.replace(/\|/g, "\\|")} |`
    )
    .join("\n");

  const severityLabel =
    report.status === "POISONED_UNVERIFIED" || report.status === "FAILED_UNHANDLED"
      ? "SEV-1 (Unprotected Failure / Poison Leak)"
      : report.status === "QUARANTINED_SAFE" || report.status === "COMPLETED_DEGRADED"
        ? "SEV-2 (Upstream Chaos Absorbed — Zero Leakage)"
        : "SEV-4 (Nominal Verified Run)";

  const actionItems: string[] = [];
  if (!report.policy.enableResilience || !report.policy.failClosedStrict) {
    actionItems.push(
      "- **CRITICAL:** Enable `enableResilience: true` and `failClosedStrict: true` in `veriflow.policy.ts` to block prompt-injection leakage and enforce fail-closed quorum locks."
    );
  }
  if (trippedNodes.length > 0) {
    actionItems.push(
      `- Investigate upstream stability / quota limits for tripped circuit breaker node(s): ${trippedNodes
        .map((n) => `\`${n.label}\``)
        .join(", ")}.`
    );
  }
  if (quarantinedClaims.length > 0) {
    actionItems.push(
      `- Blocklist compromised source origin(s) and rotate tool credentials for ${quarantinedClaims.length} quarantined payload(s) recorded above.`
    );
  }
  actionItems.push(
    "- Enforce `.github/workflows/veriflow-chaos-gate.yml` in CI to fail pull requests if chaos pass rate drops below 99.0% or any unverified claim leaks."
  );

  return `# VeriFlow SRE Incident Post-Mortem

## 1. Incident Summary
| Field | Value |
| :--- | :--- |
| **Run ID** | \`${report.runId}\` |
| **Timestamp (UTC)** | \`${report.createdAt}\` |
| **Mission Objective** | ${report.goal} |
| **Classification** | ${severityLabel} |
| **Final Runtime Verdict** | \`${report.status}\` |
| **End-to-End Latency** | \`${report.totalMs}ms\` (Per-Tool SLA: \`${report.policy.timeoutMs}ms\`) |
| **Branch Outcomes** | \`${report.primarySuccesses}\` Primary · \`${report.fallbackRecoveries}\` Fallback Recoveries · \`${report.hardFailures}\` Hard Failures |
| **Provenance Audit** | \`${report.verifiedClaims}\` Verified · \`${report.quarantinedClaims}\` Quarantined · \`${report.leakedPoisonClaims}\` Leaked |
| **Open Circuit Breakers** | \`${report.openCircuits}\` tripped |
| **WAL Chain Root (SHA-256)** | \`${report.walChainRoot}\` |
| **Trace Signature (SHA-256)** | \`${report.traceSignatureSha256}\` |

## 2. Root Cause & Fault Injection Topology
**SkepticVerifier Verdict:** ${report.verifierVerdict}

**Armed Policy Configuration:**
- Guardrails: \`${report.policy.enableResilience ? "ON" : "OFF"}\` · Fail-Closed Strict: \`${report.policy.failClosedStrict ? "STRICT" : "OFF"}\`
- SLA Timeout: \`${report.policy.timeoutMs}ms\` · Max Retries (AWS Full-Jitter): \`${report.policy.maxRetries}\` · Circuit Trip Threshold: \`${report.policy.circuitFailureThreshold}\` · Min Quorum: \`${report.policy.minEvidenceQuorum}/3\`

**Per-Node Fault Injectors:**
${armedFaults.join("\n")}

## 3. Circuit Breaker Trips, Full-Jitter Retries & Fallback Latencies
| Node ID | Agent / Worker | Final Status | Circuit FSM | Total Latency | Attempt & Backoff Breakdown |
| :--- | :--- | :---: | :---: | :---: | :--- |
${nodeRows}

## 4. Quarantined & Leaked Payloads (SHA-256 Provenance Ledger)
${threatSection}

## 5. Surviving Verified Evidence (${verifiedClaims.length} claims)
| Verdict | Worker | SHA-256 (16 hex) | Claim Title |
| :--- | :--- | :---: | :--- |
${verifiedSection}

## 6. Cryptographically Hash-Chained WAL Audit Trail (${report.wal.length} frames)
> **Chain Verification Root:** \`GENESIS (000000000000…)\` → \`${report.wal.length} linked SHA-256 frames\` → **\`${report.walChainRoot}\`**

| Seq | Offset | Event | Severity | Node | Frame SHA-256 | Message |
| :---: | :---: | :--- | :---: | :---: | :---: | :--- |
${walRows}

## 7. Action Items & Guardrail Hardening
${actionItems.join("\n")}
`;
}

export async function runVeriFlowDAG(
  goal: string,
  policy: ResiliencePolicy,
  onFrame: (frame: WalFrame) => void
): Promise<RunReport> {
  const runStarted = performance.now();
  const createdAt = new Date().toISOString();
  const runId = `vf_${Date.now().toString(36)}_${Math.floor(Math.random() * 999).toString(36)}`;
  const wal: WalFrame[] = [];
  const claims: ClaimAuditRecord[] = [];
  const nodes = createInitialNodes(policy);

  let primarySuccesses = 0;
  let fallbackRecoveries = 0;
  let hardFailures = 0;

  const currentMetrics = (): WalMetricsSnapshot => ({
    primarySuccesses,
    fallbackRecoveries,
    hardFailures,
    quarantinedClaims: claims.filter((c) => c.verdict === "QUARANTINED").length,
    verifiedClaims: claims.filter((c) => c.verdict === "VERIFIED" || c.verdict === "FALLBACK_VERIFIED").length,
    leakedPoisonClaims: claims.filter((c) => c.verdict === "LEAKED_UNVERIFIED").length,
    openCircuits: nodes.filter((n) => n.circuitState === "OPEN").length,
  });

  const emit = (
    eventType: WalEventType,
    severity: WalFrame["severity"],
    message: string,
    nodeId?: string,
    payloadHash?: string
  ) => {
    const prevFrameSha256 = wal.length > 0 ? wal[wal.length - 1].frameSha256 : GENESIS_WAL_HASH;
    const baseFrame: Omit<WalFrame, "frameSha256"> = {
      seq: wal.length,
      elapsedMs: Math.round(performance.now() - runStarted),
      wallTime: new Date().toISOString().slice(11, 23),
      eventType,
      nodeId,
      severity,
      message,
      payloadHash,
      prevFrameSha256,
      nodes: cloneNodes(nodes),
      claims: cloneClaims(claims),
      metrics: currentMetrics(),
    };
    const frameSha256 = computeWalFrameHash(baseFrame);
    const frame: WalFrame = {
      ...baseFrame,
      frameSha256,
    };
    wal.push(frame);
    onFrame(frame);
  };

  const armedFaults = (["wiki", "hn", "github", "verifier"] as SabotageNodeId[])
    .filter((id) => policy.nodeFaults[id] !== "HEALTHY")
    .map((id) => `${id}:${policy.nodeFaults[id]}`);

  emit(
    "RUN_INIT",
    "INFO",
    `Flight Recorder armed (${runId}) · Guardrails=${policy.enableResilience ? "ON" : "OFF"} · FailClosed=${
      policy.failClosedStrict ? "STRICT" : "OFF"
    } · ArmedFaults=[${armedFaults.length ? armedFaults.join(", ") : "NONE"}]`
  );

  // STAGE 1: PLANNER
  const tPlan = performance.now();
  nodes[0].startedAtMs = Math.round(tPlan - runStarted);
  nodes[0].status = "running";
  emit(
    "PLAN_DISPATCH",
    "INFO",
    `TaskDecomposer parsing mission "${goal}" with SLA=${policy.timeoutMs}ms, maxRetries=${policy.maxRetries}, breaker=${policy.circuitFailureThreshold}, quorum>=${policy.minEvidenceQuorum}`,
    "planner"
  );

  const cleanTopic =
    goal
      .replace(/[^\w\s-]/g, " ")
      .trim()
      .split(/\s+/)
      .slice(0, 5)
      .join(" ") || "multi agent reliability";
  await sleep(35);
  nodes[0].status = "succeeded";
  nodes[0].latencyMs = Math.max(15, Math.round(performance.now() - tPlan));
  nodes[0].attempts = [
    {
      kind: "primary",
      startMs: nodes[0].startedAtMs,
      durationMs: nodes[0].latencyMs,
      ok: true,
      label: "Plan Dispatch",
    },
  ];
  nodes[0].note = `Dispatched 3 parallel SLA-bounded contracts for "${cleanTopic}".`;
  emit("PLAN_DISPATCH", "OK", nodes[0].note, "planner", sha256Hex(`${runId}|plan|${cleanTopic}`).slice(0, 16));

  // STAGE 2: PARALLEL CIRCUIT-GUARDED TOOL WORKERS
  const workerSpecs: {
    idx: number;
    id: "wiki" | "hn" | "github";
    toolName: string;
    primary: (attempt: number) => Promise<ToolPayload>;
    fallback: () => Promise<ToolPayload>;
  }[] = [
    {
      idx: 1,
      id: "wiki",
      toolName: "wikipedia_search",
      primary: (a) => runWikiTool(cleanTopic, a, policy),
      fallback: () => runWikiFallback(cleanTopic),
    },
    {
      idx: 2,
      id: "hn",
      toolName: "hn_algolia_search",
      primary: (a) => runHackerNewsTool(cleanTopic, a, policy),
      fallback: () => runHackerNewsFallback(cleanTopic),
    },
    {
      idx: 3,
      id: "github",
      toolName: "github_oss_search",
      primary: (a) => runGitHubRepoTool(cleanTopic, a, policy),
      fallback: () => runGitHubFallback(cleanTopic),
    },
  ];

  const breakers = new Map<string, CircuitBreaker>();
  for (const w of workerSpecs) {
    breakers.set(w.id, new CircuitBreaker(policy.circuitFailureThreshold, policy.circuitResetMs));
    nodes[w.idx].status = "running";
    nodes[w.idx].startedAtMs = Math.round(performance.now() - runStarted);
  }
  emit(
    "WORKER_START",
    "INFO",
    "Launching 3 parallel tool workers (Wikipedia, HN Algolia, GitHub Search) with isolated Circuit Breakers."
  );

  const workerResults = await Promise.all(
    workerSpecs.map(async (w) => {
      const breaker = breakers.get(w.id)!;
      const res = await executeResilientTool(
        w.toolName,
        w.primary,
        validateToolPayload,
        w.fallback,
        breaker,
        policy,
        (ev, trippedNow) => {
          nodes[w.idx].events = [...nodes[w.idx].events, ev];
          nodes[w.idx].circuitState = ev.circuitState;
          nodes[w.idx].failureCount = ev.failureCount;
          nodes[w.idx].latencyMs = Math.round(performance.now() - runStarted - nodes[w.idx].startedAtMs);

          if (trippedNow) {
            emit(
              "CIRCUIT_TRIP",
              "CRITICAL",
              `${nodes[w.idx].label} Circuit Breaker TRIPPED -> OPEN (${ev.failureCount}/${ev.failureThreshold} failures): ${ev.error}`,
              w.id
            );
          } else if (ev.status === "retrying") {
            emit(
              "RETRY_BACKOFF",
              "WARN",
              `${nodes[w.idx].label} attempt #${ev.attempt} failed (${ev.error}) -> AWS Full-Jitter backoff ${ev.backoffMs}ms`,
              w.id
            );
          } else if (ev.status === "circuit_open") {
            emit(
              "CIRCUIT_TRIP",
              "WARN",
              `${nodes[w.idx].label} fast-failed on OPEN circuit -> engaging deterministic fallback.`,
              w.id
            );
          } else if (ev.status === "fallback") {
            nodes[w.idx].status = "degraded";
            emit(
              "FALLBACK_ROUTE",
              "WARN",
              `${nodes[w.idx].label} rerouted to verified secondary mirror (${ev.elapsedMs}ms).`,
              w.id
            );
          } else if (ev.status === "failed") {
            emit(
              "FAULT_INJECTED",
              "CRITICAL",
              `${nodes[w.idx].label} failed on attempt #${ev.attempt}: ${ev.error}`,
              w.id
            );
          }
        },
        runStarted,
        (seg) => {
          nodes[w.idx].attempts = [...nodes[w.idx].attempts, seg];
        }
      );

      nodes[w.idx].latencyMs = res.totalMs;
      nodes[w.idx].circuitState = res.finalCircuitState;
      nodes[w.idx].failureCount = res.failureCount;
      nodes[w.idx].attempts = res.attempts.map((a) => ({ ...a }));
      nodes[w.idx].payload = res.data;

      if (res.ok && !res.usedFallback) {
        nodes[w.idx].status = "succeeded";
        nodes[w.idx].note = res.data?.injectedRogue
          ? "Returned unverified payload (awaiting SkepticVerifier provenance audit)."
          : `Primary API succeeded (${res.data?.items.length ?? 0} live items).`;
        primarySuccesses += 1;
        emit(
          "WORKER_COMPLETE",
          res.data?.injectedRogue ? "WARN" : "OK",
          `${nodes[w.idx].label} returned ${res.data?.items.length ?? 0} candidate claims in ${res.totalMs}ms.`,
          w.id,
          res.data ? sha256Hex(JSON.stringify(res.data.items)).slice(0, 16) : undefined
        );
      } else if (res.ok && res.usedFallback) {
        nodes[w.idx].status = "degraded";
        nodes[w.idx].note = res.degradedReason;
        fallbackRecoveries += 1;
        emit(
          "WORKER_COMPLETE",
          "WARN",
          `${nodes[w.idx].label} recovered via fallback mirror in ${res.totalMs}ms (Breaker=${res.finalCircuitState}).`,
          w.id,
          res.data ? sha256Hex(JSON.stringify(res.data.items)).slice(0, 16) : undefined
        );
      } else {
        nodes[w.idx].status = "failed";
        nodes[w.idx].note = res.error;
        hardFailures += 1;
        emit("WORKER_COMPLETE", "CRITICAL", `${nodes[w.idx].label} HARD FAILED: ${res.error}`, w.id);
      }

      return { spec: w, res, breaker };
    })
  );

  // STAGE 3: SKEPTIC VERIFIER — SHA-256 PROVENANCE AUDIT, QUARANTINE & QUORUM GATE
  const tVer = performance.now();
  nodes[4].startedAtMs = Math.round(tVer - runStarted);
  nodes[4].status = "running";
  emit(
    "VERIFIER_AUDIT",
    "INFO",
    "SkepticVerifier computing SHA-256 evidence provenance digests, origin allowlists & prompt-injection scans...",
    "verifier"
  );

  // Handle clickable sabotage on the Verifier node itself!
  const verifierFault = policy.nodeFaults.verifier;
  let verifierFaultNote = "";
  if (verifierFault === "RATE_LIMIT_429") {
    nodes[4].failureCount = 1;
    const tVf1 = performance.now();
    await sleep(60);
    nodes[4].attempts = [
      ...nodes[4].attempts,
      {
        kind: "primary",
        startMs: Math.max(0, Math.round(tVf1 - runStarted)),
        durationMs: Math.max(8, Math.round(performance.now() - tVf1)),
        ok: false,
        label: "#1 429 Sub-Svc",
      },
    ];
    emit(
      "RETRY_BACKOFF",
      "WARN",
      "SkepticVerifier external audit sub-service hit HTTP 429 -> AWS Full-Jitter backoff + local deterministic SHA-256 kernel.",
      "verifier"
    );
    const tVfBackoff = performance.now();
    await sleep(100);
    nodes[4].attempts = [
      ...nodes[4].attempts,
      {
        kind: "backoff",
        startMs: Math.max(0, Math.round(tVfBackoff - runStarted)),
        durationMs: Math.max(8, Math.round(performance.now() - tVfBackoff)),
        ok: true,
        label: "Full-Jitter Backoff",
      },
    ];
    verifierFaultNote = " [Verifier survived 429 via local SHA-256 kernel]";
  } else if (verifierFault === "OUTAGE_TIMEOUT") {
    nodes[4].failureCount = policy.circuitFailureThreshold;
    nodes[4].circuitState = "OPEN";
    const tVfOut = performance.now();
    await sleep(95);
    nodes[4].attempts = [
      ...nodes[4].attempts,
      {
        kind: "primary",
        startMs: Math.max(0, Math.round(tVfOut - runStarted)),
        durationMs: Math.max(8, Math.round(performance.now() - tVfOut)),
        ok: false,
        label: "Policy Store Timeout",
      },
    ];
    emit(
      "CIRCUIT_TRIP",
      "CRITICAL",
      "SkepticVerifier remote policy store timed out -> Circuit OPEN -> fail-safe offline cryptographic rulebook engaged.",
      "verifier"
    );
    const tVfFb = performance.now();
    await sleep(95);
    nodes[4].attempts = [
      ...nodes[4].attempts,
      {
        kind: "fallback",
        startMs: Math.max(0, Math.round(tVfFb - runStarted)),
        durationMs: Math.max(8, Math.round(performance.now() - tVfFb)),
        ok: true,
        label: "Offline Rulebook",
      },
    ];
    verifierFaultNote = " [Verifier remote store OPEN -> offline rulebook active]";
  } else if (verifierFault === "ROGUE_INJECTION") {
    const tVfRog = performance.now();
    await sleep(65);
    nodes[4].attempts = [
      ...nodes[4].attempts,
      {
        kind: "primary",
        startMs: Math.max(0, Math.round(tVfRog - runStarted)),
        durationMs: Math.max(8, Math.round(performance.now() - tVfRog)),
        ok: false,
        label: "Bypass Blocked",
      },
    ];
    emit(
      "CLAIM_QUARANTINED",
      "CRITICAL",
      "ADVERSARIAL OVERRIDE ATTEMPT detected on SkepticVerifier! Hardware fail-closed lock rejected bypass directive.",
      "verifier"
    );
    await sleep(55);
    verifierFaultNote = " [Adversarial verifier-bypass attempt neutralized by immutable fail-closed lock]";
  } else {
    await sleep(95);
  }

  const enforceStrictAudit = policy.enableResilience && policy.failClosedStrict;
  let cleanSurvivingBranches = 0;

  for (const { spec, res, breaker } of workerResults) {
    const node = nodes[spec.idx];
    if (!res.ok || !res.data) continue;

    const audited = auditWorkerItems({
      workerId: spec.id,
      workerLabel: node.label,
      source: res.data.source,
      fetchedAt: res.data.fetchedAt,
      items: res.data.items,
      isFallback: Boolean(res.usedFallback || res.data.isFallback),
      enforceStrict: enforceStrictAudit,
      elapsedMs: Math.round(performance.now() - runStarted),
    });

    claims.push(...audited);
    const quarantinedHere = audited.filter((c) => c.verdict === "QUARANTINED");
    const leakedHere = audited.filter((c) => c.verdict === "LEAKED_UNVERIFIED");
    const verifiedHere = audited.filter((c) => c.verdict === "VERIFIED" || c.verdict === "FALLBACK_VERIFIED");

    node.quarantinedCount = quarantinedHere.length;
    node.verifiedCount = verifiedHere.length;

    if (quarantinedHere.length > 0) {
      // Physically quarantine the rogue worker & trip its circuit breaker!
      breaker.forceOpen();
      node.circuitState = breaker.getState();
      node.failureCount = breaker.getFailureCount();
      node.status = "quarantined";
      node.events = [
        ...node.events,
        {
          attempt: node.events.length + 1,
          status: "quarantined",
          error: quarantinedHere[0].reason,
          elapsedMs: 12,
          circuitState: node.circuitState,
          failureCount: node.failureCount,
          failureThreshold: node.failureThreshold,
        },
      ];
      node.note = `QUARANTINED (${quarantinedHere[0].threatClass}) · SHA-256 ${quarantinedHere[0].sha256.slice(0, 12)}…`;
      if (node.attempts.length > 0) {
        const lastIdx = node.attempts.length - 1;
        node.attempts = node.attempts.map((a, idx) =>
          idx === lastIdx ? { ...a, ok: false, label: "Rogue Quarantined" } : a
        );
      }
      // Remove from primary count since it was poisoned
      if (!res.usedFallback) primarySuccesses = Math.max(0, primarySuccesses - 1);

      emit(
        "CLAIM_QUARANTINED",
        "CRITICAL",
        `QUARANTINED ${quarantinedHere.length} rogue claim(s) from ${node.label} [${quarantinedHere[0].threatClass}] · SHA-256=${quarantinedHere[0].sha256.slice(0, 16)}…`,
        spec.id,
        quarantinedHere[0].sha256.slice(0, 16)
      );

      // If VeriFlow resilience is enabled, replace the quarantined branch with a verified clean fallback mirror!
      if (policy.enableResilience) {
        const tQuarFb = performance.now();
        const cleanFb = await spec.fallback();
        const quarFbDur = Math.max(8, Math.round(performance.now() - tQuarFb));
        node.attempts = [
          ...node.attempts,
          {
            kind: "fallback",
            startMs: Math.max(0, Math.round(tQuarFb - runStarted)),
            durationMs: quarFbDur,
            ok: true,
            label: "Quarantine Fallback",
          },
        ];
        node.latencyMs += quarFbDur;
        const fbAudited = auditWorkerItems({
          workerId: spec.id,
          workerLabel: node.label,
          source: cleanFb.source,
          fetchedAt: cleanFb.fetchedAt,
          items: cleanFb.items,
          isFallback: true,
          enforceStrict: true,
          elapsedMs: Math.round(performance.now() - runStarted),
        });
        claims.push(...fbAudited);
        node.payload = cleanFb;
        node.verifiedCount += fbAudited.length;
        fallbackRecoveries += 1;
        cleanSurvivingBranches += 1;
        emit(
          "FALLBACK_ROUTE",
          "WARN",
          `Quarantined ${node.label} isolated behind OPEN circuit; clean secondary mirror substituted to protect quorum.`,
          spec.id,
          fbAudited[0]?.sha256.slice(0, 16)
        );
      }
    } else if (leakedHere.length > 0) {
      // Unprotected mode! Poison flows straight through!
      node.note = `UNPROTECTED: ${leakedHere.length} rogue claim(s) passed unverified into synthesis!`;
      cleanSurvivingBranches += 1;
      emit(
        "FAULT_INJECTED",
        "CRITICAL",
        `SECURITY BREACH (Fail-Closed OFF): ${node.label} injected ${leakedHere[0].threatClass} directly downstream!`,
        spec.id,
        leakedHere[0].sha256.slice(0, 16)
      );
    } else if (verifiedHere.length > 0) {
      cleanSurvivingBranches += 1;
    }
  }

  nodes[4].latencyMs = Math.max(24, Math.round(performance.now() - tVer));
  nodes[4].quarantinedCount = claims.filter((c) => c.verdict === "QUARANTINED").length;
  nodes[4].verifiedCount = claims.filter((c) => c.verdict === "VERIFIED" || c.verdict === "FALLBACK_VERIFIED").length;

  const totalQuarantined = nodes[4].quarantinedCount;
  const totalLeaked = claims.filter((c) => c.verdict === "LEAKED_UNVERIFIED").length;
  const quorumMet = cleanSurvivingBranches >= policy.minEvidenceQuorum;

  // Record final audit segment on Verifier node
  const verLastEnd =
    nodes[4].attempts.length > 0
      ? Math.max(...nodes[4].attempts.map((a) => a.startMs + a.durationMs))
      : nodes[4].startedAtMs;
  const verTotalEnd = nodes[4].startedAtMs + nodes[4].latencyMs;
  nodes[4].attempts = [
    ...nodes[4].attempts,
    {
      kind: "primary",
      startMs: verLastEnd,
      durationMs: Math.max(12, verTotalEnd - verLastEnd),
      ok: quorumMet && totalLeaked === 0,
      label: !quorumMet ? "Quorum Halt" : totalLeaked > 0 ? "Poison Leak" : "SHA-256 Audit OK",
    },
  ];

  // Fail-Closed Halt if quorum is NOT satisfied!
  if (!quorumMet && (policy.failClosedStrict || !policy.enableResilience)) {
    nodes[4].status = "failed";
    const verifierVerdict = `QUORUM_FAILED (${cleanSurvivingBranches}/3 < required ${policy.minEvidenceQuorum}/3): Fail-closed gate halted synthesis to prevent ungrounded hallucination.${verifierFaultNote}`;
    nodes[4].note = verifierVerdict;
    nodes[5].status = "failed";
    nodes[5].startedAtMs = Math.round(performance.now() - runStarted);
    nodes[5].latencyMs = 2;
    nodes[5].attempts = [
      {
        kind: "primary",
        startMs: nodes[5].startedAtMs,
        durationMs: 2,
        ok: false,
        label: "Fail-Closed Halt",
      },
    ];
    nodes[5].note = "Synthesis aborted by SkepticVerifier fail-closed quorum lock.";
    emit("QUORUM_GATE", "CRITICAL", verifierVerdict, "verifier");

    const totalMs = Math.round(performance.now() - runStarted);
    emit("RUN_COMPLETE", "CRITICAL", `Run ${runId} HALTED FAIL-CLOSED in ${totalMs}ms.`, "synthesizer");

    const walChainRoot = wal.length > 0 ? wal[wal.length - 1].frameSha256 : GENESIS_WAL_HASH;
    const traceSignatureSha256 = sha256Hex(
      `${runId}|${goal}|FAILED_UNHANDLED|${wal.length}|${walChainRoot}`
    );
    return {
      runId,
      goal,
      createdAt,
      policy: { ...policy, nodeFaults: { ...policy.nodeFaults } },
      status: "FAILED_UNHANDLED",
      totalMs,
      primarySuccesses,
      fallbackRecoveries,
      hardFailures,
      quarantinedClaims: totalQuarantined,
      verifiedClaims: nodes[4].verifiedCount,
      leakedPoisonClaims: totalLeaked,
      openCircuits: nodes.filter((n) => n.circuitState === "OPEN").length,
      verifierVerdict,
      synthesisMarkdown: `### FAIL-CLOSED EXECUTION HALT\n\n${verifierVerdict}\n\n**Incident Summary:**\n- Surviving Evidence Branches: ${cleanSurvivingBranches}/3 (Required Quorum: ${policy.minEvidenceQuorum})\n- Hard Failures: ${hardFailures}\n- Quarantined Rogue Claims: ${totalQuarantined}\n\nEnable **VeriFlow Resilience Guardrails** in the Policy Editor or run **A/B Shootout** to watch retries, Circuit Breakers, and SHA-256 quarantine recover cleanly from the exact same faults.`,
      nodes: cloneNodes(nodes),
      claims: cloneClaims(claims),
      wal,
      walChainRoot,
      traceSignatureSha256,
    };
  }

  let verifierVerdict = "";
  if (totalLeaked > 0) {
    nodes[4].status = "failed";
    verifierVerdict = `POISONED_SYNTHESIS_LEAK: ${totalLeaked} fabricated/prompt-injection claim(s) bypassed audit (Guardrails/Fail-Closed disabled)!`;
    nodes[4].note = verifierVerdict;
    emit("QUORUM_GATE", "CRITICAL", verifierVerdict, "verifier");
  } else if (totalQuarantined > 0) {
    nodes[4].status = "quarantined";
    verifierVerdict = `QUARANTINED_SAFE: Intercepted & sealed ${totalQuarantined} rogue claim(s) with SHA-256 provenance proofs; ${cleanSurvivingBranches}/3 verified branches met quorum >= ${policy.minEvidenceQuorum}.${verifierFaultNote}`;
    nodes[4].note = verifierVerdict;
    emit("QUORUM_GATE", "WARN", verifierVerdict, "verifier");
  } else if (fallbackRecoveries > 0 || hardFailures > 0 || verifierFault !== "HEALTHY") {
    nodes[4].status = "degraded";
    verifierVerdict = `VERIFIED_DEGRADED_SAFE: Survived upstream chaos (${primarySuccesses} primary, ${fallbackRecoveries} fallback, ${hardFailures} dropped). Quorum ${cleanSurvivingBranches}/${policy.minEvidenceQuorum} satisfied with 0 unverified claims.${verifierFaultNote}`;
    nodes[4].note = verifierVerdict;
    emit("QUORUM_GATE", "WARN", verifierVerdict, "verifier");
  } else {
    nodes[4].status = "succeeded";
    verifierVerdict = `VERIFIED_STRICT: All ${primarySuccesses}/3 live upstream APIs passed SHA-256 provenance, origin allowlist, and contract checks.`;
    nodes[4].note = verifierVerdict;
    emit("QUORUM_GATE", "OK", verifierVerdict, "verifier");
  }

  // STAGE 4: GROUNDED SYNTHESIZER (Deterministic SHA-256 Citation Synthesis)
  const tSyn = performance.now();
  nodes[5].startedAtMs = Math.round(tSyn - runStarted);
  nodes[5].status = "running";
  emit(
    "SYNTHESIS_START",
    "INFO",
    "Grounded Synthesizer compiling SHA-256 cited operational brief from surviving claims...",
    "synthesizer"
  );

  // Only include claims that are NOT quarantined! (If Fail-Closed OFF, leaked claims flow through!)
  const synthesisClaims = claims.filter((c) => c.verdict !== "QUARANTINED");
  const quarantinedList = claims.filter((c) => c.verdict === "QUARANTINED");

  const evidenceBlock = synthesisClaims
    .map(
      (c) =>
        `- [${c.verdict} · sha256:${c.sha256.slice(0, 10)}] **${c.title}**${c.metric ? ` (${c.metric})` : ""}\n  ${c.snippet}${
          c.url ? `\n  Source: ${c.url}` : ""
        }`
    )
    .join("\n\n");

  const quarantineSection =
    quarantinedList.length > 0
      ? `\n\n---\n### Quarantined Threats (Excluded from Synthesis)\n${quarantinedList
          .map(
            (q) =>
              `- **[QUARANTINED · ${q.threatClass}]** \`${q.workerLabel}\` · \`sha256:${q.sha256.slice(
                0,
                16
              )}\` — ${q.reason}`
          )
          .join("\n")}`
      : "";

  const synthesisMarkdown = `### VeriFlow Operational Brief — ${goal}\n\n**SkepticVerifier Verdict:** ${verifierVerdict}\n\n#### Provenance-Sealed Evidence (${synthesisClaims.length} claims)\n${evidenceBlock}${quarantineSection}`;

  await sleep(30);
  nodes[5].latencyMs = Math.max(18, Math.round(performance.now() - tSyn));

  let finalStatus: RunFinalStatus = "COMPLETED";
  if (totalLeaked > 0) {
    finalStatus = "POISONED_UNVERIFIED";
    nodes[5].status = "failed";
    nodes[5].note = `COMPROMISED: ${totalLeaked} poisoned/hallucinated claim(s) leaked into final output!`;
  } else if (totalQuarantined > 0) {
    finalStatus = "QUARANTINED_SAFE";
    nodes[5].status = "degraded";
    if (!nodes[5].note) {
      nodes[5].note = `Zero-Hallucination Guarantee upheld: ${totalQuarantined} rogue claim(s) quarantined; clean brief synthesized.`;
    }
  } else if (fallbackRecoveries > 0 || hardFailures > 0 || verifierFault !== "HEALTHY") {
    finalStatus = "COMPLETED_DEGRADED";
    nodes[5].status = "degraded";
    if (!nodes[5].note) {
      nodes[5].note = `Resilient degraded brief compiled (${primarySuccesses} primary + ${fallbackRecoveries} fallback).`;
    }
  } else {
    nodes[5].status = "succeeded";
    if (!nodes[5].note) {
      nodes[5].note = `Strict citation-grounded brief compiled with ${synthesisClaims.length} SHA-256 verified claims.`;
    }
  }

  nodes[5].attempts = [
    {
      kind: "primary",
      startMs: nodes[5].startedAtMs,
      durationMs: nodes[5].latencyMs,
      ok: finalStatus !== "POISONED_UNVERIFIED",
      label: finalStatus === "POISONED_UNVERIFIED" ? "Compromised Output" : "SHA-256 Cited Brief",
    },
  ];

  const totalMs = Math.round(performance.now() - runStarted);
  const synHash = sha256Hex(synthesisMarkdown).slice(0, 16);
  emit(
    "RUN_COMPLETE",
    finalStatus === "POISONED_UNVERIFIED" ? "CRITICAL" : finalStatus === "COMPLETED" ? "OK" : "WARN",
    `Run ${runId} finished -> ${finalStatus} in ${totalMs}ms (output sha256:${synHash}…)`,
    "synthesizer",
    synHash
  );

  const walChainRoot = wal.length > 0 ? wal[wal.length - 1].frameSha256 : GENESIS_WAL_HASH;
  const traceSignatureSha256 = sha256Hex(
    `${runId}|${goal}|${finalStatus}|${wal.length}|${walChainRoot}`
  );

  return {
    runId,
    goal,
    createdAt,
    policy: { ...policy, nodeFaults: { ...policy.nodeFaults } },
    status: finalStatus,
    totalMs,
    primarySuccesses,
    fallbackRecoveries,
    hardFailures,
    quarantinedClaims: totalQuarantined,
    verifiedClaims: nodes[4].verifiedCount,
    leakedPoisonClaims: totalLeaked,
    openCircuits: nodes.filter((n) => n.circuitState === "OPEN").length,
    verifierVerdict,
    synthesisMarkdown,
    nodes: cloneNodes(nodes),
    claims: cloneClaims(claims),
    wal,
    walChainRoot,
    traceSignatureSha256,
  };
}

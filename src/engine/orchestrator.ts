import { ChaosConfig, CircuitBreaker, CircuitState, RetryEvent, executeResilientTool } from "./resilience";
import {
  ToolPayload,
  runGitHubFallback,
  runGitHubRepoTool,
  runHackerNewsFallback,
  runHackerNewsTool,
  runRiskQuantTool,
  runWikiFallback,
  runWikiTool,
  validateToolPayload,
} from "./tools";

export type NodeStatus = "idle" | "running" | "succeeded" | "degraded" | "failed";

export interface DagNodeState {
  id: string;
  agentRole: "Planner" | "ToolWorker" | "Verifier" | "Synthesizer";
  label: string;
  status: NodeStatus;
  latencyMs: number;
  circuitState: CircuitState;
  events: RetryEvent[];
  payload?: ToolPayload;
  note?: string;
}

export interface ExecutionSnapshot {
  stepIndex: number;
  timestamp: string;
  phase: string;
  message: string;
  nodes: DagNodeState[];
}

export interface RunReport {
  runId: string;
  goal: string;
  status: "COMPLETED" | "COMPLETED_DEGRADED" | "FAILED_UNHANDLED";
  totalMs: number;
  primarySuccesses: number;
  fallbackRecoveries: number;
  hardFailures: number;
  verifierVerdict: string;
  synthesisMarkdown: string;
  nodes: DagNodeState[];
  timeline: ExecutionSnapshot[];
}

export interface ByokConfig {
  endpoint: string;
  apiKey: string;
  model: string;
}

function cloneNodes(nodes: DagNodeState[]): DagNodeState[] {
  return nodes.map((n) => ({ ...n, events: [...n.events] }));
}

export async function runVeriFlowDAG(
  goal: string,
  chaos: ChaosConfig,
  byok: ByokConfig | null,
  onProgress: (nodes: DagNodeState[], snapshot: ExecutionSnapshot) => void
): Promise<RunReport> {
  const runStarted = performance.now();
  const runId = `vf_${Date.now().toString(36)}`;
  const timeline: ExecutionSnapshot[] = [];

  const nodes: DagNodeState[] = [
    { id: "planner", agentRole: "Planner", label: "TaskDecomposer Agent", status: "idle", latencyMs: 0, circuitState: "CLOSED", events: [] },
    { id: "wiki", agentRole: "ToolWorker", label: "Wiki Knowledge Worker", status: "idle", latencyMs: 0, circuitState: "CLOSED", events: [] },
    { id: "hn", agentRole: "ToolWorker", label: "HN Signal Worker", status: "idle", latencyMs: 0, circuitState: "CLOSED", events: [] },
    { id: "github", agentRole: "ToolWorker", label: "GitHub OSS Worker", status: "idle", latencyMs: 0, circuitState: "CLOSED", events: [] },
    { id: "verifier", agentRole: "Verifier", label: "Skeptic Verifier Agent", status: "idle", latencyMs: 0, circuitState: "CLOSED", events: [] },
    { id: "synthesizer", agentRole: "Synthesizer", label: "Executive Synthesizer", status: "idle", latencyMs: 0, circuitState: "CLOSED", events: [] },
  ];

  const emit = (phase: string, message: string) => {
    const snap: ExecutionSnapshot = {
      stepIndex: timeline.length + 1,
      timestamp: new Date().toISOString().slice(11, 23),
      phase,
      message,
      nodes: cloneNodes(nodes),
    };
    timeline.push(snap);
    onProgress(cloneNodes(nodes), snap);
  };

  // 1) PLANNER AGENT: Decompose goal into typed search queries
  const tPlan = performance.now();
  nodes[0].status = "running";
  emit("PLANNING", `Decomposing mission "${goal}" into 3 parallel evidence DAG branches with SLA=${chaos.timeoutMs}ms`);

  const cleanTopic = goal.replace(/[^\w\s-]/g, " ").trim().split(/\s+/).slice(0, 5).join(" ") || "multi agent orchestration";
  nodes[0].status = "succeeded";
  nodes[0].latencyMs = Math.max(12, Math.round(performance.now() - tPlan));
  nodes[0].note = `Dispatched 3 parallel tool contracts for topic "${cleanTopic}" (resilience=${chaos.enableResilience ? "ON" : "OFF"})`;
  emit("PLANNING_DONE", nodes[0].note);

  // 2) PARALLEL TOOL WORKERS with independent Circuit Breakers
  const bWiki = new CircuitBreaker(2, 4000);
  const bHn = new CircuitBreaker(2, 4000);
  const bGh = new CircuitBreaker(2, 4000);

  nodes[1].status = "running";
  nodes[2].status = "running";
  nodes[3].status = "running";
  emit("TOOL_EXECUTION", "Launching 3 parallel tool workers (Wikipedia, HackerNews Algolia, GitHub Search)...");

  const [rWiki, rHn, rGh] = await Promise.all([
    executeResilientTool("wiki_knowledge", (a) => runWikiTool(cleanTopic, a, chaos), validateToolPayload, () => runWikiFallback(cleanTopic), bWiki, chaos),
    executeResilientTool("hn_signal", (a) => runHackerNewsTool(cleanTopic, a, chaos), validateToolPayload, () => runHackerNewsFallback(cleanTopic), bHn, chaos),
    executeResilientTool("github_ecosystem", (a) => runGitHubRepoTool(cleanTopic, a, chaos), validateToolPayload, () => runGitHubFallback(cleanTopic), bGh, chaos),
  ]);

  const workerPairs: [number, typeof rWiki][] = [
    [1, rWiki],
    [2, rHn],
    [3, rGh],
  ];

  let primarySuccesses = 0;
  let fallbackRecoveries = 0;
  let hardFailures = 0;

  for (const [idx, res] of workerPairs) {
    nodes[idx].latencyMs = res.totalMs;
    nodes[idx].events = res.events;
    nodes[idx].circuitState = res.finalCircuitState;
    nodes[idx].payload = res.data;
    if (res.ok && !res.usedFallback) {
      nodes[idx].status = "succeeded";
      nodes[idx].note = `Primary succeeded (${res.data?.items.length ?? 0} verified items)`;
      primarySuccesses += 1;
    } else if (res.ok && res.usedFallback) {
      nodes[idx].status = "degraded";
      nodes[idx].note = res.degradedReason;
      fallbackRecoveries += 1;
    } else {
      nodes[idx].status = "failed";
      nodes[idx].note = res.error;
      hardFailures += 1;
    }
  }

  emit(
    "TOOLS_COMPLETE",
    `Workers finished: ${primarySuccesses} primary OK, ${fallbackRecoveries} fallback recoveries, ${hardFailures} hard failures.`
  );

  // 3) SKEPTIC VERIFIER AGENT: Audits contract compliance, checks quorum, computes integrity score
  const tVer = performance.now();
  nodes[4].status = "running";
  emit("VERIFYING", "Skeptic Verifier auditing tool schemas, citation completeness, and minimum quorum...");

  const riskPayload = await runRiskQuantTool(cleanTopic, primarySuccesses, fallbackRecoveries);
  nodes[4].payload = riskPayload;
  nodes[4].latencyMs = Math.round(performance.now() - tVer);

  const quorumMet = primarySuccesses + fallbackRecoveries >= 2;
  let verifierVerdict = "";
  if (!quorumMet) {
    nodes[4].status = "failed";
    verifierVerdict = `QUORUM_FAILED: Only ${primarySuccesses + fallbackRecoveries}/3 evidence branches survived. Refusing to hallucinate an unverified answer!`;
    nodes[4].note = verifierVerdict;
    nodes[5].status = "failed";
    nodes[5].note = "Synthesis halted by Skeptic Verifier fail-closed guardrail.";
    emit("VERIFIER_ABORT", verifierVerdict);

    return {
      runId,
      goal,
      status: "FAILED_UNHANDLED",
      totalMs: Math.round(performance.now() - runStarted),
      primarySuccesses,
      fallbackRecoveries,
      hardFailures,
      verifierVerdict,
      synthesisMarkdown: `### Execution Halted Safely (Fail-Closed)\n\n${verifierVerdict}\n\nEnable **VeriFlow Resilience Guardrails** to observe automatic retry backoff, circuit breaking, and fallback routing recover from the exact same injected faults.`,
      nodes: cloneNodes(nodes),
      timeline,
    };
  }

  nodes[4].status = fallbackRecoveries > 0 || hardFailures > 0 ? "degraded" : "succeeded";
  verifierVerdict =
    hardFailures === 0 && fallbackRecoveries === 0
      ? "VERIFIED_STRICT: All 3 live upstream tools passed contract validation with zero faults."
      : `VERIFIED_DEGRADED_SAFE: Recovered from faults (${fallbackRecoveries} fallback routes, ${hardFailures} dropped). Minimum 2/3 evidence quorum satisfied.`;
  nodes[4].note = verifierVerdict;
  emit("VERIFIER_PASS", verifierVerdict);

  // 4) EXECUTIVE SYNTHESIZER AGENT (Optional BYOK LLM or Deterministic Citation-Grounded Brief)
  const tSyn = performance.now();
  nodes[5].status = "running";
  emit("SYNTHESIZING", byok?.apiKey ? `Synthesizing grounded brief via BYOK LLM (${byok.model})...` : "Synthesizing deterministic citation-grounded executive brief...");

  const collectedSections = [nodes[1], nodes[2], nodes[3]]
    .filter((n) => n.payload && n.payload.items.length > 0)
    .map((n) => {
      const itemsText = n.payload!.items
        .map((it) => `- **${it.title}**${it.metric ? ` (${it.metric})` : ""}: ${it.snippet}${it.url ? ` [${it.url}]` : ""}`)
        .join("\n");
      return `#### ${n.label} — ${n.payload!.source} [${n.status.toUpperCase()}]\n${itemsText}`;
    })
    .join("\n\n");

  let synthesisMarkdown = `### VeriFlow Operational Brief: ${goal}\n\n**Reliability Verdict:** ${verifierVerdict}\n\n${collectedSections}\n\n---\n*${riskPayload.items[0].title}: ${riskPayload.items[0].snippet}*`;

  if (byok?.apiKey && byok.endpoint) {
    try {
      const resp = await fetch(byok.endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${byok.apiKey}`,
        },
        body: JSON.stringify({
          model: byok.model || "openai/gpt-4o-mini",
          temperature: 0.2,
          messages: [
            {
              role: "system",
              content:
                "You are VeriFlow's Executive Synthesizer. Summarize ONLY the verified tool evidence provided below into 3 crisp bullet takeaways + 1 reliability caveat. Never invent statistics not present in the evidence.",
            },
            { role: "user", content: `Goal: ${goal}\n\nVerified Evidence:\n${collectedSections}` },
          ],
        }),
      });
      const json = await resp.json();
      const llmText = json?.choices?.[0]?.message?.content;
      if (typeof llmText === "string" && llmText.trim().length > 20) {
        synthesisMarkdown = `### VeriFlow LLM Executive Synthesis (${byok.model})\n\n${llmText}\n\n---\n### Grounded Tool Evidence\n\n${collectedSections}`;
      }
    } catch (err) {
      nodes[5].note = `BYOK LLM call failed (${String(err)}); gracefully fell back to deterministic synthesizer!`;
    }
  }

  nodes[5].status = fallbackRecoveries > 0 || hardFailures > 0 ? "degraded" : "succeeded";
  nodes[5].latencyMs = Math.round(performance.now() - tSyn);
  if (!nodes[5].note) nodes[5].note = "Grounded synthesis generated with zero unverified claims.";
  emit("COMPLETE", `Run ${runId} finished in ${Math.round(performance.now() - runStarted)}ms.`);

  return {
    runId,
    goal,
    status: fallbackRecoveries > 0 || hardFailures > 0 ? "COMPLETED_DEGRADED" : "COMPLETED",
    totalMs: Math.round(performance.now() - runStarted),
    primarySuccesses,
    fallbackRecoveries,
    hardFailures,
    verifierVerdict,
    synthesisMarkdown,
    nodes: cloneNodes(nodes),
    timeline,
  };
}

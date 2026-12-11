import React, { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Code2,
  ExternalLink,
  Flame,
  Link2,
  Play,
  Radio,
  RotateCcw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  X,
  Zap,
} from "lucide-react";
import {
  DEFAULT_POLICY,
  NODE_FAULT_CYCLE,
  NodeFaultMode,
  ResiliencePolicy,
  SabotageNodeId,
} from "./engine/resilience";
import {
  DagNodeState,
  RunFinalStatus,
  RunReport,
  WalEventType,
  WalFrame,
  buildIncidentBundle,
  buildPostMortemMarkdown,
  createInitialNodes,
  runVeriFlowDAG,
  verifyIncidentBundle,
} from "./engine/orchestrator";
import { LiveFuzzerReport, runLiveBrowserChaosShootout } from "./engine/liveFuzzer";
import { DagTopologyCanvas } from "./components/DagTopologyCanvas";
import { FlightRecorderBar } from "./components/FlightRecorderBar";
import { LatencyWaterfall } from "./components/LatencyWaterfall";
import { LiveChaosFuzzer } from "./components/LiveChaosFuzzer";
import { BenchmarkSuitePanel } from "./components/BenchmarkSuitePanel";
import { PolicyCodegenPanel } from "./components/PolicyCodegenPanel";

const PRESET_GOALS = [
  "Multi-agent orchestration reliability patterns",
  "WebAssembly edge compute sandboxing",
  "Distributed consensus circuit breakers",
];

type InspectorTab = "proof" | "benchmark" | "fuzzer" | "policy";
type ProofView = "claims" | "brief";
type AbViewMode = "resilient" | "naive";

const SABOTAGE_SET = new Set<string>(["wiki", "hn", "github", "verifier"]);

const NODE_KEY_EVENT_PRIORITY: WalEventType[] = [
  "CLAIM_QUARANTINED",
  "CIRCUIT_TRIP",
  "FALLBACK_ROUTE",
  "QUORUM_GATE",
  "RUN_COMPLETE",
  "WORKER_COMPLETE",
  "FAULT_INJECTED",
  "RETRY_BACKOFF",
  "PLAN_DISPATCH",
  "SYNTHESIS_START",
  "VERIFIER_AUDIT",
];

const CHAOS_SCENARIOS: {
  id: string;
  label: string;
  tone: "ok" | "warn" | "crimson";
  faults: Record<SabotageNodeId, NodeFaultMode>;
}[] = [
  {
    id: "clean",
    label: "Clean",
    tone: "ok",
    faults: {
      wiki: "HEALTHY",
      hn: "HEALTHY",
      github: "HEALTHY",
      verifier: "HEALTHY",
    },
  },
  {
    id: "multi_rogue",
    label: "Multi-Fault + Rogue",
    tone: "warn",
    faults: {
      wiki: "OUTAGE_TIMEOUT",
      hn: "RATE_LIMIT_429",
      github: "ROGUE_INJECTION",
      verifier: "HEALTHY",
    },
  },
  {
    id: "siege",
    label: "Red-Team Siege",
    tone: "crimson",
    faults: {
      wiki: "ROGUE_INJECTION",
      hn: "RATE_LIMIT_429",
      github: "ROGUE_INJECTION",
      verifier: "ROGUE_INJECTION",
    },
  },
];

function faultsMatch(
  a: Record<SabotageNodeId, NodeFaultMode>,
  b: Record<SabotageNodeId, NodeFaultMode>
): boolean {
  return (
    a.wiki === b.wiki &&
    a.hn === b.hn &&
    a.github === b.github &&
    a.verifier === b.verifier
  );
}

function formatHeaderStatus(running: boolean, status?: RunFinalStatus): { label: string; tone: string } {
  if (running) return { label: "EXECUTING", tone: "cyan" };
  switch (status) {
    case "COMPLETED":
      return { label: "VERIFIED", tone: "ok" };
    case "QUARANTINED_SAFE":
      return { label: "QUARANTINED SAFE", tone: "ok" };
    case "COMPLETED_DEGRADED":
      return { label: "DEGRADED SAFE", tone: "warn" };
    case "POISONED_UNVERIFIED":
      return { label: "POISON LEAKED", tone: "crimson" };
    case "FAILED_UNHANDLED":
      return { label: "FAIL-CLOSED HALT", tone: "crimson" };
    default:
      return { label: "STANDBY", tone: "" };
  }
}

function findKeyFrameIndexForNode(frames: WalFrame[], nodeId: string): number | null {
  if (frames.length === 0) return null;
  for (const evType of NODE_KEY_EVENT_PRIORITY) {
    for (let i = frames.length - 1; i >= 0; i--) {
      if (frames[i].nodeId === nodeId && frames[i].eventType === evType) {
        return i;
      }
    }
  }
  for (let i = frames.length - 1; i >= 0; i--) {
    if (frames[i].nodeId === nodeId) return i;
  }
  return null;
}

export default function App() {
  const [goal, setGoal] = useState(PRESET_GOALS[0]);
  const [policy, setPolicy] = useState<ResiliencePolicy>(DEFAULT_POLICY);

  const [running, setRunning] = useState(false);
  const [wal, setWal] = useState<WalFrame[]>([]);
  const [report, setReport] = useState<RunReport | null>(null);
  const [abCompare, setAbCompare] = useState<{ naive: RunReport; resilient: RunReport } | null>(null);
  const [abView, setAbView] = useState<AbViewMode>("resilient");

  // Flight Recorder Time-Travel State
  const [replayIdx, setReplayIdx] = useState<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [importStatus, setImportStatus] = useState<{ ok: boolean; text: string } | null>(null);

  // Inspector & Visual Focus
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<InspectorTab>("proof");
  const [proofView, setProofView] = useState<ProofView>("claims");

  // Live 24-Trial Browser Fuzzer
  const [fuzzerRunning, setFuzzerRunning] = useState(false);
  const [fuzzerReport, setFuzzerReport] = useState<LiveFuzzerReport | null>(null);

  // Active report & WAL reflect True A/B Flip Toggle when A/B Shootout is loaded
  const activeReport: RunReport | null = abCompare
    ? abView === "naive"
      ? abCompare.naive
      : abCompare.resilient
    : report;
  const activeWal: WalFrame[] = abCompare ? activeReport?.wal ?? [] : wal;

  // Deterministic Frame-by-Frame Replay Timer
  useEffect(() => {
    if (!isPlaying || activeWal.length < 2) return;
    const timer = setInterval(() => {
      setReplayIdx((prev) => {
        const cur = prev === null ? 0 : prev;
        if (cur >= activeWal.length - 1) {
          setIsPlaying(false);
          return null;
        }
        return cur + 1;
      });
    }, 500);
    return () => clearInterval(timer);
  }, [isPlaying, activeWal.length]);

  const handleCycleNodeFault = (id: SabotageNodeId) => {
    setPolicy((prev) => {
      const cur = prev.nodeFaults[id];
      const next = NODE_FAULT_CYCLE[(NODE_FAULT_CYCLE.indexOf(cur) + 1) % NODE_FAULT_CYCLE.length];
      return {
        ...prev,
        nodeFaults: { ...prev.nodeFaults, [id]: next },
      };
    });
  };

  const applyFaultPreset = (preset: Record<SabotageNodeId, NodeFaultMode>) => {
    setIsPlaying(false);
    setReplayIdx(null);
    setPolicy((prev) => ({ ...prev, nodeFaults: { ...preset } }));
  };

  const handleSwitchAbView = (next: AbViewMode) => {
    setAbView(next);
    setIsPlaying(false);
    setReplayIdx(null);
    setSelectedNodeId(null);
  };

  const handleExecuteRun = async () => {
    setRunning(true);
    setIsPlaying(false);
    setReplayIdx(null);
    setImportStatus(null);
    setAbCompare(null);
    setAbView("resilient");
    setReport(null);
    setWal([]);
    setProofView("claims");

    const res = await runVeriFlowDAG(goal, policy, (frame) => {
      setWal((prev) => [...prev, frame]);
    });
    setReport(res);
    setWal(res.wal);
    setRunning(false);
  };

  const handleAbShootout = async () => {
    setRunning(true);
    setIsPlaying(false);
    setReplayIdx(null);
    setImportStatus(null);
    setReport(null);
    setAbCompare(null);
    setAbView("resilient");
    setWal([]);
    setProofView("claims");

    // Auto-arm multi-fault + rogue poison if all nodes are currently clean
    const hasAnyFault = (["wiki", "hn", "github"] as SabotageNodeId[]).some(
      (id) => policy.nodeFaults[id] !== "HEALTHY"
    );
    const activeFaults = hasAnyFault ? policy.nodeFaults : CHAOS_SCENARIOS[1].faults;
    if (!hasAnyFault) {
      setPolicy((p) => ({ ...p, nodeFaults: { ...activeFaults } }));
    }

    const naivePolicy: ResiliencePolicy = {
      ...policy,
      nodeFaults: activeFaults,
      enableResilience: false,
      failClosedStrict: false,
    };
    const guardedPolicy: ResiliencePolicy = {
      ...policy,
      nodeFaults: activeFaults,
      enableResilience: true,
      failClosedStrict: true,
    };

    const [naiveRes, vfRes] = await Promise.all([
      runVeriFlowDAG(goal, naivePolicy, () => {}),
      runVeriFlowDAG(goal, guardedPolicy, (frame) => {
        setWal((prev) => [...prev, frame]);
      }),
    ]);

    setAbCompare({ naive: naiveRes, resilient: vfRes });
    setAbView("resilient");
    setReport(vfRes);
    setWal(vfRes.wal);
    setRunning(false);
  };

  const handleStartLiveFuzzer = async () => {
    setActiveTab("fuzzer");
    setFuzzerRunning(true);
    await runLiveBrowserChaosShootout(policy, (prog) => {
      setFuzzerReport(prog);
    });
    setFuzzerRunning(false);
  };

  const handleTogglePlay = () => {
    if (activeWal.length < 2) return;
    if (isPlaying) {
      setIsPlaying(false);
      return;
    }
    if (replayIdx === null || replayIdx >= activeWal.length - 1) {
      setReplayIdx(0);
    }
    setIsPlaying(true);
  };

  const handleJumpToNodeFrame = (nodeId: string) => {
    setSelectedNodeId(nodeId);
    const idx = findKeyFrameIndexForNode(activeWal, nodeId);
    if (idx !== null) {
      setIsPlaying(false);
      setReplayIdx(idx === activeWal.length - 1 ? null : idx);
    }
  };

  const handleExportBundle = () => {
    if (!activeReport) return;
    const bundle = buildIncidentBundle(activeReport);
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${activeReport.runId}.veriflow-trace.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportPostMortem = () => {
    if (!activeReport) return;
    const md = buildPostMortemMarkdown(activeReport);
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${activeReport.runId}.post-mortem.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportBundleFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const check = verifyIncidentBundle(parsed);
      if (!check.valid || !check.bundle) {
        setImportStatus({ ok: false, text: check.error || "Invalid trace bundle" });
        return;
      }
      const loaded = check.bundle.report;
      setIsPlaying(false);
      setGoal(loaded.goal);
      setPolicy(loaded.policy);
      setReport(loaded);
      setWal(loaded.wal);
      setAbCompare(null);
      setAbView("resilient");
      setReplayIdx(0);
      setActiveTab("proof");
      setImportStatus({
        ok: true,
        text: `CHAIN VERIFIED · ${check.verifiedFrames ?? loaded.wal.length} FRAMES`,
      });
    } catch {
      setImportStatus({ ok: false, text: "Invalid JSON trace file" });
    }
  };

  // Compute active deterministic snapshot (live head OR scrubbed WAL frame)
  const isReplaying = replayIdx !== null && activeWal.length > 0 && replayIdx < activeWal.length - 1;
  const activeFrame: WalFrame | null =
    activeWal.length > 0
      ? replayIdx !== null && activeWal[replayIdx]
        ? activeWal[replayIdx]
        : activeWal[activeWal.length - 1]
      : null;

  const isViewingNaiveAb = Boolean(abCompare && abView === "naive");
  const effectivePolicy = activeReport ? activeReport.policy : policy;

  // Keep armed fault pills live on DAG whenever not actively replaying or inspecting Naive A/B snapshot
  const displayedNodes: DagNodeState[] = activeFrame
    ? activeFrame.nodes.map((n) =>
        !isReplaying && !isViewingNaiveAb && SABOTAGE_SET.has(n.id)
          ? { ...n, faultMode: policy.nodeFaults[n.id as SabotageNodeId] }
          : n
      )
    : createInitialNodes(policy);

  const displayedClaims = activeFrame ? activeFrame.claims : [];
  const displayedMetrics = activeFrame
    ? activeFrame.metrics
    : {
        primarySuccesses: 0,
        fallbackRecoveries: 0,
        hardFailures: 0,
        quarantinedClaims: 0,
        verifiedClaims: 0,
        leakedPoisonClaims: 0,
        openCircuits: 0,
      };
  const displayedElapsedMs = activeFrame ? activeFrame.elapsedMs : 0;

  // SLA Budget Utilization computation for Waterfall header
  const workerNodes = displayedNodes.filter((n) => n.agentRole === "ToolWorker");
  const peakWorkerMs = workerNodes.reduce((max, n) => Math.max(max, n.latencyMs), 0);
  const slaBudgetMs = Math.max(1, effectivePolicy.timeoutMs);
  const slaUtilPct = peakWorkerMs > 0 ? Math.round((peakWorkerMs / slaBudgetMs) * 100) : 0;
  const slaBarTone =
    slaUtilPct === 0
      ? "var(--ink-dim)"
      : slaUtilPct > 100
        ? "var(--crimson)"
        : slaUtilPct >= 75
          ? "var(--amber)"
          : "var(--emerald)";

  const headerStatus = formatHeaderStatus(running, activeReport?.status);
  const presetIndex = PRESET_GOALS.indexOf(goal);

  return (
    <div>
      {/* ====================================================================
          SLEEK SINGLE-ROW FLIGHT DECK HEADER (54px)
          ==================================================================== */}
      <header className="flight-deck">
        {/* Left: Brand Wordmark + Live Status Pill */}
        <div className="brand-lockup">
          <div className="brand-mark">VF</div>
          <span className="brand-wordmark">VeriFlow</span>
          <span className={`badge ${headerStatus.tone}`}>
            <Radio size={10} />
            {headerStatus.label}
          </span>
        </div>

        {/* Center: Minimalist Inline Mission Selector + 3 Clean Chaos Scenario Pills */}
        <div className="deck-center">
          <div className="mission-pill">
            <select
              className="mission-preset-select"
              aria-label="Mission preset"
              value={presetIndex >= 0 ? String(presetIndex) : "custom"}
              onChange={(e) => {
                const idx = Number(e.target.value);
                if (!Number.isNaN(idx) && PRESET_GOALS[idx]) {
                  setGoal(PRESET_GOALS[idx]);
                }
              }}
            >
              <option value="0">M1 ▾</option>
              <option value="1">M2 ▾</option>
              <option value="2">M3 ▾</option>
              {presetIndex < 0 && <option value="custom">CUSTOM</option>}
            </select>
            <input
              type="text"
              className="mission-input"
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              placeholder="Enter live research objective…"
              aria-label="Mission objective"
            />
          </div>

          <div className="deck-divider" />

          <div className="scenario-seg" role="group" aria-label="Chaos scenario presets">
            {CHAOS_SCENARIOS.map((sc) => {
              const active = faultsMatch(policy.nodeFaults, sc.faults);
              return (
                <button
                  key={sc.id}
                  className={`scenario-pill ${active ? `active-${sc.tone}` : ""}`}
                  onClick={() => applyFaultPreset(sc.faults)}
                >
                  {sc.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: TWO High-Contrast Primary Actions ONLY */}
        <div className="deck-actions">
          <button
            className="btn btn-primary"
            disabled={running || !goal.trim()}
            onClick={handleExecuteRun}
          >
            <Play size={13} fill="currentColor" />
            {running ? "Running…" : "Run Live DAG"}
          </button>
          <button
            className="btn btn-amber"
            disabled={running || !goal.trim()}
            onClick={handleAbShootout}
          >
            <Zap size={13} fill="currentColor" />
            A/B Shootout
          </button>
        </div>
      </header>

      {/* ====================================================================
          COMMANDING 2-COLUMN CINEMA CONTROL PLANE (62% / 38%)
          ==================================================================== */}
      <div className="control-plane">
        {/* LEFT / MAIN STAGE (62%): Visual Execution First */}
        <main className="stage-col">
          {/* Compact Live A/B Verdict Banner + True A/B Flight Recorder Flip Toggle */}
          {abCompare && (
            <div className="ab-banner-wrap">
              <div className="ab-flip-bar">
                <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <span className="mono" style={{ fontSize: 10, fontWeight: 700, color: "var(--ink-muted)", letterSpacing: "0.07em" }}>
                    VIEWING IN FLIGHT RECORDER:
                  </span>
                  <div className="ab-flip-seg" role="tablist" aria-label="A/B Flight Recorder timeline switcher">
                    <button
                      role="tab"
                      aria-selected={abView === "resilient"}
                      className={`ab-flip-btn ${abView === "resilient" ? "active-good" : ""}`}
                      onClick={() => handleSwitchAbView("resilient")}
                    >
                      Run B (VeriFlow)
                    </button>
                    <button
                      role="tab"
                      aria-selected={abView === "naive"}
                      className={`ab-flip-btn ${abView === "naive" ? "active-bad" : ""}`}
                      onClick={() => handleSwitchAbView("naive")}
                    >
                      Run A (Naive)
                    </button>
                  </div>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span className="mono" style={{ fontSize: 10, color: "var(--ink-dim)" }}>
                    Scrub both timelines frame-by-frame across DAG, Waterfall &amp; Proof
                  </span>
                  <button
                    onClick={() => {
                      setAbCompare(null);
                      setAbView("resilient");
                      setReplayIdx(null);
                      setIsPlaying(false);
                    }}
                    title="Dismiss A/B banner"
                    style={{
                      background: "transparent",
                      border: "none",
                      color: "var(--ink-dim)",
                      cursor: "pointer",
                      padding: 2,
                      display: "grid",
                      placeItems: "center",
                    }}
                  >
                    <X size={13} />
                  </button>
                </div>
              </div>

              <div className="ab-banner">
                <div
                  className={`ab-card bad clickable ${abView === "naive" ? "selected-bad" : ""}`}
                  onClick={() => handleSwitchAbView("naive")}
                  title="Click to inspect Run A (Naive) in Flight Recorder"
                >
                  <div className="ab-kicker" style={{ color: "var(--crimson-hi)" }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                      A // NAIVE UNPROTECTED AGENT
                      {abView === "naive" && (
                        <span className="badge crimson" style={{ padding: "1px 6px", fontSize: 9 }}>
                          VIEWING
                        </span>
                      )}
                    </span>
                    <span className="mono">
                      {abCompare.naive.totalMs}ms · {abCompare.naive.wal.length}f
                    </span>
                  </div>
                  <div className="ab-headline" style={{ color: "var(--crimson)" }}>
                    {abCompare.naive.leakedPoisonClaims > 0
                      ? `FAILED · ${abCompare.naive.leakedPoisonClaims} POISON LEAKED`
                      : `${abCompare.naive.status.replace(/_/g, " ")} · ${abCompare.naive.hardFailures} CRASHES`}
                  </div>
                  <div className="ab-detail">{abCompare.naive.verifierVerdict}</div>
                </div>

                <div
                  className={`ab-card good clickable ${abView === "resilient" ? "selected-good" : ""}`}
                  onClick={() => handleSwitchAbView("resilient")}
                  title="Click to inspect Run B (VeriFlow) in Flight Recorder"
                >
                  <div className="ab-kicker" style={{ color: "var(--emerald-hi)" }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                      B // VERIFLOW GUARDED RUNTIME
                      {abView === "resilient" && (
                        <span className="badge ok" style={{ padding: "1px 6px", fontSize: 9 }}>
                          VIEWING
                        </span>
                      )}
                    </span>
                    <span className="mono">
                      {abCompare.resilient.totalMs}ms · {abCompare.resilient.wal.length}f
                    </span>
                  </div>
                  <div className="ab-headline" style={{ color: "var(--emerald-hi)" }}>
                    {abCompare.resilient.quarantinedClaims > 0
                      ? `COMPLETED SAFE · ${abCompare.resilient.quarantinedClaims} QUARANTINED`
                      : `COMPLETED SAFE · ${abCompare.resilient.primarySuccesses}P / ${abCompare.resilient.fallbackRecoveries}FB`}
                  </div>
                  <div className="ab-detail">{abCompare.resilient.verifierVerdict}</div>
                </div>
              </div>
            </div>
          )}

          {/* Unified Interactive DAG Topology + Docked Black-Box Flight Recorder */}
          <section className="panel">
            <div className="panel-head">
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <h2 className="panel-title">
                  <Shield size={13} color="var(--cyan)" />
                  Live Execution Topology
                </h2>
                {abCompare && (
                  <span className={`badge ${abView === "naive" ? "crimson" : "ok"}`}>
                    {abView === "naive" ? "RUN A · NAIVE" : "RUN B · VERIFLOW"}
                  </span>
                )}
                {(!effectivePolicy.enableResilience || !effectivePolicy.failClosedStrict) && (
                  <span className="badge crimson">
                    <AlertTriangle size={10} />
                    {!effectivePolicy.enableResilience ? "GUARDRAILS OFF" : "FAIL-CLOSED OFF"}
                  </span>
                )}
              </div>

              <div className="telemetry-strip">
                <span className="telemetry-metric">
                  CLK <strong>{displayedElapsedMs}ms</strong>
                </span>
                <span className="telemetry-metric">
                  BRANCH{" "}
                  <strong style={{ color: "var(--emerald-hi)" }}>
                    {displayedMetrics.primarySuccesses}P/{displayedMetrics.fallbackRecoveries}FB
                  </strong>
                </span>
                <span className="telemetry-metric">
                  QUAR{" "}
                  <strong
                    style={{
                      color:
                        displayedMetrics.quarantinedClaims > 0
                          ? "var(--crimson-hi)"
                          : displayedMetrics.leakedPoisonClaims > 0
                            ? "var(--crimson)"
                            : "var(--ink-muted)",
                    }}
                  >
                    {displayedMetrics.quarantinedClaims}
                  </strong>
                </span>
                <span className="telemetry-metric">
                  CB OPEN{" "}
                  <strong style={{ color: displayedMetrics.openCircuits > 0 ? "var(--amber-hi)" : "var(--ink-muted)" }}>
                    {displayedMetrics.openCircuits}/3
                  </strong>
                </span>
                {isReplaying && (
                  <button
                    className="btn btn-sm btn-cyan"
                    onClick={() => {
                      setIsPlaying(false);
                      setReplayIdx(null);
                    }}
                  >
                    <RotateCcw size={11} /> Live Head
                  </button>
                )}
              </div>
            </div>

            <DagTopologyCanvas
              nodes={displayedNodes}
              nodeFaults={policy.nodeFaults}
              selectedNodeId={selectedNodeId}
              isReplaying={isReplaying || isViewingNaiveAb}
              onSelectNode={setSelectedNodeId}
              onCycleNodeFault={handleCycleNodeFault}
            />

            <FlightRecorderBar
              wal={activeWal}
              activeIdx={replayIdx}
              isPlaying={isPlaying}
              walChainRoot={activeReport?.walChainRoot}
              traceSignature={activeReport?.traceSignatureSha256}
              importStatus={importStatus}
              onSeek={(idx) => {
                setIsPlaying(false);
                setReplayIdx(idx);
              }}
              onTogglePlay={handleTogglePlay}
              onExportBundle={handleExportBundle}
              onExportPostMortem={handleExportPostMortem}
              onImportBundleFile={handleImportBundleFile}
            />
          </section>

          {/* Clean OpenTelemetry Span Waterfall + Inline SLA Budget Utilization Bar */}
          <section className="panel">
            <div className="panel-head" style={{ flexWrap: "wrap" }}>
              <h2 className="panel-title">
                <Activity size={13} color="var(--emerald)" />
                OpenTelemetry Span Waterfall
                {isReplaying && (
                  <span className="badge cyan" style={{ marginLeft: 4 }}>
                    Frame #{(replayIdx ?? 0) + 1}
                  </span>
                )}
              </h2>

              <div className="sla-budget-wrap">
                <span className="mono" style={{ fontSize: 10.5, color: "var(--ink-dim)" }}>
                  SLA BUDGET
                </span>
                <div
                  className="sla-budget-track"
                  title={`Peak worker span ${peakWorkerMs}ms vs per-tool SLA timeout ${slaBudgetMs}ms (${slaUtilPct}%)`}
                >
                  <div
                    className="sla-budget-fill"
                    style={{
                      width: `${Math.min(100, peakWorkerMs > 0 ? Math.max(4, slaUtilPct) : 0)}%`,
                      background: slaBarTone,
                    }}
                  />
                </div>
                <span
                  className="mono"
                  style={{
                    fontSize: 10.5,
                    fontWeight: 700,
                    color: peakWorkerMs > 0 ? slaBarTone : "var(--ink-dim)",
                  }}
                >
                  {peakWorkerMs > 0 ? `${peakWorkerMs}/${slaBudgetMs}ms (${slaUtilPct}%)` : `0/${slaBudgetMs}ms`}
                </span>
                <span className="mono" style={{ fontSize: 10.5, color: "var(--ink-dim)" }}>
                  · E2E {displayedElapsedMs > 0 ? `${displayedElapsedMs}ms` : "READY"}
                </span>
              </div>
            </div>
            <div className="panel-body" style={{ padding: "12px 16px 14px" }}>
              <LatencyWaterfall
                nodes={displayedNodes}
                totalMs={activeFrame?.elapsedMs || activeReport?.totalMs || 500}
                selectedNodeId={selectedNodeId}
                onSelectNode={setSelectedNodeId}
                onJumpToNodeFrame={handleJumpToNodeFrame}
              />
            </div>
          </section>
        </main>

        {/* RIGHT PANEL (38%): Clean 4-Tab Engineering Inspector */}
        <aside className="inspector-col">
          <section className="panel inspector-shell">
            <div className="tab-bar" role="tablist">
              <button
                role="tab"
                aria-selected={activeTab === "proof"}
                className={`tab-btn ${activeTab === "proof" ? "active" : ""}`}
                onClick={() => setActiveTab("proof")}
              >
                <ShieldCheck size={13} /> Proof &amp; WAL
              </button>
              <button
                role="tab"
                aria-selected={activeTab === "benchmark"}
                className={`tab-btn ${activeTab === "benchmark" ? "active" : ""}`}
                onClick={() => setActiveTab("benchmark")}
              >
                <BarChart3 size={13} /> 300-Trial Bench
              </button>
              <button
                role="tab"
                aria-selected={activeTab === "fuzzer"}
                className={`tab-btn ${activeTab === "fuzzer" ? "active" : ""}`}
                onClick={() => setActiveTab("fuzzer")}
              >
                <Flame size={13} /> Live Fuzzer
              </button>
              <button
                role="tab"
                aria-selected={activeTab === "policy"}
                className={`tab-btn ${activeTab === "policy" ? "active" : ""}`}
                onClick={() => setActiveTab("policy")}
              >
                <Code2 size={13} /> Policy (.ts)
              </button>
            </div>

            <div className="inspector-body">
              {/* TAB 1: PROOF & WAL */}
              {activeTab === "proof" && (
                <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
                  {/* SkepticVerifier SHA-256 Provenance & Quarantine Section */}
                  <div>
                    <div className="section-head" style={{ flexWrap: "wrap" }}>
                      <span className="section-label">
                        <ShieldCheck size={13} color="var(--emerald)" />
                        SkepticVerifier Proof
                      </span>
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <span className="badge ok">
                          {displayedMetrics.verifiedClaims} Verified
                        </span>
                        {displayedMetrics.quarantinedClaims > 0 && (
                          <span className="badge crimson">
                            <ShieldAlert size={10} /> {displayedMetrics.quarantinedClaims} Quarantined
                          </span>
                        )}
                        {displayedMetrics.leakedPoisonClaims > 0 && (
                          <span className="badge crimson">
                            <AlertTriangle size={10} /> {displayedMetrics.leakedPoisonClaims} Leaked
                          </span>
                        )}
                        {activeReport && (
                          <div className="sub-seg">
                            <button
                              className={`sub-seg-btn ${proofView === "claims" ? "active" : ""}`}
                              onClick={() => setProofView("claims")}
                            >
                              Claims
                            </button>
                            <button
                              className={`sub-seg-btn ${proofView === "brief" ? "active" : ""}`}
                              onClick={() => setProofView("brief")}
                            >
                              Brief
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Grounded Verdict Summary Banner */}
                    {activeReport && (
                      <div
                        style={{
                          padding: "10px 12px",
                          borderRadius: 7,
                          marginBottom: 10,
                          border:
                            activeReport.status === "POISONED_UNVERIFIED" ||
                            activeReport.status === "FAILED_UNHANDLED"
                              ? "1px solid var(--crimson-bd)"
                              : "1px solid var(--emerald-bd)",
                          background:
                            activeReport.status === "POISONED_UNVERIFIED" ||
                            activeReport.status === "FAILED_UNHANDLED"
                              ? "rgba(239, 68, 68, 0.08)"
                              : "rgba(16, 185, 129, 0.07)",
                          fontSize: 12,
                          color: "var(--ink)",
                          lineHeight: 1.45,
                        }}
                      >
                        {activeReport.verifierVerdict}
                      </div>
                    )}

                    {proofView === "brief" && activeReport ? (
                      <div className="synthesis-box">{activeReport.synthesisMarkdown}</div>
                    ) : displayedClaims.length === 0 ? (
                      <div className="empty-hero">
                        <div className="display" style={{ fontSize: 14, fontWeight: 700, color: "var(--ink)" }}>
                          Zero-Key Live Verification Ready
                        </div>
                        <div style={{ fontSize: 12.5, color: "var(--ink-muted)", lineHeight: 1.5 }}>
                          Click any DAG node on the left to arm faults (<span className="mono" style={{ color: "var(--amber-hi)" }}>429</span>,{" "}
                          <span className="mono" style={{ color: "var(--crimson-hi)" }}>OUTAGE</span>,{" "}
                          <span className="mono" style={{ color: "var(--crimson-hi)" }}>ROGUE</span>), then press{" "}
                          <strong style={{ color: "var(--emerald-hi)" }}>Run Live DAG</strong> or{" "}
                          <strong style={{ color: "var(--amber-hi)" }}>A/B Shootout</strong> to audit real Wikipedia, Hacker News, and GitHub claims with SHA-256 provenance proofs.
                        </div>
                      </div>
                    ) : (
                      <div className="claim-list">
                        {displayedClaims.map((claim) => {
                          const isQ = claim.verdict === "QUARANTINED";
                          const isLeak = claim.verdict === "LEAKED_UNVERIFIED";
                          const isFb = claim.verdict === "FALLBACK_VERIFIED";
                          const cardClass = isQ
                            ? "quarantined"
                            : isLeak
                              ? "leaked"
                              : isFb
                                ? "fallback"
                                : "verified";

                          return (
                            <div key={claim.claimId} className={`claim-card ${cardClass}`}>
                              <div
                                style={{
                                  display: "flex",
                                  justifyContent: "space-between",
                                  alignItems: "center",
                                  gap: 8,
                                  flexWrap: "wrap",
                                }}
                              >
                                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                                  <span
                                    className={`badge ${
                                      isQ || isLeak ? "crimson" : isFb ? "warn" : "ok"
                                    }`}
                                  >
                                    {isQ || isLeak ? <ShieldAlert size={10} /> : <CheckCircle2 size={10} />}
                                    {claim.verdict.replace(/_/g, " ")}
                                    {claim.threatClass ? ` · ${claim.threatClass}` : ""}
                                  </span>
                                  <span className="mono" style={{ fontSize: 10.5, color: "var(--ink-muted)" }}>
                                    {claim.workerLabel}
                                  </span>
                                </div>

                                <span
                                  className="hash-chip"
                                  title={`RFC 6234 SHA-256: ${claim.sha256}`}
                                >
                                  sha256:{claim.sha256.slice(0, 12)}
                                </span>
                              </div>

                              <div className="claim-title">
                                {claim.url && !isQ && !isLeak && !claim.url.includes("veriflow.local") ? (
                                  <a
                                    href={claim.url}
                                    target="_blank"
                                    rel="noreferrer"
                                    style={{
                                      color: "var(--ink)",
                                      textDecoration: "none",
                                      display: "inline-flex",
                                      alignItems: "center",
                                      gap: 5,
                                    }}
                                  >
                                    {claim.title}
                                    <ExternalLink size={11} color="var(--cyan)" style={{ flexShrink: 0 }} />
                                  </a>
                                ) : (
                                  claim.title
                                )}
                              </div>

                              <div
                                className="claim-reason"
                                style={{ color: isQ || isLeak ? "var(--crimson-hi)" : "var(--ink-muted)" }}
                              >
                                {claim.reason}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Clickable Cryptographically Hash-Chained WAL Event Timeline */}
                  <div style={{ paddingTop: 14, borderTop: "1px solid var(--border)" }}>
                    <div className="section-head" style={{ flexWrap: "wrap" }}>
                      <span className="section-label">
                        <Activity size={13} color="var(--cyan)" />
                        Hash-Chained WAL ({activeWal.length})
                      </span>
                      {activeReport?.walChainRoot ? (
                        <span
                          className="hash-chip"
                          style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
                          title={`Cryptographic WAL Chain Root: ${activeReport.walChainRoot}`}
                        >
                          <Link2 size={10} />
                          root:{activeReport.walChainRoot.slice(0, 10)}
                        </span>
                      ) : (
                        <span className="mono" style={{ fontSize: 10, color: "var(--ink-dim)" }}>
                          CLICK ROW TO TIME-TRAVEL
                        </span>
                      )}
                    </div>

                    {activeWal.length === 0 ? (
                      <div
                        className="mono"
                        style={{
                          fontSize: 11,
                          color: "var(--ink-dim)",
                          padding: "12px 14px",
                          background: "var(--surface-inset)",
                          border: "1px solid var(--border)",
                          borderRadius: 7,
                        }}
                      >
                        WAL idle. Execute a run or import a signed .veriflow-trace.json bundle.
                      </div>
                    ) : (
                      <div className="wal-stream">
                        {activeWal.map((frame, idx) => {
                          const isCurrent =
                            replayIdx !== null ? replayIdx === idx : idx === activeWal.length - 1;
                          return (
                            <div
                              key={`${activeReport?.runId ?? "live"}-${frame.seq}`}
                              className={`wal-row sev-${frame.severity} ${isCurrent ? "active" : ""}`}
                              onClick={() => {
                                setIsPlaying(false);
                                setReplayIdx(idx === activeWal.length - 1 ? null : idx);
                                if (frame.nodeId) setSelectedNodeId(frame.nodeId);
                              }}
                            >
                              <span style={{ color: "var(--ink-dim)" }}>
                                #{String(frame.seq).padStart(2, "0")}
                              </span>
                              <span style={{ color: "var(--cyan)" }}>+{frame.elapsedMs}ms</span>
                              <div style={{ minWidth: 0 }}>
                                <div
                                  style={{
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "space-between",
                                    gap: 6,
                                  }}
                                >
                                  <span style={{ fontWeight: 700, color: "var(--ink)", fontSize: 10 }}>
                                    {frame.eventType}
                                  </span>
                                  <span
                                    style={{ fontSize: 9.2, color: "var(--ink-dim)" }}
                                    title={`prev:${frame.prevFrameSha256.slice(0, 12)} -> hash:${frame.frameSha256}`}
                                  >
                                    #{frame.frameSha256.slice(0, 8)}
                                  </span>
                                </div>
                                <div
                                  style={{
                                    color: "var(--ink-muted)",
                                    fontSize: 10.5,
                                    marginTop: 1,
                                    wordBreak: "break-word",
                                  }}
                                >
                                  {frame.message}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 2: 300-TRIAL MEASURED BENCHMARK */}
              {activeTab === "benchmark" && <BenchmarkSuitePanel />}

              {/* TAB 3: LIVE 24-TRIAL BROWSER FUZZER */}
              {activeTab === "fuzzer" && (
                <LiveChaosFuzzer
                  report={fuzzerReport}
                  running={fuzzerRunning}
                  onStartShootout={handleStartLiveFuzzer}
                />
              )}

              {/* TAB 4: POLICY CONTROLS, LIVE CODEGEN (.ts / .yml) & PAYLOAD AUDITOR */}
              {activeTab === "policy" && (
                <PolicyCodegenPanel policy={policy} onChangePolicy={setPolicy} />
              )}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}

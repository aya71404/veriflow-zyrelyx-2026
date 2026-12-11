import React, { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Code2,
  Cpu,
  Flame,
  KeyRound,
  Play,
  Radio,
  RotateCcw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  X,
} from "lucide-react";
import {
  DEFAULT_POLICY,
  NODE_FAULT_CYCLE,
  NODE_FAULT_META,
  NodeFaultMode,
  ResiliencePolicy,
  SabotageNodeId,
} from "./engine/resilience";
import {
  ByokConfig,
  ByokProvider,
  DagNodeState,
  RunReport,
  WalFrame,
  buildIncidentBundle,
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

type ConsoleTab = "telemetry" | "fuzzer" | "benchmark" | "codegen";

const SABOTAGE_SET = new Set<string>(["wiki", "hn", "github", "verifier"]);

const BYOK_DEFAULTS: Record<ByokProvider, { endpoint: string; model: string }> = {
  openrouter: {
    endpoint: "https://openrouter.ai/api/v1/chat/completions",
    model: "openai/gpt-4o-mini",
  },
  openai: {
    endpoint: "https://api.openai.com/v1/chat/completions",
    model: "gpt-4o-mini",
  },
  gemini: {
    endpoint: "https://generativelanguage.googleapis.com/v1beta/models",
    model: "gemini-2.5-flash",
  },
};

export default function App() {
  const [goal, setGoal] = useState(PRESET_GOALS[0]);
  const [policy, setPolicy] = useState<ResiliencePolicy>(DEFAULT_POLICY);

  const [running, setRunning] = useState(false);
  const [wal, setWal] = useState<WalFrame[]>([]);
  const [report, setReport] = useState<RunReport | null>(null);
  const [abCompare, setAbCompare] = useState<{ naive: RunReport; resilient: RunReport } | null>(null);

  // Flight Recorder Time-Travel State
  const [replayIdx, setReplayIdx] = useState<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [importStatus, setImportStatus] = useState<{ ok: boolean; text: string } | null>(null);

  // UI Navigation & Inspector
  const [selectedNodeId, setSelectedNodeId] = useState<string>("github");
  const [activeTab, setActiveTab] = useState<ConsoleTab>("telemetry");

  // Live 24-Trial Browser Fuzzer
  const [fuzzerRunning, setFuzzerRunning] = useState(false);
  const [fuzzerReport, setFuzzerReport] = useState<LiveFuzzerReport | null>(null);

  // Optional BYOK Drawer
  const [showByok, setShowByok] = useState(false);
  const [byokProvider, setByokProvider] = useState<ByokProvider>("openrouter");
  const [byokEndpoint, setByokEndpoint] = useState(BYOK_DEFAULTS.openrouter.endpoint);
  const [byokModel, setByokModel] = useState(BYOK_DEFAULTS.openrouter.model);
  const [byokApiKey, setByokApiKey] = useState("");

  // Deterministic Frame-by-Frame Replay Timer
  useEffect(() => {
    if (!isPlaying || wal.length < 2) return;
    const timer = setInterval(() => {
      setReplayIdx((prev) => {
        const cur = prev === null ? 0 : prev;
        if (cur >= wal.length - 1) {
          setIsPlaying(false);
          return null;
        }
        return cur + 1;
      });
    }, 520);
    return () => clearInterval(timer);
  }, [isPlaying, wal.length]);

  const buildByok = (): ByokConfig | null =>
    byokApiKey.trim()
      ? {
          provider: byokProvider,
          endpoint: byokEndpoint.trim(),
          model: byokModel.trim(),
          apiKey: byokApiKey.trim(),
        }
      : null;

  const setNodeFault = (id: SabotageNodeId, mode: NodeFaultMode) => {
    setPolicy((prev) => ({
      ...prev,
      nodeFaults: { ...prev.nodeFaults, [id]: mode },
    }));
  };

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
    setPolicy((prev) => ({ ...prev, nodeFaults: preset }));
  };

  const handleExecuteRun = async () => {
    setRunning(true);
    setIsPlaying(false);
    setReplayIdx(null);
    setImportStatus(null);
    setAbCompare(null);
    setReport(null);
    setWal([]);

    const res = await runVeriFlowDAG(goal, policy, buildByok(), (frame) => {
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
    setWal([]);

    // Ensure at least some faults are armed if operator cleared all to HEALTHY
    const hasAnyFault = (["wiki", "hn", "github"] as SabotageNodeId[]).some(
      (id) => policy.nodeFaults[id] !== "HEALTHY"
    );
    const activeFaults = hasAnyFault
      ? policy.nodeFaults
      : {
          wiki: "OUTAGE_TIMEOUT" as NodeFaultMode,
          hn: "RATE_LIMIT_429" as NodeFaultMode,
          github: "ROGUE_INJECTION" as NodeFaultMode,
          verifier: "HEALTHY" as NodeFaultMode,
        };
    if (!hasAnyFault) {
      setPolicy((p) => ({ ...p, nodeFaults: activeFaults }));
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
      runVeriFlowDAG(goal, naivePolicy, null, () => {}),
      runVeriFlowDAG(goal, guardedPolicy, buildByok(), (frame) => {
        setWal((prev) => [...prev, frame]);
      }),
    ]);

    setAbCompare({ naive: naiveRes, resilient: vfRes });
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
    if (wal.length < 2) return;
    if (isPlaying) {
      setIsPlaying(false);
      return;
    }
    if (replayIdx === null || replayIdx >= wal.length - 1) {
      setReplayIdx(0);
    }
    setIsPlaying(true);
  };

  const handleExportBundle = () => {
    if (!report) return;
    const bundle = buildIncidentBundle(report);
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${report.runId}.veriflow-trace.json`;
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
      setReplayIdx(0);
      setImportStatus({
        ok: true,
        text: `SHA-256 VERIFIED · LOADED ${loaded.wal.length} FRAMES`,
      });
    } catch {
      setImportStatus({ ok: false, text: "Failed to parse JSON trace file" });
    }
  };

  // Compute active deterministic snapshot (live head OR scrubbed WAL frame!)
  const isReplaying = replayIdx !== null && wal.length > 0 && replayIdx < wal.length - 1;
  const activeFrame: WalFrame | null =
    wal.length > 0
      ? replayIdx !== null && wal[replayIdx]
        ? wal[replayIdx]
        : wal[wal.length - 1]
      : null;

  // Before any run starts, sync standby DAG nodes live with current policy.nodeFaults!
  const displayedNodes: DagNodeState[] = activeFrame
    ? activeFrame.nodes.map((n) =>
        !isReplaying && SABOTAGE_SET.has(n.id)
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
  const inspectedNode = displayedNodes.find((n) => n.id === selectedNodeId) || displayedNodes[3];
  const inspectedNodeClaims = displayedClaims.filter((c) => c.workerId === inspectedNode?.id);

  const statusTone =
    running
      ? "cyan"
      : report?.status === "FAILED_UNHANDLED" || report?.status === "POISONED_UNVERIFIED"
        ? "crimson"
        : report?.status === "QUARANTINED_SAFE" || report?.status === "COMPLETED_DEGRADED"
          ? "warn"
          : report?.status === "COMPLETED"
            ? "ok"
            : "";

  return (
    <div>
      {/* TOP FLIGHT-DECK HEADER BAR */}
      <header className="flight-deck">
        <div className="brand-lockup">
          <div className="brand-mark">VF</div>
          <div style={{ minWidth: 0 }}>
            <div className="brand-title">
              VeriFlow
              <span className={`badge ${statusTone}`}>
                <Radio size={9} />
                {running ? "EXECUTING" : report ? report.status : "STANDBY"}
              </span>
            </div>
            <div className="brand-sub">
              AGENT RELIABILITY CONTROL PLANE · EVENT-SOURCED FLIGHT RECORDER
            </div>
          </div>
        </div>

        {/* Precision Tabular Telemetry Annunciators */}
        <div className="deck-telemetry">
          <div className="deck-stat">
            <span className="deck-stat-label">Clock</span>
            <span className="deck-stat-val">
              {displayedElapsedMs > 0 ? `${displayedElapsedMs}ms` : "0ms"}
            </span>
          </div>
          <div className="deck-stat">
            <span className="deck-stat-label">Branches</span>
            <span className="deck-stat-val" style={{ color: "var(--emerald)" }}>
              {displayedMetrics.primarySuccesses}P/{displayedMetrics.fallbackRecoveries}FB
            </span>
          </div>
          <div className="deck-stat">
            <span className="deck-stat-label">Quarantined</span>
            <span
              className="deck-stat-val"
              style={{
                color:
                  displayedMetrics.quarantinedClaims > 0
                    ? "#FCA5A5"
                    : displayedMetrics.leakedPoisonClaims > 0
                      ? "var(--crimson)"
                      : "var(--ink-muted)",
              }}
            >
              {displayedMetrics.quarantinedClaims}
              {displayedMetrics.leakedPoisonClaims > 0 ? ` (${displayedMetrics.leakedPoisonClaims} LEAK!)` : ""}
            </span>
          </div>
          <div className="deck-stat">
            <span className="deck-stat-label">CB Open</span>
            <span
              className="deck-stat-val"
              style={{ color: displayedMetrics.openCircuits > 0 ? "var(--amber)" : "var(--ink-muted)" }}
            >
              {displayedMetrics.openCircuits}/3
            </span>
          </div>
          <div className="deck-stat">
            <span className="deck-stat-label">WAL Seq</span>
            <span className="deck-stat-val" style={{ color: "var(--cyan)" }}>
              {wal.length}
            </span>
          </div>
        </div>

        <div className="deck-actions">
          <button className="btn btn-primary" disabled={running || !goal.trim()} onClick={handleExecuteRun}>
            <Play size={12} /> {running ? "Running..." : "Execute DAG"}
          </button>
          <button className="btn btn-amber" disabled={running || !goal.trim()} onClick={handleAbShootout}>
            <Flame size={12} /> A/B Shootout
          </button>
          <button
            className={`btn ${byokApiKey ? "btn-cyan" : ""}`}
            onClick={() => setShowByok(true)}
            title="Configure optional browser-only OpenAI / OpenRouter / Gemini key"
          >
            <KeyRound size={12} /> {byokApiKey ? `BYOK:${byokProvider.toUpperCase()}` : "BYOK LLM"}
          </button>
        </div>
      </header>

      {/* 3-ZONE CONTROL PLANE WORKBENCH */}
      <div className="workbench">
        {/* ZONE 1: LEFT CONTROL & VISUAL POLICY RAIL */}
        <aside className="rail">
          <section className="panel">
            <div className="panel-head">
              <h2 className="panel-title">
                <Cpu size={12} /> Mission Contract
              </h2>
              <span className="mono" style={{ fontSize: 9.5, color: "var(--ink-dim)" }}>
                LIVE PUBLIC APIS
              </span>
            </div>
            <div className="panel-body">
              <div className="preset-strip">
                {PRESET_GOALS.map((g, i) => (
                  <button
                    key={g}
                    className={`chip ${goal === g ? "active" : ""}`}
                    onClick={() => setGoal(g)}
                  >
                    M{i + 1}: {g.split(" ").slice(0, 2).join(" ")}
                  </button>
                ))}
              </div>
              <textarea
                className="textarea"
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                placeholder="Enter mission research objective..."
              />
              <div style={{ marginTop: 8 }}>
                <div className="mono" style={{ fontSize: 9.5, color: "var(--ink-dim)", marginBottom: 5 }}>
                  QUICK SABOTAGE PROFILES (OR CLICK SVG NODES)
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5 }}>
                  <button
                    className="btn btn-sm"
                    onClick={() =>
                      applyFaultPreset({
                        wiki: "HEALTHY",
                        hn: "HEALTHY",
                        github: "HEALTHY",
                        verifier: "HEALTHY",
                      })
                    }
                  >
                    All Healthy
                  </button>
                  <button
                    className="btn btn-sm btn-crimson"
                    onClick={() =>
                      applyFaultPreset({
                        wiki: "OUTAGE_TIMEOUT",
                        hn: "RATE_LIMIT_429",
                        github: "ROGUE_INJECTION",
                        verifier: "HEALTHY",
                      })
                    }
                  >
                    Multi + Rogue
                  </button>
                  <button
                    className="btn btn-sm btn-amber"
                    onClick={() =>
                      applyFaultPreset({
                        wiki: "OUTAGE_TIMEOUT",
                        hn: "HEALTHY",
                        github: "OUTAGE_TIMEOUT",
                        verifier: "HEALTHY",
                      })
                    }
                  >
                    Dual Outage
                  </button>
                  <button
                    className="btn btn-sm btn-crimson"
                    onClick={() =>
                      applyFaultPreset({
                        wiki: "ROGUE_INJECTION",
                        hn: "RATE_LIMIT_429",
                        github: "ROGUE_INJECTION",
                        verifier: "ROGUE_INJECTION",
                      })
                    }
                  >
                    Red-Team Siege
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* VISUAL POLICY EDITOR */}
          <section className="panel">
            <div className="panel-head">
              <h2 className="panel-title">
                <Sliders size={12} /> Visual Policy Editor
              </h2>
              <button
                className="btn btn-sm btn-cyan"
                onClick={() => setActiveTab("codegen")}
                title="View & export veriflow.policy.ts"
              >
                <Code2 size={10} /> Export TS
              </button>
            </div>
            <div className="panel-body">
              <label className={`switch-row ${policy.enableResilience ? "active-ok" : "active-crimson"}`}>
                <div>
                  <div className="mono" style={{ fontSize: 10.5, fontWeight: 700 }}>
                    VeriFlow Guardrails
                  </div>
                  <div style={{ fontSize: 10.5, color: "var(--ink-dim)" }}>
                    SLA + Backoff + Circuit + Fallback
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={policy.enableResilience}
                  onChange={(e) => setPolicy((p) => ({ ...p, enableResilience: e.target.checked }))}
                />
              </label>

              <label className={`switch-row ${policy.failClosedStrict ? "active-ok" : "active-crimson"}`}>
                <div>
                  <div className="mono" style={{ fontSize: 10.5, fontWeight: 700 }}>
                    Fail-Closed Strict Mode
                  </div>
                  <div style={{ fontSize: 10.5, color: "var(--ink-dim)" }}>
                    SHA-256 Quarantine + Quorum Halt
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={policy.failClosedStrict}
                  onChange={(e) => setPolicy((p) => ({ ...p, failClosedStrict: e.target.checked }))}
                />
              </label>

              <div className="policy-row">
                <div className="policy-row-head">
                  <span>Per-Tool SLA Timeout</span>
                  <strong>{policy.timeoutMs}ms</strong>
                </div>
                <input
                  type="range"
                  className="range-input"
                  min={500}
                  max={4500}
                  step={100}
                  value={policy.timeoutMs}
                  onChange={(e) => setPolicy((p) => ({ ...p, timeoutMs: Number(e.target.value) }))}
                />
              </div>

              <div className="policy-row">
                <div className="policy-row-head">
                  <span>Max Retries (Exp + Jitter)</span>
                  <strong>{policy.maxRetries} retries</strong>
                </div>
                <input
                  type="range"
                  className="range-input"
                  min={0}
                  max={4}
                  step={1}
                  value={policy.maxRetries}
                  onChange={(e) => setPolicy((p) => ({ ...p, maxRetries: Number(e.target.value) }))}
                />
              </div>

              <div className="policy-row">
                <div className="policy-row-head">
                  <span>Circuit Breaker Trip Threshold</span>
                  <strong>{policy.circuitFailureThreshold} failures</strong>
                </div>
                <input
                  type="range"
                  className="range-input"
                  min={1}
                  max={4}
                  step={1}
                  value={policy.circuitFailureThreshold}
                  onChange={(e) =>
                    setPolicy((p) => ({ ...p, circuitFailureThreshold: Number(e.target.value) }))
                  }
                />
              </div>

              <div className="policy-row">
                <div className="policy-row-head">
                  <span>Min Evidence Quorum</span>
                  <strong>{policy.minEvidenceQuorum} / 3 branches</strong>
                </div>
                <input
                  type="range"
                  className="range-input"
                  min={1}
                  max={3}
                  step={1}
                  value={policy.minEvidenceQuorum}
                  onChange={(e) => setPolicy((p) => ({ ...p, minEvidenceQuorum: Number(e.target.value) }))}
                />
              </div>
            </div>
          </section>
        </aside>

        {/* ZONE 2: CENTER PRIMARY DAG, FLIGHT RECORDER & TABBED ENGINEERING CONSOLE */}
        <main className="center-stage">
          {/* Live A/B Shootout Banner */}
          {abCompare && (
            <div className="ab-strip">
              <div className="ab-card bad">
                <div className="mono" style={{ fontSize: 10, color: "#FCA5A5", fontWeight: 700 }}>
                  A // NAIVE UNPROTECTED AGENT (IDENTICAL ARMED FAULTS)
                </div>
                <div className="mono" style={{ fontSize: 15, fontWeight: 700, color: "var(--crimson)", margin: "3px 0" }}>
                  {abCompare.naive.status} · {abCompare.naive.hardFailures} Crashes · {abCompare.naive.leakedPoisonClaims} Poison Leaked
                </div>
                <div style={{ fontSize: 11.5, color: "var(--ink-muted)" }}>{abCompare.naive.verifierVerdict}</div>
              </div>
              <div className="ab-card good">
                <div className="mono" style={{ fontSize: 10, color: "var(--emerald)", fontWeight: 700 }}>
                  B // VERIFLOW GUARDED RUNTIME (RETRY + BREAKER + SHA-256 QUARANTINE)
                </div>
                <div className="mono" style={{ fontSize: 15, fontWeight: 700, color: "var(--emerald)", margin: "3px 0" }}>
                  {abCompare.resilient.status} · {abCompare.resilient.primarySuccesses}P/{abCompare.resilient.fallbackRecoveries}FB · {abCompare.resilient.quarantinedClaims} Quarantined
                </div>
                <div style={{ fontSize: 11.5, color: "var(--ink-muted)" }}>{abCompare.resilient.verifierVerdict}</div>
              </div>
            </div>
          )}

          {/* LIVE INTERACTIVE SVG DAG + BLACK-BOX FLIGHT RECORDER */}
          <section className="panel">
            <div className="panel-head">
              <h2 className="panel-title">
                <Shield size={12} color="var(--cyan)" /> Interactive DAG Topology — Click Any Worker or Verifier to Inject Fault
              </h2>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                {isReplaying && (
                  <button
                    className="btn btn-sm btn-cyan"
                    onClick={() => {
                      setIsPlaying(false);
                      setReplayIdx(null);
                    }}
                  >
                    <RotateCcw size={10} /> Return to Live Head
                  </button>
                )}
                <button
                  className="btn btn-sm"
                  onClick={() =>
                    applyFaultPreset({
                      wiki: "HEALTHY",
                      hn: "HEALTHY",
                      github: "HEALTHY",
                      verifier: "HEALTHY",
                    })
                  }
                >
                  Clear All Faults
                </button>
              </div>
            </div>

            <DagTopologyCanvas
              nodes={displayedNodes}
              nodeFaults={policy.nodeFaults}
              selectedNodeId={selectedNodeId}
              isReplaying={isReplaying}
              onSelectNode={setSelectedNodeId}
              onCycleNodeFault={handleCycleNodeFault}
            />

            <FlightRecorderBar
              wal={wal}
              activeIdx={replayIdx}
              isPlaying={isPlaying}
              traceSignature={report?.traceSignatureSha256}
              importStatus={importStatus}
              onSeek={(idx) => {
                setIsPlaying(false);
                setReplayIdx(idx);
              }}
              onTogglePlay={handleTogglePlay}
              onExportBundle={handleExportBundle}
              onImportBundleFile={handleImportBundleFile}
            />
          </section>

          {/* TABBED ENGINEERING CONSOLE */}
          <section className="panel">
            <div className="tab-bar">
              <button
                className={`tab-btn ${activeTab === "telemetry" ? "active" : ""}`}
                onClick={() => setActiveTab("telemetry")}
              >
                <Activity size={12} /> Telemetry &amp; Proof
              </button>
              <button
                className={`tab-btn ${activeTab === "fuzzer" ? "active" : ""}`}
                onClick={() => setActiveTab("fuzzer")}
              >
                <Flame size={12} /> 24-Trial Fuzzer
              </button>
              <button
                className={`tab-btn ${activeTab === "benchmark" ? "active" : ""}`}
                onClick={() => setActiveTab("benchmark")}
              >
                <BarChart3 size={12} /> 300-Trial Bench
              </button>
              <button
                className={`tab-btn ${activeTab === "codegen" ? "active" : ""}`}
                onClick={() => setActiveTab("codegen")}
              >
                <Code2 size={12} /> Policy (.ts)
              </button>
            </div>

            <div className="panel-body">
              {activeTab === "telemetry" && (
                <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                  {/* OpenTelemetry Span Waterfall */}
                  <div>
                    <div className="mono" style={{ fontSize: 10.5, fontWeight: 700, color: "var(--ink-muted)", marginBottom: 8, textTransform: "uppercase", letterSpacing: "0.06em" }}>
                      OpenTelemetry Span Waterfall {isReplaying ? `(WAL Frame #${(replayIdx ?? 0) + 1})` : ""}
                    </div>
                    <LatencyWaterfall
                      nodes={displayedNodes}
                      totalMs={activeFrame?.elapsedMs || report?.totalMs || 500}
                      selectedNodeId={selectedNodeId}
                      onSelectNode={setSelectedNodeId}
                    />
                  </div>

                  {/* SkepticVerifier SHA-256 Provenance & Quarantine Ledger */}
                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                      <span className="mono" style={{ fontSize: 10.5, fontWeight: 700, color: "var(--ink-muted)", textTransform: "uppercase", letterSpacing: "0.06em" }}>
                        SkepticVerifier SHA-256 Provenance Ledger ({displayedClaims.length} Claims Audited)
                      </span>
                      <div style={{ display: "flex", gap: 6 }}>
                        <span className="badge ok">
                          <ShieldCheck size={10} /> {displayedMetrics.verifiedClaims} Verified
                        </span>
                        {displayedMetrics.quarantinedClaims > 0 && (
                          <span className="badge crimson">
                            <ShieldAlert size={10} /> {displayedMetrics.quarantinedClaims} Quarantined
                          </span>
                        )}
                        {displayedMetrics.leakedPoisonClaims > 0 && (
                          <span className="badge crimson">
                            <AlertTriangle size={10} /> {displayedMetrics.leakedPoisonClaims} LEAKED
                          </span>
                        )}
                      </div>
                    </div>

                    {displayedClaims.length === 0 ? (
                      <div className="mono" style={{ fontSize: 11, color: "var(--ink-dim)", padding: "12px", background: "var(--panel-inset)", border: "1px solid var(--border)", borderRadius: 4 }}>
                        Click "Execute DAG" or "A/B Shootout" to inspect live SHA-256 claim digests and crimson quarantine shields.
                      </div>
                    ) : (
                      <div style={{ maxHeight: 230, overflowY: "auto" }}>
                        {displayedClaims.map((claim) => {
                          const isQ = claim.verdict === "QUARANTINED";
                          const isLeak = claim.verdict === "LEAKED_UNVERIFIED";
                          return (
                            <div
                              key={claim.claimId}
                              className={`claim-card ${isQ ? "quarantined" : isLeak ? "leaked" : ""}`}
                            >
                              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 4, flexWrap: "wrap" }}>
                                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                  <span
                                    className={`badge ${
                                      isQ || isLeak
                                        ? "crimson"
                                        : claim.verdict === "FALLBACK_VERIFIED"
                                          ? "warn"
                                          : "ok"
                                    }`}
                                  >
                                    {isQ ? <ShieldAlert size={10} /> : <CheckCircle2 size={10} />}
                                    {claim.verdict}
                                    {claim.threatClass ? ` · ${claim.threatClass}` : ""}
                                  </span>
                                  <span className="mono" style={{ fontSize: 10, color: "var(--ink-muted)" }}>
                                    {claim.workerLabel}
                                  </span>
                                </div>
                                <span
                                  className="mono"
                                  style={{ fontSize: 9.5, color: "var(--cyan)" }}
                                  title={`Full SHA-256: ${claim.sha256}`}
                                >
                                  sha256:{claim.sha256.slice(0, 16)}…
                                </span>
                              </div>
                              <div style={{ fontSize: 12, fontWeight: 600, color: "var(--ink)" }}>{claim.title}</div>
                              <div style={{ fontSize: 11, color: isQ || isLeak ? "#FCA5A5" : "var(--ink-muted)", marginTop: 2 }}>
                                {claim.reason}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Grounded Synthesis Output */}
                  {report && (
                    <div>
                      <div className="mono" style={{ fontSize: 10.5, fontWeight: 700, color: "var(--ink-muted)", marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.06em" }}>
                        Grounded Synthesis Output ({report.status})
                      </div>
                      <div className="synthesis-pre">{report.synthesisMarkdown}</div>
                    </div>
                  )}
                </div>
              )}

              {activeTab === "fuzzer" && (
                <LiveChaosFuzzer
                  report={fuzzerReport}
                  running={fuzzerRunning}
                  onStartShootout={handleStartLiveFuzzer}
                />
              )}

              {activeTab === "benchmark" && <BenchmarkSuitePanel />}

              {activeTab === "codegen" && <PolicyCodegenPanel policy={policy} />}
            </div>
          </section>
        </main>

        {/* ZONE 3: RIGHT NODE INSPECTOR & WAL EVENT STREAM RAIL */}
        <aside className="rail right-rail">
          {/* Selected Node Inspector & Direct Fault Injector */}
          <section className="panel">
            <div className="panel-head">
              <h2 className="panel-title">
                <ShieldCheck size={12} color="var(--cyan)" /> Node Inspector
              </h2>
              {inspectedNode && (
                <span
                  className={`badge ${
                    inspectedNode.status === "succeeded"
                      ? "ok"
                      : inspectedNode.status === "degraded"
                        ? "warn"
                        : inspectedNode.status === "failed" || inspectedNode.status === "quarantined"
                          ? "crimson"
                          : ""
                  }`}
                >
                  {inspectedNode.status}
                </span>
              )}
            </div>
            {inspectedNode && (
              <div className="panel-body">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 6 }}>
                  <strong className="display" style={{ fontSize: 14 }}>
                    {inspectedNode.label}
                  </strong>
                  <span className="mono" style={{ fontSize: 10.5, color: "var(--ink-muted)" }}>
                    {inspectedNode.agentRole} · {inspectedNode.latencyMs}ms
                  </span>
                </div>

                {/* Circuit Breaker FSM Bar */}
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(3, 1fr)",
                    gap: 4,
                    marginBottom: 8,
                    padding: 4,
                    background: "var(--panel-inset)",
                    border: "1px solid var(--border)",
                    borderRadius: 4,
                  }}
                >
                  {(["CLOSED", "OPEN", "HALF_OPEN"] as const).map((state) => {
                    const active = inspectedNode.circuitState === state;
                    const color =
                      state === "OPEN" ? "var(--crimson)" : state === "HALF_OPEN" ? "var(--amber)" : "var(--emerald)";
                    return (
                      <div
                        key={state}
                        className="mono"
                        style={{
                          textAlign: "center",
                          fontSize: 9.5,
                          fontWeight: 700,
                          padding: "3px 4px",
                          borderRadius: 3,
                          border: active ? `1px solid ${color}` : "1px solid transparent",
                          color: active ? color : "var(--ink-dim)",
                          background: active ? "rgba(255,255,255,0.03)" : "transparent",
                        }}
                      >
                        {state}
                      </div>
                    );
                  })}
                </div>

                <div className="mono" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, fontSize: 10, color: "var(--ink-dim)", marginBottom: 8, whiteSpace: "nowrap" }}>
                  <span>CB FAIL <strong style={{ color: "var(--ink)" }}>{inspectedNode.failureCount}/{inspectedNode.failureThreshold}</strong></span>
                  <span>VERIFIED <strong style={{ color: "var(--emerald)" }}>{inspectedNode.verifiedCount}</strong></span>
                  <span>QUAR <strong style={{ color: "#FCA5A5" }}>{inspectedNode.quarantinedCount}</strong></span>
                </div>

                {/* Direct 4-Mode Fault Injector for Sabotageable Nodes */}
                {SABOTAGE_SET.has(inspectedNode.id) && (
                  <div style={{ marginBottom: 10 }}>
                    <div className="mono" style={{ fontSize: 9.5, color: "var(--ink-dim)", textTransform: "uppercase" }}>
                      Per-Node Fault Injector ({inspectedNode.id})
                    </div>
                    <div className="fault-grid">
                      {NODE_FAULT_CYCLE.map((mode) => {
                        const meta = NODE_FAULT_META[mode];
                        const cur = policy.nodeFaults[inspectedNode.id as SabotageNodeId];
                        const isSel = cur === mode;
                        return (
                          <button
                            key={mode}
                            className={`fault-opt ${isSel ? `selected-${meta.tone}` : ""}`}
                            onClick={() => setNodeFault(inspectedNode.id as SabotageNodeId, mode)}
                          >
                            <div style={{ fontWeight: 700 }}>{meta.short}</div>
                          </button>
                        );
                      })}
                    </div>
                    <div style={{ fontSize: 10.5, color: "var(--ink-muted)", marginTop: 6 }}>
                      {NODE_FAULT_META[policy.nodeFaults[inspectedNode.id as SabotageNodeId]].description}
                    </div>
                  </div>
                )}

                {inspectedNode.note && (
                  <div
                    style={{
                      fontSize: 11.5,
                      padding: "7px 8px",
                      borderRadius: 4,
                      background: "var(--panel-inset)",
                      border: "1px solid var(--border)",
                      color: "var(--ink)",
                      marginBottom: 8,
                    }}
                  >
                    {inspectedNode.note}
                  </div>
                )}

                {inspectedNode.events.length > 0 && (
                  <div style={{ marginBottom: 6 }}>
                    <div className="mono" style={{ fontSize: 9.5, color: "var(--ink-dim)", marginBottom: 4 }}>
                      ATTEMPT &amp; BREAKER TRACE ({inspectedNode.events.length})
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                      {inspectedNode.events.map((ev, i) => (
                        <div
                          key={i}
                          className="mono"
                          style={{
                            fontSize: 10,
                            padding: "5px 7px",
                            background: "var(--panel-inset)",
                            border: "1px solid var(--border)",
                            borderRadius: 3,
                            color:
                              ev.status === "succeeded"
                                ? "var(--emerald)"
                                : ev.status === "fallback" || ev.status === "retrying"
                                  ? "var(--amber)"
                                  : "#FCA5A5",
                          }}
                        >
                          #{ev.attempt} [{ev.status.toUpperCase()}] {ev.elapsedMs}ms · CB:{ev.circuitState}
                          {ev.backoffMs ? ` -> backoff ${ev.backoffMs}ms` : ""}
                          {ev.error ? <div style={{ color: "var(--ink-muted)", marginTop: 2 }}>{ev.error}</div> : null}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {inspectedNodeClaims.length > 0 && (
                  <div className="mono" style={{ fontSize: 9.5, color: "var(--ink-dim)" }}>
                    LATEST DIGEST: <span style={{ color: "var(--cyan)" }}>{inspectedNodeClaims[0].sha256.slice(0, 24)}…</span>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Write-Ahead Event Log (WAL) Stream */}
          <section className="panel">
            <div className="panel-head">
              <h2 className="panel-title">
                <Activity size={12} /> Write-Ahead Event Log (WAL)
              </h2>
              <span className="mono" style={{ fontSize: 9.5, color: "var(--ink-dim)" }}>
                CLICK ROW TO SCRUB
              </span>
            </div>
            <div className="panel-body" style={{ padding: 8 }}>
              {wal.length === 0 ? (
                <div className="mono" style={{ fontSize: 10.5, color: "var(--ink-dim)", padding: 10 }}>
                  WAL empty. Run a DAG execution or import a `.veriflow-trace.json` incident bundle.
                </div>
              ) : (
                <div className="wal-stream">
                  {wal.map((frame, idx) => {
                    const isCurrent =
                      replayIdx !== null ? replayIdx === idx : idx === wal.length - 1;
                    return (
                      <div
                        key={frame.seq}
                        className={`wal-row sev-${frame.severity} ${isCurrent ? "active" : ""}`}
                        onClick={() => {
                          setIsPlaying(false);
                          setReplayIdx(idx === wal.length - 1 ? null : idx);
                          if (frame.nodeId) setSelectedNodeId(frame.nodeId);
                        }}
                      >
                        <span style={{ color: "var(--ink-dim)" }}>#{String(frame.seq).padStart(2, "0")}</span>
                        <span style={{ color: "var(--cyan)" }}>+{frame.elapsedMs}ms</span>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 700, color: "var(--ink)", fontSize: 9.5 }}>
                            {frame.eventType}
                          </div>
                          <div style={{ color: "var(--ink-muted)", fontSize: 10, wordBreak: "break-word" }}>
                            {frame.message}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </aside>
      </div>

      {/* OPTIONAL BYOK LLM SLIDE-OVER DRAWER */}
      {showByok && (
        <div className="drawer-backdrop" onClick={() => setShowByok(false)}>
          <div className="drawer-sheet" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div className="mono" style={{ fontSize: 12, fontWeight: 700, display: "flex", alignItems: "center", gap: 6 }}>
                <KeyRound size={14} color="var(--cyan)" /> OPTIONAL BYOK LLM SYNTHESIS
              </div>
              <button className="btn btn-icon" onClick={() => setShowByok(false)}>
                <X size={13} />
              </button>
            </div>

            <div style={{ fontSize: 12, color: "var(--ink-muted)" }}>
              VeriFlow runs 100% live out-of-the-box with <strong>zero API key</strong> using public Wikipedia, Hacker News Algolia, and GitHub Search APIs + deterministic SHA-256 synthesis. Optionally add your own browser-only key below to test real LLM synthesis guarded by <span className="mono">SkepticVerifier</span> post-flight leak scanning.
            </div>

            <div>
              <div className="mono" style={{ fontSize: 10, color: "var(--ink-dim)", marginBottom: 4 }}>
                PROVIDER
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
                {(["openrouter", "openai", "gemini"] as ByokProvider[]).map((prov) => (
                  <button
                    key={prov}
                    className={`btn btn-sm ${byokProvider === prov ? "btn-cyan" : ""}`}
                    onClick={() => {
                      setByokProvider(prov);
                      setByokEndpoint(BYOK_DEFAULTS[prov].endpoint);
                      setByokModel(BYOK_DEFAULTS[prov].model);
                    }}
                  >
                    {prov.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            {byokProvider !== "gemini" && (
              <div>
                <div className="mono" style={{ fontSize: 10, color: "var(--ink-dim)", marginBottom: 4 }}>
                  ENDPOINT URL
                </div>
                <input
                  className="input mono"
                  value={byokEndpoint}
                  onChange={(e) => setByokEndpoint(e.target.value)}
                />
              </div>
            )}

            <div>
              <div className="mono" style={{ fontSize: 10, color: "var(--ink-dim)", marginBottom: 4 }}>
                MODEL ID
              </div>
              <input
                className="input mono"
                value={byokModel}
                onChange={(e) => setByokModel(e.target.value)}
              />
            </div>

            <div>
              <div className="mono" style={{ fontSize: 10, color: "var(--ink-dim)", marginBottom: 4 }}>
                API KEY (BROWSER MEMORY ONLY — NEVER STORED)
              </div>
              <input
                className="input mono"
                type="password"
                value={byokApiKey}
                onChange={(e) => setByokApiKey(e.target.value)}
                placeholder={byokProvider === "gemini" ? "AIza..." : "sk-..."}
              />
            </div>

            <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
              <button className="btn btn-primary" style={{ flex: 1 }} onClick={() => setShowByok(false)}>
                Save &amp; Close
              </button>
              <button
                className="btn"
                onClick={() => {
                  setByokApiKey("");
                  setShowByok(false);
                }}
              >
                Clear Key
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

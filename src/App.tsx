import React, { useState } from "react";
import { Activity, AlertTriangle, BarChart3, CheckCircle2, Flame, KeyRound, Play, RotateCcw, Shield, Zap } from "lucide-react";
import { ChaosConfig } from "./engine/resilience";
import { DagNodeState, ExecutionSnapshot, RunReport, runVeriFlowDAG } from "./engine/orchestrator";
import { DagTopologyCanvas } from "./components/DagTopologyCanvas";
import { LatencyWaterfall } from "./components/LatencyWaterfall";
import benchmarkData from "./engine/real_benchmark.json";

const PRESET_GOALS = [
  "Multi-agent orchestration reliability patterns",
  "WebAssembly edge compute security",
  "Transformer KV cache quantization",
];

export default function App() {
  const [goal, setGoal] = useState(PRESET_GOALS[0]);
  const [chaos, setChaos] = useState<ChaosConfig>({
    injectTimeout: true,
    injectRateLimit429: true,
    injectMalformedJson: true,
    injectEmptyPayload: false,
    enableResilience: true,
    timeoutMs: 1600,
    maxRetries: 2,
  });

  const [running, setRunning] = useState(false);
  const [liveNodes, setLiveNodes] = useState<DagNodeState[]>([]);
  const [liveTrace, setLiveTrace] = useState<ExecutionSnapshot[]>([]);
  const [report, setReport] = useState<RunReport | null>(null);
  const [abCompare, setAbCompare] = useState<{ naive: RunReport; resilient: RunReport } | null>(null);
  const [replayIdx, setReplayIdx] = useState<number | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  const [showByok, setShowByok] = useState(false);
  const [endpoint, setEndpoint] = useState("https://openrouter.ai/api/v1/chat/completions");
  const [model, setModel] = useState("openai/gpt-4o-mini");
  const [apiKey, setApiKey] = useState("");

  const handleRunSingle = async () => {
    setRunning(true);
    setReplayIdx(null);
    setAbCompare(null);
    setReport(null);
    setLiveTrace([]);
    const res = await runVeriFlowDAG(
      goal,
      chaos,
      apiKey.trim() ? { endpoint, model, apiKey: apiKey.trim() } : null,
      (nodes, snap) => {
        setLiveNodes(nodes);
        setLiveTrace((prev) => [...prev, snap]);
      }
    );
    setReport(res);
    setLiveNodes(res.nodes);
    setRunning(false);
  };

  // Hero 1-click Side-by-Side A/B Chaos Shootout (Naive Unprotected vs VeriFlow Guarded!)
  const handleRunAbShootout = async () => {
    setRunning(true);
    setReplayIdx(null);
    setReport(null);
    setAbCompare(null);
    setLiveTrace([]);

    const faultPack: ChaosConfig = {
      ...chaos,
      injectTimeout: true,
      injectRateLimit429: true,
      injectMalformedJson: true,
    };
    const [naiveRes, vfRes] = await Promise.all([
      runVeriFlowDAG(goal, { ...faultPack, enableResilience: false }, null, () => {}),
      runVeriFlowDAG(
        goal,
        { ...faultPack, enableResilience: true },
        apiKey.trim() ? { endpoint, model, apiKey: apiKey.trim() } : null,
        (nodes, snap) => {
          setLiveNodes(nodes);
          setLiveTrace((prev) => [...prev, snap]);
        }
      ),
    ]);
    setAbCompare({ naive: naiveRes, resilient: vfRes });
    setReport(vfRes);
    setLiveNodes(vfRes.nodes);
    setRunning(false);
  };

  const displayedNodes =
    replayIdx !== null && liveTrace[replayIdx] ? liveTrace[replayIdx].nodes : liveNodes;
  const inspectedNode = displayedNodes.find((n) => n.id === selectedNodeId) || null;

  return (
    <div className="shell">
      <header className="header">
        <div className="logo-row">
          <div className="logo-badge">VF</div>
          <div>
            <h1 style={{ margin: 0, fontSize: 22 }}>VeriFlow</h1>
            <div style={{ fontSize: 12, color: "var(--muted)", fontFamily: "var(--font-mono)" }}>
              FAULT-TOLERANT MULTI-AGENT DAG RUNTIME · LIVE CHAOS &amp; DETERMINISTIC REPLAY
            </div>
          </div>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <button className="btn btn-shootout" disabled={running} onClick={handleRunAbShootout}>
            <Flame size={15} /> {running ? "Running Chaos Shootout..." : "1-Click Live A/B Chaos Shootout"}
          </button>
          <button className="btn btn-ghost" onClick={() => setShowByok((s) => !s)}>
            <KeyRound size={14} /> {apiKey ? "BYOK Active" : "BYOK LLM"}
          </button>
        </div>
      </header>

      {/* SIDE-BY-SIDE A/B SHOOTOUT BANNER */}
      {abCompare && (
        <div className="ab-banner">
          <div className="ab-side bad">
            <div className="mono" style={{ fontSize: 11, color: "var(--rose)", fontWeight: 700 }}>
              A · NAIVE UNPROTECTED AGENT (SAME LIVE FAULTS)
            </div>
            <div style={{ fontSize: 20, fontWeight: 700, margin: "4px 0", color: "var(--rose)" }}>
              {abCompare.naive.status} ({abCompare.naive.hardFailures}/3 Tools Crashed)
            </div>
            <div style={{ fontSize: 12.5, color: "var(--muted)" }}>{abCompare.naive.verifierVerdict}</div>
          </div>
          <div className="ab-side good">
            <div className="mono" style={{ fontSize: 11, color: "var(--emerald)", fontWeight: 700 }}>
              B · VERIFLOW RESILIENT RUNTIME (CIRCUIT + RETRY + FALLBACK)
            </div>
            <div style={{ fontSize: 20, fontWeight: 700, margin: "4px 0", color: "var(--emerald)" }}>
              {abCompare.resilient.status} ({abCompare.resilient.primarySuccesses} Primary + {abCompare.resilient.fallbackRecoveries} Fallback)
            </div>
            <div style={{ fontSize: 12.5, color: "var(--muted)" }}>{abCompare.resilient.verifierVerdict}</div>
          </div>
        </div>
      )}

      <div className="grid-main">
        {/* LEFT CONTROL TOWER */}
        <aside style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div className="card">
            <h2 className="card-title">
              <Zap size={15} /> Mission Control
            </h2>
            <div className="preset-row">
              {PRESET_GOALS.map((p) => (
                <button key={p} className="preset-chip" onClick={() => setGoal(p)}>
                  {p.slice(0, 26)}...
                </button>
              ))}
            </div>
            <textarea className="textarea" value={goal} onChange={(e) => setGoal(e.target.value)} />

            {showByok && (
              <div style={{ marginBottom: 10, paddingTop: 8, borderTop: "1px solid var(--border)" }}>
                <div style={{ fontSize: 11.5, color: "var(--muted)", marginBottom: 6 }}>
                  Optional: runs live public tool APIs with zero key, or add BYOK LLM synthesis.
                </div>
                <input className="input" value={endpoint} onChange={(e) => setEndpoint(e.target.value)} placeholder="OpenAI-compatible endpoint" />
                <input className="input" value={model} onChange={(e) => setModel(e.target.value)} placeholder="Model slug" />
                <input className="input" type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="API Key (browser-only)" />
              </div>
            )}

            <button className="btn btn-primary" disabled={running || !goal.trim()} onClick={handleRunSingle}>
              <Play size={15} /> {running ? "Executing DAG..." : "Execute Single Run"}
            </button>
          </div>

          <div className="card">
            <h2 className="card-title" style={{ color: "var(--amber)" }}>
              <AlertTriangle size={15} /> Chaos Fault Matrix
            </h2>
            <label className="toggle-row safe">
              <span>
                <strong>VeriFlow Guardrails</strong>
                <div style={{ fontSize: 11, color: "var(--muted)" }}>Backoff + Breaker + Fallback</div>
              </span>
              <input type="checkbox" checked={chaos.enableResilience} onChange={(e) => setChaos((c) => ({ ...c, enableResilience: e.target.checked }))} />
            </label>
            <label className="toggle-row danger">
              <span>Inject Wiki SLA Timeout (&gt;{chaos.timeoutMs}ms)</span>
              <input type="checkbox" checked={chaos.injectTimeout} onChange={(e) => setChaos((c) => ({ ...c, injectTimeout: e.target.checked }))} />
            </label>
            <label className="toggle-row danger">
              <span>Inject HN HTTP 429 Rate Storm</span>
              <input type="checkbox" checked={chaos.injectRateLimit429} onChange={(e) => setChaos((c) => ({ ...c, injectRateLimit429: e.target.checked }))} />
            </label>
            <label className="toggle-row danger">
              <span>Inject GitHub 502 Malformed JSON</span>
              <input type="checkbox" checked={chaos.injectMalformedJson} onChange={(e) => setChaos((c) => ({ ...c, injectMalformedJson: e.target.checked }))} />
            </label>
            <label className="toggle-row danger">
              <span>Inject Empty Result Contract Fault</span>
              <input type="checkbox" checked={chaos.injectEmptyPayload} onChange={(e) => setChaos((c) => ({ ...c, injectEmptyPayload: e.target.checked }))} />
            </label>
          </div>
        </aside>

        {/* RIGHT OBSERVABILITY STAGE */}
        <main style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div className="metrics-strip">
            <div className="metric-box">
              <div className="metric-label">Runtime Status</div>
              <div className="metric-val" style={{ fontSize: 14, color: report?.status === "FAILED_UNHANDLED" ? "var(--rose)" : "var(--emerald)" }}>
                {running ? "EXECUTING" : report ? report.status : "STANDBY"}
              </div>
            </div>
            <div className="metric-box">
              <div className="metric-label">Total Wall Time</div>
              <div className="metric-val">{report ? `${report.totalMs}ms` : "—"}</div>
            </div>
            <div className="metric-box">
              <div className="metric-label">Primary / Fallback</div>
              <div className="metric-val" style={{ color: "var(--cyan)" }}>
                {report ? `${report.primarySuccesses} / ${report.fallbackRecoveries}` : "—"}
              </div>
            </div>
            <div className="metric-box">
              <div className="metric-label">Unhandled Crashes</div>
              <div className="metric-val" style={{ color: report && report.hardFailures > 0 ? "var(--rose)" : "var(--emerald)" }}>
                {report ? report.hardFailures : "0"}
              </div>
            </div>
          </div>

          {/* LIVE INTERACTIVE SVG DAG TOPOLOGY */}
          <div className="card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <h2 className="card-title" style={{ margin: 0 }}>
                <Shield size={15} /> Live Multi-Agent SVG Topology {replayIdx !== null ? `(Time-Travel Step #${replayIdx + 1})` : "(Click any node to inspect trace)"}
              </h2>
              {replayIdx !== null && (
                <button className="btn btn-ghost" style={{ padding: "4px 10px", fontSize: 12 }} onClick={() => setReplayIdx(null)}>
                  <RotateCcw size={13} /> Live View
                </button>
              )}
            </div>

            <DagTopologyCanvas nodes={displayedNodes} selectedNodeId={selectedNodeId} onSelectNode={setSelectedNodeId} />

            {inspectedNode && (
              <div className="inspector-drawer">
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                  <strong>
                    Node Inspector: {inspectedNode.label} ({inspectedNode.status.toUpperCase()})
                  </strong>
                  <span className="mono" style={{ fontSize: 11.5, color: "var(--cyan)" }}>
                    Circuit: {inspectedNode.circuitState} · {inspectedNode.latencyMs}ms
                  </span>
                </div>
                {inspectedNode.note && <div style={{ fontSize: 12.5, marginBottom: 6 }}>{inspectedNode.note}</div>}
                {inspectedNode.events.length > 0 && (
                  <div className="mono" style={{ fontSize: 11, color: "var(--muted)" }}>
                    {inspectedNode.events.map((ev, i) => (
                      <div key={i}>
                        Attempt #{ev.attempt} [{ev.status.toUpperCase()}] {ev.elapsedMs}ms
                        {ev.backoffMs ? ` → Jitter Backoff ${ev.backoffMs}ms` : ""}
                        {ev.error ? ` · ${ev.error}` : ""}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* WATERFALL + REPLAY LEDGER SPLIT */}
          {displayedNodes.length > 0 && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
              <div className="card">
                <h2 className="card-title">
                  <Activity size={15} /> OpenTelemetry Latency Waterfall
                </h2>
                <LatencyWaterfall nodes={displayedNodes} totalMs={report?.totalMs || 500} />
              </div>

              <div className="card">
                <h2 className="card-title">
                  <RotateCcw size={15} /> Deterministic State Replay
                </h2>
                <div className="trace-list">
                  {liveTrace.map((snap, idx) => (
                    <div
                      key={snap.stepIndex}
                      className={`trace-item ${replayIdx === idx ? "active-replay" : ""}`}
                      onClick={() => setReplayIdx(idx)}
                    >
                      <span style={{ color: "var(--cyan)" }}>[{snap.timestamp}]</span>{" "}
                      <strong style={{ color: "var(--indigo)" }}>{snap.phase}</strong> — {snap.message}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {report && (
            <div className="card">
              <h2 className="card-title" style={{ color: report.status === "FAILED_UNHANDLED" ? "var(--rose)" : "var(--emerald)" }}>
                <CheckCircle2 size={15} /> Skeptic-Verified Grounded Synthesis
              </h2>
              <div className="synthesis-box">{report.synthesisMarkdown}</div>
            </div>
          )}

          {/* VISUAL BAR CHART OF 120 REAL MEASURED NODE BENCHMARK TRIALS */}
          <div className="card">
            <h2 className="card-title">
              <BarChart3 size={15} /> 120 Real Measured Chaos Benchmark Trials (Zero Fabrication)
            </h2>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 12 }}>
              {benchmarkData.scenarios.map((row) => (
                <div key={row.scenario} className="bench-card">
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                    <strong className="mono" style={{ fontSize: 12.5 }}>{row.scenario}</strong>
                    <span className="mono" style={{ fontSize: 11, color: "var(--muted)" }}>
                      {row.veriflowAvgMs}ms · {row.veriflowAvgRetries}r/{row.veriflowAvgFallbacks}fb
                    </span>
                  </div>
                  <div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 3 }}>Naive Agent: {row.naivePassRatePct}%</div>
                  <div className="bar-track">
                    <div className="bar-fill naive" style={{ width: `${Math.max(4, row.naivePassRatePct)}%` }} />
                  </div>
                  <div style={{ fontSize: 11, color: "var(--emerald)", marginTop: 6, marginBottom: 3 }}>
                    VeriFlow Resilient: <strong>{row.veriflowPassRatePct}%</strong>
                  </div>
                  <div className="bar-track">
                    <div className="bar-fill vf" style={{ width: `${row.veriflowPassRatePct}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}

import React, { useState } from "react";
import { Activity, AlertTriangle, BarChart3, CheckCircle2, KeyRound, Play, RotateCcw, Shield, Zap } from "lucide-react";
import { ChaosConfig } from "./engine/resilience";
import { DagNodeState, ExecutionSnapshot, RunReport, runVeriFlowDAG } from "./engine/orchestrator";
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
    injectMalformedJson: false,
    injectEmptyPayload: false,
    enableResilience: true,
    timeoutMs: 1800,
    maxRetries: 2,
  });

  const [running, setRunning] = useState(false);
  const [liveNodes, setLiveNodes] = useState<DagNodeState[]>([]);
  const [liveTrace, setLiveTrace] = useState<ExecutionSnapshot[]>([]);
  const [report, setReport] = useState<RunReport | null>(null);
  const [replayIdx, setReplayIdx] = useState<number | null>(null);

  const [showByok, setShowByok] = useState(false);
  const [endpoint, setEndpoint] = useState("https://openrouter.ai/api/v1/chat/completions");
  const [model, setModel] = useState("openai/gpt-4o-mini");
  const [apiKey, setApiKey] = useState("");

  const handleRun = async () => {
    setRunning(true);
    setReplayIdx(null);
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

  const displayedNodes =
    replayIdx !== null && liveTrace[replayIdx] ? liveTrace[replayIdx].nodes : liveNodes;

  return (
    <div className="shell">
      <header className="header">
        <div className="logo-row">
          <div className="logo-badge">VF</div>
          <div>
            <h1 style={{ margin: 0, fontSize: 22 }}>VeriFlow</h1>
            <div style={{ fontSize: 12.5, color: "var(--muted)" }}>
              Fault-Tolerant Multi-Agent DAG Runtime · Live Chaos Injection &amp; Deterministic State Replay
            </div>
          </div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="btn btn-ghost" onClick={() => setShowByok((s) => !s)}>
            <KeyRound size={14} /> {apiKey ? "BYOK LLM Active" : "Optional BYOK LLM"}
          </button>
          <span className="pill succeeded" style={{ alignSelf: "center", padding: "6px 10px" }}>
            Zyrelyx 2026 Original Build
          </span>
        </div>
      </header>

      <div className="grid-main">
        {/* LEFT CONTROL TOWER */}
        <aside style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div className="card">
            <h2 className="card-title">
              <Zap size={15} /> Mission Prompt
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
              <div style={{ marginBottom: 10, paddingTop: 6, borderTop: "1px solid var(--border)" }}>
                <div style={{ fontSize: 11.5, color: "var(--muted)", marginBottom: 6 }}>
                  Optional: leave empty for zero-key live tool orchestration + deterministic synthesizer.
                </div>
                <input className="input" value={endpoint} onChange={(e) => setEndpoint(e.target.value)} placeholder="OpenAI-compatible endpoint" />
                <input className="input" value={model} onChange={(e) => setModel(e.target.value)} placeholder="Model slug" />
                <input className="input" type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="API Key (browser-only)" />
              </div>
            )}

            <button className="btn btn-primary" disabled={running || !goal.trim()} onClick={handleRun}>
              <Play size={15} /> {running ? "Executing Multi-Agent DAG..." : "Launch Live DAG Execution"}
            </button>
          </div>

          <div className="card">
            <h2 className="card-title" style={{ color: "var(--amber)" }}>
              <AlertTriangle size={15} /> Live Chaos Fault Injector
            </h2>
            <p style={{ margin: "0 0 10px", fontSize: 12.5, color: "var(--muted)" }}>
              Inject real production faults into live tool workers, then toggle Resilience ON vs OFF to compare recovery vs. fail-closed abort.
            </p>

            <label className="toggle-row safe">
              <span>
                <strong>VeriFlow Guardrails</strong>
                <div style={{ fontSize: 11, color: "var(--muted)" }}>Retry + Circuit Breaker + Fallback</div>
              </span>
              <input
                type="checkbox"
                checked={chaos.enableResilience}
                onChange={(e) => setChaos((c) => ({ ...c, enableResilience: e.target.checked }))}
              />
            </label>

            <label className="toggle-row danger">
              <span>Inject Wiki SLA Timeout (&gt;{chaos.timeoutMs}ms)</span>
              <input
                type="checkbox"
                checked={chaos.injectTimeout}
                onChange={(e) => setChaos((c) => ({ ...c, injectTimeout: e.target.checked }))}
              />
            </label>

            <label className="toggle-row danger">
              <span>Inject HN HTTP 429 Rate Limit</span>
              <input
                type="checkbox"
                checked={chaos.injectRateLimit429}
                onChange={(e) => setChaos((c) => ({ ...c, injectRateLimit429: e.target.checked }))}
              />
            </label>

            <label className="toggle-row danger">
              <span>Inject GitHub 502 Malformed HTML/JSON</span>
              <input
                type="checkbox"
                checked={chaos.injectMalformedJson}
                onChange={(e) => setChaos((c) => ({ ...c, injectMalformedJson: e.target.checked }))}
              />
            </label>

            <label className="toggle-row danger">
              <span>Inject Empty Tool Response Contract Violation</span>
              <input
                type="checkbox"
                checked={chaos.injectEmptyPayload}
                onChange={(e) => setChaos((c) => ({ ...c, injectEmptyPayload: e.target.checked }))}
              />
            </label>
          </div>
        </aside>

        {/* RIGHT OBSERVABILITY STAGE */}
        <main style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {/* LIVE KPI STRIP */}
          <div className="metrics-strip">
            <div className="metric-box">
              <div className="metric-label">Run Status</div>
              <div className="metric-val" style={{ fontSize: 15, color: report?.status === "FAILED_UNHANDLED" ? "var(--rose)" : "var(--emerald)" }}>
                {running ? "RUNNING" : report ? report.status : "READY"}
              </div>
            </div>
            <div className="metric-box">
              <div className="metric-label">End-to-End Latency</div>
              <div className="metric-val">{report ? `${report.totalMs}ms` : "—"}</div>
            </div>
            <div className="metric-box">
              <div className="metric-label">Primary / Fallback</div>
              <div className="metric-val" style={{ color: "var(--cyan)" }}>
                {report ? `${report.primarySuccesses} / ${report.fallbackRecoveries}` : "—"}
              </div>
            </div>
            <div className="metric-box">
              <div className="metric-label">Hard Failures</div>
              <div className="metric-val" style={{ color: report && report.hardFailures > 0 ? "var(--rose)" : "var(--emerald)" }}>
                {report ? report.hardFailures : "0"}
              </div>
            </div>
          </div>

          {/* LIVE MULTI-AGENT DAG TOPOLOGY */}
          <div className="card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <h2 className="card-title" style={{ margin: 0 }}>
                <Shield size={15} /> Multi-Agent Execution DAG {replayIdx !== null ? `(Replaying Step #${replayIdx + 1})` : "(Live)"}
              </h2>
              {replayIdx !== null && (
                <button className="btn btn-ghost" style={{ padding: "4px 10px", fontSize: 12 }} onClick={() => setReplayIdx(null)}>
                  <RotateCcw size={13} /> Return to Live State
                </button>
              )}
            </div>

            {displayedNodes.length === 0 ? (
              <p style={{ color: "var(--muted)", fontSize: 13.5, margin: 0 }}>
                Click <strong>Launch Live DAG Execution</strong> to observe real parallel tool workers (Wikipedia, HackerNews Algolia, GitHub Search) executing under your chosen Chaos Injection settings.
              </p>
            ) : (
              <div className="dag-grid">
                {displayedNodes.map((n) => (
                  <div key={n.id} className={`dag-node ${n.status}`}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                      <span className="mono" style={{ fontSize: 10.5, color: "var(--muted)" }}>
                        {n.agentRole.toUpperCase()}
                      </span>
                      <span className={`pill ${n.status}`}>{n.status}</span>
                    </div>
                    <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 4 }}>{n.label}</div>
                    <div className="mono" style={{ fontSize: 11, color: "var(--muted)", marginBottom: 6 }}>
                      {n.latencyMs}ms · Breaker: <strong style={{ color: n.circuitState === "OPEN" ? "var(--rose)" : "var(--emerald)" }}>{n.circuitState}</strong>
                    </div>
                    {n.note && <div style={{ fontSize: 12, color: "var(--text)", opacity: 0.9 }}>{n.note}</div>}
                    {n.events.length > 0 && (
                      <div className="mono" style={{ marginTop: 8, paddingTop: 6, borderTop: "1px dashed var(--border)", fontSize: 10.5, color: "var(--muted)" }}>
                        {n.events.map((ev, i) => (
                          <div key={i}>
                            #{ev.attempt} [{ev.status}] {ev.elapsedMs}ms{ev.backoffMs ? ` -> backoff ${ev.backoffMs}ms` : ""}
                            {ev.error ? ` (${ev.error.slice(0, 44)})` : ""}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* TIME-TRAVEL STATE REPLAY TIMELINE */}
          {liveTrace.length > 0 && (
            <div className="card">
              <h2 className="card-title">
                <Activity size={15} /> Deterministic State Replay Ledger (Click any checkpoint to inspect DAG state)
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
          )}

          {/* GROUNDED SYNTHESIS OUTPUT */}
          {report && (
            <div className="card">
              <h2 className="card-title" style={{ color: report.status === "FAILED_UNHANDLED" ? "var(--rose)" : "var(--emerald)" }}>
                <CheckCircle2 size={15} /> Skeptic-Verified Output Brief
              </h2>
              <div className="synthesis-box">{report.synthesisMarkdown}</div>
            </div>
          )}

          {/* REAL MEASURED CHAOS BENCHMARK */}
          <div className="card">
            <h2 className="card-title">
              <BarChart3 size={15} /> Measured Chaos Stress Benchmark ({benchmarkData.totalMeasuredTrials} Real Node.js Trials — Zero Fabrication)
            </h2>
            <p style={{ margin: "0 0 10px", fontSize: 12.5, color: "var(--muted)" }}>
              Reproducible via <span className="mono">npm run bench</span> · Measured on {benchmarkData.nodeVersion} at {benchmarkData.measuredAt.slice(0, 19)}Z.
            </p>
            <table className="bench-table">
              <thead>
                <tr>
                  <th>Fault Scenario</th>
                  <th>Naive Agent Pass</th>
                  <th>VeriFlow Pass</th>
                  <th>VeriFlow Avg Latency</th>
                  <th>Avg Retries / Fallbacks</th>
                </tr>
              </thead>
              <tbody>
                {benchmarkData.scenarios.map((row) => (
                  <tr key={row.scenario}>
                    <td>{row.scenario}</td>
                    <td style={{ color: row.naivePassRatePct < 100 ? "var(--rose)" : "var(--emerald)" }}>{row.naivePassRatePct}%</td>
                    <td style={{ color: "var(--emerald)", fontWeight: 700 }}>{row.veriflowPassRatePct}%</td>
                    <td>{row.veriflowAvgMs}ms</td>
                    <td>
                      {row.veriflowAvgRetries} / {row.veriflowAvgFallbacks}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </main>
      </div>
    </div>
  );
}

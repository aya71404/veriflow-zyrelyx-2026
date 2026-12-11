import React from "react";
import { Flame, ShieldAlert, ShieldCheck, Timer } from "lucide-react";
import { LiveFuzzerReport } from "../engine/liveFuzzer";

interface Props {
  report: LiveFuzzerReport | null;
  running: boolean;
  onStartShootout: () => void;
}

export const LiveChaosFuzzer: React.FC<Props> = ({ report, running, onStartShootout }) => {
  const maxLat = report
    ? Math.max(
        ...report.byScenario.flatMap((s) => [s.naiveP95Ms, s.veriflowP95Ms]),
        100
      )
    : 200;

  return (
    <div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          marginBottom: 12,
          flexWrap: "wrap",
        }}
      >
        <div>
          <div className="mono" style={{ fontSize: 11.5, fontWeight: 700, color: "var(--ink)" }}>
            LIVE IN-BROWSER MONTE CARLO CHAOS FUZZER (24 PAIRED A/B TRIALS = 48 REAL RUNS)
          </div>
          <div style={{ fontSize: 11.5, color: "var(--ink-muted)", marginTop: 2 }}>
            Executes real concurrent Promise.race SLA timers, CircuitBreakers &amp; SHA-256 provenance quarantine directly in your browser using current Policy Editor settings.
          </div>
        </div>
        <button className="btn btn-amber" disabled={running} onClick={onStartShootout}>
          <Flame size={13} />
          {running
            ? `Fuzzing ${report?.completedTrials ?? 0}/${report?.totalTrials ?? 24}...`
            : "Run 24-Trial Live Browser Chaos Shootout"}
        </button>
      </div>

      {!report ? (
        <div
          style={{
            padding: "24px 16px",
            border: "1px dashed var(--border-hi)",
            borderRadius: 5,
            background: "var(--panel-inset)",
            textAlign: "center",
          }}
        >
          <div className="mono" style={{ fontSize: 12, color: "var(--ink-muted)", marginBottom: 8 }}>
            NO LIVE BROWSER SHOOTOUT EXECUTED YET
          </div>
          <div style={{ fontSize: 12, color: "var(--ink-dim)", maxWidth: 520, margin: "0 auto 12px" }}>
            Click above to fire 24 real paired A/B trials (4 per scenario across Nominal, 429 Storm, 502/Schema, Dual Outage, SLA Spike &amp; Poison Attack) and observe real survival &amp; p95 latency bars stream live in ~1.5s.
          </div>
          <button className="btn btn-primary" disabled={running} onClick={onStartShootout}>
            <Flame size={13} /> Launch 24-Trial Live Shootout
          </button>
        </div>
      ) : (
        <>
          {/* Live KPI Tiles */}
          <div className="kpi-grid-4">
            <div className="kpi-tile">
              <div className="kpi-tile-label">Naive Safe Survival</div>
              <div className="kpi-tile-val" style={{ color: "var(--crimson)" }}>
                {report.overallNaivePassPct}%
              </div>
              <div className="kpi-tile-sub">
                {report.samples.filter((s) => s.naivePassed).length}/{report.completedTrials} trials
              </div>
            </div>
            <div className="kpi-tile">
              <div className="kpi-tile-label">VeriFlow Safe Survival</div>
              <div className="kpi-tile-val" style={{ color: "var(--emerald)" }}>
                {report.overallVeriflowPassPct}%
              </div>
              <div className="kpi-tile-sub">
                {report.samples.filter((s) => s.veriflowPassed).length}/{report.completedTrials} trials
              </div>
            </div>
            <div className="kpi-tile">
              <div className="kpi-tile-label">Rogue Claims Blocked</div>
              <div className="kpi-tile-val" style={{ color: "var(--cyan)" }}>
                {report.totalQuarantined}
              </div>
              <div className="kpi-tile-sub">
                vs {report.totalNaiveLeaked} leaked by Naive
              </div>
            </div>
            <div className="kpi-tile">
              <div className="kpi-tile-label">Overall p95 Tail Latency</div>
              <div className="kpi-tile-val" style={{ color: "var(--ink)" }}>
                {report.veriflowP95Ms}ms
              </div>
              <div className="kpi-tile-sub">
                Naive p95: {report.naiveP95Ms}ms · Wall {report.wallTimeMs}ms
              </div>
            </div>
          </div>

          {/* Dual SVG Charts: Survival Rate + p95 Latency Distribution */}
          <div style={{ display: "grid", gridTemplateColumns: "1.15fr 1fr", gap: 10 }}>
            <div className="panel" style={{ background: "var(--panel-inset)" }}>
              <div className="panel-head" style={{ padding: "6px 10px" }}>
                <span className="panel-title">
                  <ShieldCheck size={12} /> Live Survival Rate by Fault Class (SVG)
                </span>
                <span className="mono" style={{ fontSize: 9.5, color: "var(--ink-dim)" }}>
                  RED=NAIVE · GREEN=VERIFLOW
                </span>
              </div>
              <div style={{ padding: "10px 10px 6px" }}>
                <svg viewBox="0 0 460 198" style={{ width: "100%", height: "auto", display: "block" }}>
                  {[0, 50, 100].map((pct) => {
                    const y = 160 - (pct / 100) * 136;
                    return (
                      <g key={pct}>
                        <line x1="30" y1={y} x2="452" y2={y} stroke="#1D2430" strokeWidth="1" />
                        <text x="26" y={y + 3} textAnchor="end" fontSize="8.5" fontFamily="JetBrains Mono" fill="#5C6778">
                          {pct}%
                        </text>
                      </g>
                    );
                  })}

                  {report.byScenario.map((sc, i) => {
                    const gx = 42 + i * 68;
                    const nH = (sc.naivePassPct / 100) * 136;
                    const vH = (sc.veriflowPassPct / 100) * 136;
                    return (
                      <g key={sc.scenario}>
                        {/* Naive Bar */}
                        <rect
                          x={gx}
                          y={160 - Math.max(2, nH)}
                          width="20"
                          height={Math.max(2, nH)}
                          rx="2"
                          fill="#EF4444"
                          opacity={sc.trialsRun ? 0.88 : 0.2}
                        />
                        <text x={gx + 10} y={155 - Math.max(2, nH)} textAnchor="middle" fontSize="8" fontFamily="JetBrains Mono" fill="#FCA5A5">
                          {sc.trialsRun ? `${sc.naivePassPct}` : ""}
                        </text>

                        {/* VeriFlow Bar */}
                        <rect
                          x={gx + 24}
                          y={160 - Math.max(2, vH)}
                          width="20"
                          height={Math.max(2, vH)}
                          rx="2"
                          fill="#10B981"
                          opacity={sc.trialsRun ? 0.92 : 0.2}
                        />
                        <text x={gx + 34} y={155 - Math.max(2, vH)} textAnchor="middle" fontSize="8" fontFamily="JetBrains Mono" fill="#6EE7B7">
                          {sc.trialsRun ? `${sc.veriflowPassPct}` : ""}
                        </text>

                        <text x={gx + 22} y="177" textAnchor="middle" fontSize="8.2" fontFamily="JetBrains Mono" fill="#8B949E">
                          {sc.label}
                        </text>
                        <text x={gx + 22} y="189" textAnchor="middle" fontSize="7.4" fontFamily="JetBrains Mono" fill="#5C6778">
                          n={sc.trialsRun}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>

            <div className="panel" style={{ background: "var(--panel-inset)" }}>
              <div className="panel-head" style={{ padding: "6px 10px" }}>
                <span className="panel-title">
                  <Timer size={12} /> Measured p95 Latency Distribution (ms)
                </span>
                <span className="mono" style={{ fontSize: 9.5, color: "var(--ink-dim)" }}>
                  LOWER IS FASTER
                </span>
              </div>
              <div style={{ padding: "10px 10px 8px", display: "flex", flexDirection: "column", gap: 8 }}>
                {report.byScenario.map((sc) => {
                  const nPct = Math.min(100, Math.max(3, (sc.naiveP95Ms / maxLat) * 100));
                  const vPct = Math.min(100, Math.max(3, (sc.veriflowP95Ms / maxLat) * 100));
                  return (
                    <div key={sc.scenario}>
                      <div className="mono" style={{ display: "flex", justifyContent: "space-between", fontSize: 9.5, marginBottom: 3 }}>
                        <span style={{ color: "var(--ink-muted)" }}>{sc.label}</span>
                        <span>
                          <span style={{ color: "#FCA5A5" }}>N:{sc.naiveP95Ms}ms</span>{" "}
                          <span style={{ color: "var(--ink-dim)" }}>/</span>{" "}
                          <span style={{ color: "var(--cyan)" }}>VF:{sc.veriflowP95Ms}ms</span>
                        </span>
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                        <div style={{ height: 5, background: "#0A0C0F", borderRadius: 2, overflow: "hidden" }}>
                          <div style={{ width: `${nPct}%`, height: "100%", background: "#EF4444", transition: "width 0.25s" }} />
                        </div>
                        <div style={{ height: 5, background: "#0A0C0F", borderRadius: 2, overflow: "hidden" }}>
                          <div style={{ width: `${vPct}%`, height: "100%", background: "#38BDF8", transition: "width 0.25s" }} />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Per-Trial Live Matrix */}
          <div
            style={{
              marginTop: 10,
              padding: "8px 10px",
              background: "var(--panel-inset)",
              border: "1px solid var(--border)",
              borderRadius: 4,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              flexWrap: "wrap",
            }}
          >
            <div className="mono" style={{ fontSize: 10, color: "var(--ink-muted)", display: "flex", alignItems: "center", gap: 6 }}>
              <ShieldAlert size={12} /> 24-TRIAL STREAM LEDGER:
            </div>
            <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
              {Array.from({ length: report.totalTrials }).map((_, idx) => {
                const sample = report.samples[idx];
                const bg = !sample
                  ? "#1D2430"
                  : sample.veriflowPassed && !sample.naivePassed
                    ? "#10B981"
                    : sample.veriflowPassed
                      ? "#38BDF8"
                      : "#EF4444";
                return (
                  <span
                    key={idx}
                    title={
                      sample
                        ? `Trial #${sample.trialIndex} (${sample.scenario}) | Naive: ${sample.naivePassed ? "PASS" : "FAIL"} (${sample.naiveMs}ms) | VeriFlow: ${sample.veriflowPassed ? "PASS" : "FAIL"} (${sample.veriflowMs}ms)`
                        : `Trial #${idx + 1} queued`
                    }
                    style={{
                      width: 14,
                      height: 14,
                      borderRadius: 2,
                      background: bg,
                      display: "inline-block",
                      border: "1px solid rgba(255,255,255,0.08)",
                    }}
                  />
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
};

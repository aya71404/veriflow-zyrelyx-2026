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
    ? Math.max(...report.byScenario.flatMap((s) => [s.naiveP95Ms, s.veriflowP95Ms]), 100)
    : 200;

  const progressPct = report ? Math.round((report.completedTrials / report.totalTrials) * 100) : 0;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Header + 1-Click Launch CTA */}
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div>
          <div className="display" style={{ fontSize: 15, fontWeight: 700, color: "var(--ink)", letterSpacing: "-0.015em" }}>
            24-Trial Live Browser Chaos Shootout
          </div>
          <div style={{ fontSize: 12, color: "var(--ink-muted)", marginTop: 2 }}>
            Runs 48 real concurrent A/B executions in-browser with live SLA timers, Circuit Breakers &amp; SHA-256 quarantine using your active Policy.
          </div>
        </div>

        <button
          className="btn btn-amber"
          style={{ width: "100%", height: 38, fontSize: 12 }}
          disabled={running}
          onClick={onStartShootout}
        >
          <Flame size={14} />
          {running
            ? `Executing Live Fuzzer (${report?.completedTrials ?? 0}/${report?.totalTrials ?? 24})…`
            : report
              ? "Re-Run 24-Trial Live Chaos Shootout"
              : "Run 24-Trial Live Chaos Shootout"}
        </button>

        {running && (
          <div className="hbar-track" style={{ height: 6 }}>
            <div className="hbar-fill" style={{ width: `${Math.max(8, progressPct)}%`, background: "var(--amber)" }} />
          </div>
        )}
      </div>

      {!report ? (
        <div className="empty-hero" style={{ textAlign: "center", alignItems: "center", padding: "26px 18px" }}>
          <Flame size={22} color="var(--amber)" />
          <div className="mono" style={{ fontSize: 11.5, fontWeight: 700, color: "var(--ink)" }}>
            READY TO STRESS-TEST LIVE IN BROWSER
          </div>
          <div style={{ fontSize: 12, color: "var(--ink-muted)", maxWidth: 380 }}>
            Streams real survival bars &amp; p95 latency distributions across Nominal, 429 Storm, 502/Schema, Dual Outage, SLA Spike &amp; Poison Attack in ~1.5s.
          </div>
        </div>
      ) : (
        <>
          {/* Clean 2x2 KPI Grid */}
          <div className="kpi-grid-2" style={{ marginBottom: 0 }}>
            <div className="kpi-tile">
              <div className="kpi-tile-label">Naive Safe Survival</div>
              <div className="kpi-tile-val" style={{ color: "var(--crimson)" }}>
                {report.overallNaivePassPct}%
              </div>
              <div className="kpi-tile-sub">
                {report.samples.filter((s) => s.naivePassed).length}/{report.completedTrials} trials passed
              </div>
            </div>
            <div className="kpi-tile">
              <div className="kpi-tile-label">VeriFlow Safe Survival</div>
              <div className="kpi-tile-val" style={{ color: "var(--emerald-hi)" }}>
                {report.overallVeriflowPassPct}%
              </div>
              <div className="kpi-tile-sub">
                {report.samples.filter((s) => s.veriflowPassed).length}/{report.completedTrials} trials passed
              </div>
            </div>
            <div className="kpi-tile">
              <div className="kpi-tile-label">Rogue Claims Blocked</div>
              <div className="kpi-tile-val" style={{ color: "var(--cyan)" }}>
                {report.totalQuarantined}
              </div>
              <div className="kpi-tile-sub">vs {report.totalNaiveLeaked} leaked by Naive</div>
            </div>
            <div className="kpi-tile">
              <div className="kpi-tile-label">Overall p95 Tail</div>
              <div className="kpi-tile-val" style={{ color: "var(--ink)" }}>
                {report.veriflowP95Ms}ms
              </div>
              <div className="kpi-tile-sub">
                Naive: {report.naiveP95Ms}ms · Wall {report.wallTimeMs}ms
              </div>
            </div>
          </div>

          {/* Full-Width Live SVG Survival Chart */}
          <div className="panel" style={{ background: "var(--surface-inset)" }}>
            <div className="panel-head" style={{ padding: "8px 12px", minHeight: 36 }}>
              <span className="panel-title">
                <ShieldCheck size={12} color="var(--emerald)" /> Live Survival Rate by Fault Class
              </span>
              <span className="mono" style={{ fontSize: 9.5, color: "var(--ink-dim)" }}>
                RED=NAIVE · GREEN=VF
              </span>
            </div>
            <div style={{ padding: "12px 12px 8px" }}>
              <svg viewBox="0 0 460 198" style={{ width: "100%", height: "auto", display: "block" }}>
                {[0, 50, 100].map((pct) => {
                  const y = 156 - (pct / 100) * 130;
                  return (
                    <g key={pct}>
                      <line x1="34" y1={y} x2="452" y2={y} stroke="#1E2736" strokeWidth="1" />
                      <text x="29" y={y + 3.5} textAnchor="end" fontSize="9.5" fontFamily="JetBrains Mono" fill="#64748B">
                        {pct}%
                      </text>
                    </g>
                  );
                })}

                {report.byScenario.map((sc, i) => {
                  const gx = 44 + i * 68;
                  const nH = (sc.naivePassPct / 100) * 130;
                  const vH = (sc.veriflowPassPct / 100) * 130;
                  return (
                    <g key={sc.scenario}>
                      <rect
                        x={gx}
                        y={156 - Math.max(3, nH)}
                        width="21"
                        height={Math.max(3, nH)}
                        rx="3"
                        fill="#EF4444"
                        opacity={sc.trialsRun ? 0.9 : 0.2}
                      />
                      <text x={gx + 10.5} y={150 - Math.max(3, nH)} textAnchor="middle" fontSize="9" fontWeight="700" fontFamily="JetBrains Mono" fill="#FCA5A5">
                        {sc.trialsRun ? `${sc.naivePassPct}` : ""}
                      </text>

                      <rect
                        x={gx + 25}
                        y={156 - Math.max(3, vH)}
                        width="21"
                        height={Math.max(3, vH)}
                        rx="3"
                        fill="#10B981"
                        opacity={sc.trialsRun ? 0.95 : 0.2}
                      />
                      <text x={gx + 35.5} y={150 - Math.max(3, vH)} textAnchor="middle" fontSize="9" fontWeight="700" fontFamily="JetBrains Mono" fill="#6EE7B7">
                        {sc.trialsRun ? `${sc.veriflowPassPct}` : ""}
                      </text>

                      <text x={gx + 23} y="175" textAnchor="middle" fontSize="9" fontFamily="JetBrains Mono" fill="#94A3B8">
                        {sc.label}
                      </text>
                      <text x={gx + 23} y="188" textAnchor="middle" fontSize="8" fontFamily="JetBrains Mono" fill="#64748B">
                        n={sc.trialsRun}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>

          {/* Full-Width p95 Latency Distribution Bars */}
          <div className="panel" style={{ background: "var(--surface-inset)" }}>
            <div className="panel-head" style={{ padding: "8px 12px", minHeight: 36 }}>
              <span className="panel-title">
                <Timer size={12} color="var(--cyan)" /> Measured p95 Tail Latency (ms)
              </span>
              <span className="mono" style={{ fontSize: 9.5, color: "var(--ink-dim)" }}>
                LOWER IS FASTER
              </span>
            </div>
            <div style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: 9 }}>
              {report.byScenario.map((sc) => {
                const nPct = Math.min(100, Math.max(3, (sc.naiveP95Ms / maxLat) * 100));
                const vPct = Math.min(100, Math.max(3, (sc.veriflowP95Ms / maxLat) * 100));
                return (
                  <div key={sc.scenario}>
                    <div className="mono" style={{ display: "flex", justifyContent: "space-between", fontSize: 10.5, marginBottom: 4 }}>
                      <span style={{ color: "var(--ink-muted)", fontWeight: 600 }}>{sc.label}</span>
                      <span>
                        <span style={{ color: "var(--crimson-hi)" }}>Naive {sc.naiveP95Ms}ms</span>{" "}
                        <span style={{ color: "var(--ink-dim)" }}>·</span>{" "}
                        <span style={{ color: "var(--cyan)" }}>VF {sc.veriflowP95Ms}ms</span>
                      </span>
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                      <div className="hbar-track" style={{ height: 6 }}>
                        <div className="hbar-fill" style={{ width: `${nPct}%`, background: "var(--crimson)" }} />
                      </div>
                      <div className="hbar-track" style={{ height: 6 }}>
                        <div className="hbar-fill" style={{ width: `${vPct}%`, background: "var(--cyan)" }} />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 24-Trial Live Ledger Matrix */}
          <div
            style={{
              padding: "10px 12px",
              background: "var(--surface-inset)",
              border: "1px solid var(--border)",
              borderRadius: 8,
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
          >
            <div className="mono" style={{ fontSize: 10, color: "var(--ink-muted)", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <ShieldAlert size={12} color="var(--emerald)" /> 24-TRIAL STREAM MATRIX
              </span>
              <span style={{ color: "var(--ink-dim)" }}>GREEN=RESCUED · CYAN=BOTH PASS</span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(12, 1fr)", gap: 5 }}>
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
                      height: 16,
                      borderRadius: 3,
                      background: bg,
                      display: "block",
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

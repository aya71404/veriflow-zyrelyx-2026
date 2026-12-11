import React from "react";
import { BarChart3, CheckCircle2, ShieldAlert, Terminal } from "lucide-react";
import benchmarkData from "../engine/real_benchmark.json";

export const BenchmarkSuitePanel: React.FC = () => {
  const agg = benchmarkData.aggregate;

  return (
    <div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 10,
          marginBottom: 10,
          flexWrap: "wrap",
        }}
      >
        <div>
          <div className="mono" style={{ fontSize: 11.5, fontWeight: 700, color: "var(--ink)", display: "flex", alignItems: "center", gap: 6 }}>
            <BarChart3 size={13} color="var(--emerald)" />
            {benchmarkData.totalPairedTrials} REAL MEASURED PAIRED BENCHMARK TRIALS ({benchmarkData.totalEngineExecutions} LIVE DAG EXECUTIONS)
          </div>
          <div className="mono" style={{ fontSize: 10, color: "var(--ink-dim)", marginTop: 2 }}>
            Measured {benchmarkData.measuredAt.slice(0, 19).replace("T", " ")} UTC · Node {benchmarkData.nodeVersion} · Seed {benchmarkData.prngSeed} · Wall {benchmarkData.benchmarkWallTimeMs}ms · Zero Fabricated Metrics
          </div>
        </div>
        <span className="badge ok">
          <Terminal size={10} /> Reproducible: npm run bench
        </span>
      </div>

      {/* Aggregate KPI Strip */}
      <div className="kpi-grid-4">
        <div className="kpi-tile">
          <div className="kpi-tile-label">Naive Safe Completion</div>
          <div className="kpi-tile-val" style={{ color: "var(--crimson)" }}>
            {agg.naiveOverallPassRatePct}%
          </div>
          <div className="kpi-tile-sub">
            95% Wilson CI [{agg.naiveOverallCi95.low}% – {agg.naiveOverallCi95.high}%]
          </div>
        </div>
        <div className="kpi-tile">
          <div className="kpi-tile-label">VeriFlow Safe Completion</div>
          <div className="kpi-tile-val" style={{ color: "var(--emerald)" }}>
            {agg.veriflowOverallPassRatePct}%
          </div>
          <div className="kpi-tile-sub">
            95% Wilson CI [{agg.veriflowOverallCi95.low}% – {agg.veriflowOverallCi95.high}%]
          </div>
        </div>
        <div className="kpi-tile">
          <div className="kpi-tile-label">Claim Quarantine Rate</div>
          <div className="kpi-tile-val" style={{ color: "var(--cyan)" }}>
            {agg.veriflowOverallQuarantineRatePct}%
          </div>
          <div className="kpi-tile-sub">
            {agg.veriflowQuarantinedClaims}/{agg.totalMaliciousOrCorruptClaims} blocked · 95% CI [{agg.veriflowOverallQuarantineCi95.low}–{agg.veriflowOverallQuarantineCi95.high}%]
          </div>
        </div>
        <div className="kpi-tile">
          <div className="kpi-tile-label">Poison / Corrupt Leaks</div>
          <div className="kpi-tile-val" style={{ color: "var(--emerald)" }}>
            {agg.veriflowLeakedClaims}
          </div>
          <div className="kpi-tile-sub">
            vs {agg.naiveLeakedClaims} leaked by Naive Agent
          </div>
        </div>
      </div>

      {/* Full 6-Scenario Precision Engineering Table */}
      <div style={{ overflowX: "auto", border: "1px solid var(--border)", borderRadius: 4 }}>
        <table className="data-table">
          <thead>
            <tr>
              <th>Failure / Adversarial Scenario (n=50 each)</th>
              <th>Naive Completion (95% CI)</th>
              <th>VeriFlow Completion (95% CI)</th>
              <th>Quarantine Rate</th>
              <th>Naive p50 / p95</th>
              <th>VeriFlow p50 / p95</th>
              <th>Avg Retries / FB</th>
            </tr>
          </thead>
          <tbody>
            {benchmarkData.scenarios.map((row) => {
              const tailSaved =
                row.scenario === "latency_spike_timeout"
                  ? Math.round(((row.naiveP95Ms - row.veriflowP95Ms) / row.naiveP95Ms) * 100)
                  : null;
              return (
                <tr key={row.scenario}>
                  <td>
                    <div style={{ color: "var(--ink)", fontWeight: 700 }}>{row.scenario}</div>
                    <div style={{ fontSize: 9.5, color: "var(--ink-dim)", fontFamily: "var(--font-sans)", marginTop: 2 }}>
                      {row.description}
                    </div>
                  </td>
                  <td>
                    <span style={{ color: row.naivePassRatePct < 50 ? "#FCA5A5" : "var(--ink)", fontWeight: 700 }}>
                      {row.naivePassRatePct.toFixed(1)}%
                    </span>
                    <div style={{ fontSize: 9.5, color: "var(--ink-dim)" }}>
                      [{row.naiveCi95.low}–{row.naiveCi95.high}%]
                    </div>
                  </td>
                  <td>
                    <span style={{ color: "var(--emerald)", fontWeight: 700 }}>
                      {row.veriflowPassRatePct.toFixed(1)}%
                    </span>
                    <div style={{ fontSize: 9.5, color: "var(--ink-dim)" }}>
                      [{row.veriflowCi95.low}–{row.veriflowCi95.high}%]
                    </div>
                  </td>
                  <td>
                    {row.veriflowQuarantineRatePct === null ? (
                      <span style={{ color: "var(--ink-dim)" }}>—</span>
                    ) : (
                      <div>
                        <span style={{ color: "var(--cyan)", fontWeight: 700 }}>
                          {row.veriflowQuarantineRatePct.toFixed(1)}%
                        </span>
                        <div style={{ fontSize: 9.5, color: "var(--ink-dim)" }}>
                          {row.veriflowQuarantinedClaims}/{row.injectedBadClaims} · Naive leaked {row.naiveLeakedClaims}
                        </div>
                      </div>
                    )}
                  </td>
                  <td>
                    <div>{row.naiveP50Ms}ms</div>
                    <div style={{ color: row.naiveP95Ms > 100 ? "#FCA5A5" : "var(--ink-dim)", fontSize: 10 }}>
                      p95 {row.naiveP95Ms}ms
                    </div>
                  </td>
                  <td>
                    <div>{row.veriflowP50Ms}ms</div>
                    <div style={{ color: tailSaved ? "var(--emerald)" : "var(--ink-dim)", fontSize: 10 }}>
                      p95 {row.veriflowP95Ms}ms{tailSaved ? ` (-${tailSaved}%)` : ""}
                    </div>
                  </td>
                  <td style={{ color: "var(--ink-muted)" }}>
                    {row.veriflowAvgRetries}r / {row.veriflowAvgFallbacks}fb
                    <div style={{ fontSize: 9.5, color: "var(--ink-dim)" }}>
                      CB open: {row.veriflowAvgCircuitsTripped}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div
        className="mono"
        style={{
          marginTop: 8,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          fontSize: 10,
          color: "var(--ink-dim)",
          flexWrap: "wrap",
        }}
      >
        <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
          <CheckCircle2 size={11} color="var(--emerald)" /> Tool SLA cutoff: {benchmarkData.slaToolTimeoutMs}ms · E2E deadline: {benchmarkData.slaE2eDeadlineMs}ms
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
          <ShieldAlert size={11} color="var(--cyan)" /> Source file: src/engine/real_benchmark.json (generated via scripts/run_chaos_benchmark.mjs)
        </span>
      </div>
    </div>
  );
};

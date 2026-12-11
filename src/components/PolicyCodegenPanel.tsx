import React, { useState } from "react";
import { Check, Code2, Copy, Download, Shield, Sliders } from "lucide-react";
import { ResiliencePolicy } from "../engine/resilience";
import { generateProductionGuardCode } from "../engine/policyCodegen";

interface Props {
  policy: ResiliencePolicy;
  onChangePolicy: React.Dispatch<React.SetStateAction<ResiliencePolicy>>;
}

export const PolicyCodegenPanel: React.FC<Props> = ({ policy, onChangePolicy }) => {
  const [copied, setCopied] = useState(false);
  const code = generateProductionGuardCode(policy);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleDownload = () => {
    const blob = new Blob([code], { type: "text/typescript;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "veriflow.policy.ts";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Live Guardrail Policy Controls */}
      <div>
        <div className="section-head">
          <span className="section-label">
            <Sliders size={12} color="var(--cyan)" /> Runtime Guardrail Policy
          </span>
          <span className="mono" style={{ fontSize: 10, color: "var(--ink-dim)" }}>
            APPLIES TO NEXT RUN &amp; CODEGEN
          </span>
        </div>

        <div className="toggle-grid">
          <label className={`switch-card ${policy.enableResilience ? "active-ok" : "active-crimson"}`}>
            <div>
              <div className="mono" style={{ fontSize: 11, fontWeight: 700, color: "var(--ink)" }}>
                Guardrails {policy.enableResilience ? "ON" : "OFF"}
              </div>
              <div style={{ fontSize: 11, color: "var(--ink-muted)", marginTop: 2 }}>
                SLA + Backoff + Breaker + Fallback
              </div>
            </div>
            <input
              type="checkbox"
              checked={policy.enableResilience}
              onChange={(e) => onChangePolicy((p) => ({ ...p, enableResilience: e.target.checked }))}
              style={{ marginTop: 2, accentColor: "var(--emerald)", cursor: "pointer" }}
            />
          </label>

          <label className={`switch-card ${policy.failClosedStrict ? "active-ok" : "active-crimson"}`}>
            <div>
              <div className="mono" style={{ fontSize: 11, fontWeight: 700, color: "var(--ink)" }}>
                Fail-Closed {policy.failClosedStrict ? "STRICT" : "OFF"}
              </div>
              <div style={{ fontSize: 11, color: "var(--ink-muted)", marginTop: 2 }}>
                SHA-256 Quarantine + Quorum Lock
              </div>
            </div>
            <input
              type="checkbox"
              checked={policy.failClosedStrict}
              onChange={(e) => onChangePolicy((p) => ({ ...p, failClosedStrict: e.target.checked }))}
              style={{ marginTop: 2, accentColor: "var(--emerald)", cursor: "pointer" }}
            />
          </label>
        </div>

        <div className="slider-grid" style={{ marginBottom: 0 }}>
          <div className="policy-slider-card">
            <div className="policy-slider-head">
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
              onChange={(e) => onChangePolicy((p) => ({ ...p, timeoutMs: Number(e.target.value) }))}
            />
          </div>

          <div className="policy-slider-card">
            <div className="policy-slider-head">
              <span>Max Retries (Jitter)</span>
              <strong>{policy.maxRetries} retries</strong>
            </div>
            <input
              type="range"
              className="range-input"
              min={0}
              max={4}
              step={1}
              value={policy.maxRetries}
              onChange={(e) => onChangePolicy((p) => ({ ...p, maxRetries: Number(e.target.value) }))}
            />
          </div>

          <div className="policy-slider-card">
            <div className="policy-slider-head">
              <span>Circuit Trip Threshold</span>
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
                onChangePolicy((p) => ({ ...p, circuitFailureThreshold: Number(e.target.value) }))
              }
            />
          </div>

          <div className="policy-slider-card">
            <div className="policy-slider-head">
              <span>Min Evidence Quorum</span>
              <strong>{policy.minEvidenceQuorum} / 3</strong>
            </div>
            <input
              type="range"
              className="range-input"
              min={1}
              max={3}
              step={1}
              value={policy.minEvidenceQuorum}
              onChange={(e) => onChangePolicy((p) => ({ ...p, minEvidenceQuorum: Number(e.target.value) }))}
            />
          </div>
        </div>
      </div>

      {/* Live Synced Production Codegen */}
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div className="section-head" style={{ marginBottom: 0, flexWrap: "wrap" }}>
          <span className="section-label">
            <Code2 size={12} color="var(--emerald)" /> veriflow.policy.ts
          </span>
          <div style={{ display: "flex", gap: 6 }}>
            <button className="btn btn-sm" onClick={handleCopy}>
              {copied ? <Check size={12} color="var(--emerald)" /> : <Copy size={12} />}
              {copied ? "Copied" : "Copy"}
            </button>
            <button className="btn btn-sm btn-primary" onClick={handleDownload}>
              <Download size={12} /> Download .ts
            </button>
          </div>
        </div>

        <pre className="code-block">
          <code>{code}</code>
        </pre>

        <div className="mono" style={{ fontSize: 10.5, color: "var(--ink-dim)", display: "flex", alignItems: "center", gap: 6 }}>
          <Shield size={11} color="var(--emerald)" />
          Zero-dependency TypeScript guard module compiled live from your sliders above.
        </div>
      </div>
    </div>
  );
};

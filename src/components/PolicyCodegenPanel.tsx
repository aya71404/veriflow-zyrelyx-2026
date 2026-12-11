import React, { useState } from "react";
import { Check, Code2, Copy, Download } from "lucide-react";
import { ResiliencePolicy } from "../engine/resilience";
import { generateProductionGuardCode } from "../engine/policyCodegen";

interface Props {
  policy: ResiliencePolicy;
}

export const PolicyCodegenPanel: React.FC<Props> = ({ policy }) => {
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
    <div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          marginBottom: 10,
          flexWrap: "wrap",
        }}
      >
        <div>
          <div className="mono" style={{ fontSize: 11.5, fontWeight: 700, color: "var(--ink)", display: "flex", alignItems: "center", gap: 6 }}>
            <Code2 size={13} color="var(--cyan)" /> LIVE PRODUCTION GUARD CODEGEN — veriflow.policy.ts
          </div>
          <div style={{ fontSize: 11.5, color: "var(--ink-muted)", marginTop: 2 }}>
            Synced live to your Visual Policy Editor (SLA={policy.timeoutMs}ms · Retries={policy.maxRetries} · Breaker={policy.circuitFailureThreshold} · Quorum&gt;={policy.minEvidenceQuorum} · FailClosed={String(policy.failClosedStrict)}). Drop straight into any TypeScript agent stack.
          </div>
        </div>

        <div style={{ display: "flex", gap: 6 }}>
          <button className="btn btn-sm" onClick={handleCopy}>
            {copied ? <Check size={11} color="var(--emerald)" /> : <Copy size={11} />}
            {copied ? "Copied!" : "Copy Code"}
          </button>
          <button className="btn btn-sm btn-primary" onClick={handleDownload}>
            <Download size={11} /> Download veriflow.policy.ts
          </button>
        </div>
      </div>

      <pre className="code-block">
        <code>{code}</code>
      </pre>
    </div>
  );
};

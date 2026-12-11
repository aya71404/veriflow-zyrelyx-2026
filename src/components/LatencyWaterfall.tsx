import React from "react";
import { DagNodeState } from "../engine/orchestrator";

interface Props {
  nodes: DagNodeState[];
  totalMs: number;
}

export const LatencyWaterfall: React.FC<Props> = ({ nodes, totalMs }) => {
  if (nodes.length === 0) return null;
  const maxSpan = Math.max(totalMs, ...nodes.map((n) => n.latencyMs), 100);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {nodes.map((n) => {
        const pct = Math.max(4, Math.min(100, (n.latencyMs / maxSpan) * 100));
        const barColor =
          n.status === "failed"
            ? "#f43f5e"
            : n.status === "degraded"
              ? "#f59e0b"
              : n.status === "succeeded"
                ? "#10b981"
                : "#38bdf8";
        return (
          <div key={n.id} style={{ display: "grid", gridTemplateColumns: "155px 1fr 70px", alignItems: "center", gap: 10 }}>
            <span className="mono" style={{ fontSize: 11.5, color: "#cbd5e1", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {n.label.replace(" Agent", "")}
            </span>
            <div style={{ height: 14, background: "#060911", borderRadius: 999, overflow: "hidden", border: "1px solid #1e293b" }}>
              <div
                style={{
                  width: `${pct}%`,
                  height: "100%",
                  background: `linear-gradient(90deg, ${barColor}99, ${barColor})`,
                  borderRadius: 999,
                  transition: "width 0.35s ease",
                }}
              />
            </div>
            <span className="mono" style={{ fontSize: 11.5, color: "#94a3b8", textAlign: "right" }}>
              {n.latencyMs}ms
            </span>
          </div>
        );
      })}
    </div>
  );
};

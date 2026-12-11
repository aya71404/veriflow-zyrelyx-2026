import React from "react";
import { DagNodeState } from "../engine/orchestrator";

interface Props {
  nodes: DagNodeState[];
  totalMs: number;
  selectedNodeId: string | null;
  onSelectNode: (id: string) => void;
}

function barColor(status: DagNodeState["status"]) {
  switch (status) {
    case "failed":
    case "quarantined":
      return "#EF4444";
    case "degraded":
      return "#F59E0B";
    case "succeeded":
      return "#10B981";
    case "running":
      return "#38BDF8";
    default:
      return "#323D4F";
  }
}

export const LatencyWaterfall: React.FC<Props> = ({
  nodes,
  totalMs,
  selectedNodeId,
  onSelectNode,
}) => {
  if (nodes.length === 0) return null;
  const maxSpan = Math.max(
    totalMs,
    ...nodes.map((n) => n.startedAtMs + n.latencyMs),
    100
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {/* Axis header */}
      <div
        className="mono"
        style={{
          display: "grid",
          gridTemplateColumns: "148px 1fr 76px",
          gap: 10,
          fontSize: 9.5,
          color: "var(--ink-dim)",
          paddingBottom: 4,
          borderBottom: "1px solid var(--border)",
        }}
      >
        <span>SPAN / AGENT</span>
        <div style={{ display: "flex", justifyContent: "space-between" }}>
          <span>0ms</span>
          <span>{Math.round(maxSpan * 0.5)}ms</span>
          <span>{maxSpan}ms</span>
        </div>
        <span style={{ textAlign: "right" }}>DURATION</span>
      </div>

      {nodes.map((n) => {
        const leftPct = Math.min(96, Math.max(0, (n.startedAtMs / maxSpan) * 100));
        const widthPct =
          n.latencyMs > 0
            ? Math.max(2.5, Math.min(100 - leftPct, (n.latencyMs / maxSpan) * 100))
            : 0;
        const retries = n.events.filter((e) => e.status === "retrying").length;
        const color = barColor(n.status);
        const isSel = selectedNodeId === n.id;

        return (
          <div
            key={n.id}
            onClick={() => onSelectNode(n.id)}
            style={{
              display: "grid",
              gridTemplateColumns: "148px 1fr 76px",
              alignItems: "center",
              gap: 10,
              padding: "3px 4px",
              borderRadius: 3,
              cursor: "pointer",
              background: isSel ? "rgba(56,189,248,0.08)" : "transparent",
            }}
          >
            <div style={{ minWidth: 0 }}>
              <div
                className="mono"
                style={{
                  fontSize: 10.5,
                  color: isSel ? "var(--ink)" : "var(--ink-muted)",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                  fontWeight: isSel ? 700 : 500,
                }}
              >
                {n.label}
              </div>
              <div className="mono" style={{ fontSize: 9, color: "var(--ink-dim)" }}>
                {n.circuitState}
                {retries > 0 ? ` · ${retries}r` : ""}
                {n.quarantinedCount > 0 ? " · QUARANTINED" : ""}
              </div>
            </div>

            <div
              style={{
                position: "relative",
                height: 15,
                background: "#07090C",
                border: "1px solid #1C2330",
                borderRadius: 2,
                overflow: "hidden",
              }}
            >
              {/* Midpoint hairline */}
              <div
                style={{
                  position: "absolute",
                  left: "50%",
                  top: 0,
                  bottom: 0,
                  width: 1,
                  background: "rgba(139,148,158,0.12)",
                }}
              />
              {widthPct > 0 && (
                <div
                  style={{
                    position: "absolute",
                    left: `${leftPct}%`,
                    width: `${widthPct}%`,
                    top: 2,
                    bottom: 2,
                    background: color,
                    borderRadius: 2,
                    transition: "width 0.25s ease, left 0.25s ease",
                  }}
                />
              )}
            </div>

            <span
              className="mono"
              style={{
                fontSize: 10.5,
                textAlign: "right",
                color: n.status === "failed" || n.status === "quarantined" ? "#FCA5A5" : "var(--ink)",
                fontWeight: 600,
              }}
            >
              {n.latencyMs > 0 ? `${n.latencyMs}ms` : "—"}
            </span>
          </div>
        );
      })}
    </div>
  );
};

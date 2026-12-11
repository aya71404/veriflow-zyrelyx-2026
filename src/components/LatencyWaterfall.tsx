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
      return "#283344";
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
      {/* Axis Scale */}
      <div
        className="mono"
        style={{
          display: "grid",
          gridTemplateColumns: "184px minmax(0, 1fr) 74px",
          gap: 12,
          fontSize: 10,
          color: "var(--ink-dim)",
          padding: "0 8px 6px",
          borderBottom: "1px solid var(--border)",
          letterSpacing: "0.05em",
        }}
      >
        <span>SPAN / AGENT</span>
        <div style={{ display: "flex", justifyContent: "space-between" }}>
          <span>0ms</span>
          <span>{Math.round(maxSpan * 0.25)}ms</span>
          <span>{Math.round(maxSpan * 0.5)}ms</span>
          <span>{Math.round(maxSpan * 0.75)}ms</span>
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
              gridTemplateColumns: "184px minmax(0, 1fr) 74px",
              alignItems: "center",
              gap: 12,
              padding: "6px 8px",
              borderRadius: 6,
              cursor: "pointer",
              border: isSel ? "1px solid rgba(56,189,248,0.38)" : "1px solid transparent",
              background: isSel ? "rgba(56,189,248,0.08)" : "rgba(12,15,21,0.5)",
              transition: "background 0.12s ease, border-color 0.12s ease",
            }}
          >
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontSize: 12,
                  color: isSel ? "var(--ink)" : "#CBD5E1",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                  fontWeight: isSel ? 700 : 600,
                }}
              >
                {n.label}
              </div>
              <div className="mono" style={{ fontSize: 10, color: "var(--ink-dim)", marginTop: 1 }}>
                CB:{n.circuitState}
                {retries > 0 ? ` · ${retries}r` : ""}
                {n.quarantinedCount > 0 ? (
                  <span style={{ color: "var(--crimson-hi)" }}> · QUARANTINED</span>
                ) : n.status === "degraded" ? (
                  <span style={{ color: "var(--amber-hi)" }}> · FALLBACK</span>
                ) : null}
              </div>
            </div>

            <div
              style={{
                position: "relative",
                height: 18,
                background: "#080B10",
                border: "1px solid #1E2736",
                borderRadius: 4,
                overflow: "hidden",
              }}
            >
              {[25, 50, 75].map((tick) => (
                <div
                  key={tick}
                  style={{
                    position: "absolute",
                    left: `${tick}%`,
                    top: 0,
                    bottom: 0,
                    width: 1,
                    background: "rgba(148,163,184,0.09)",
                  }}
                />
              ))}
              {widthPct > 0 && (
                <div
                  style={{
                    position: "absolute",
                    left: `${leftPct}%`,
                    width: `${widthPct}%`,
                    top: 2.5,
                    bottom: 2.5,
                    background: color,
                    borderRadius: 3,
                    boxShadow: `0 0 10px ${color}44`,
                    transition: "width 0.25s ease, left 0.25s ease",
                  }}
                />
              )}
            </div>

            <span
              className="mono"
              style={{
                fontSize: 12,
                textAlign: "right",
                color:
                  n.status === "failed" || n.status === "quarantined"
                    ? "var(--crimson-hi)"
                    : n.status === "degraded"
                      ? "var(--amber-hi)"
                      : n.status === "succeeded"
                        ? "var(--emerald-hi)"
                        : "var(--ink-dim)",
                fontWeight: 700,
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

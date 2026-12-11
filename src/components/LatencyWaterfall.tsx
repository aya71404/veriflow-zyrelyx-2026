import React from "react";
import { DagNodeState } from "../engine/orchestrator";
import { AttemptSegment } from "../engine/resilience";

interface Props {
  nodes: DagNodeState[];
  totalMs: number;
  selectedNodeId: string | null;
  onSelectNode: (id: string) => void;
  onJumpToNodeFrame?: (nodeId: string) => void;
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

function segmentStyle(seg: AttemptSegment): React.CSSProperties {
  if (seg.kind === "backoff") {
    return {
      background:
        "repeating-linear-gradient(135deg, rgba(56, 189, 248, 0.9) 0px, rgba(56, 189, 248, 0.9) 4px, rgba(14, 116, 144, 0.36) 4px, rgba(14, 116, 144, 0.36) 8px)",
      border: "1px solid rgba(56, 189, 248, 0.72)",
      boxShadow: "0 0 8px rgba(56, 189, 248, 0.25)",
    };
  }
  if (seg.kind === "fallback") {
    return {
      background: seg.ok ? "#F59E0B" : "#EF4444",
      border: seg.ok ? "1px solid rgba(252, 211, 77, 0.65)" : "1px solid rgba(252, 165, 165, 0.65)",
      boxShadow: seg.ok ? "0 0 9px rgba(245, 158, 11, 0.38)" : "0 0 9px rgba(239, 68, 68, 0.38)",
    };
  }
  return {
    background: seg.ok ? "#10B981" : "#EF4444",
    boxShadow: seg.ok ? "0 0 9px rgba(16, 185, 129, 0.35)" : "0 0 9px rgba(239, 68, 68, 0.38)",
  };
}

function chipColor(seg: AttemptSegment): string {
  if (seg.kind === "backoff") return "var(--cyan)";
  if (seg.kind === "fallback") return seg.ok ? "var(--amber-hi)" : "var(--crimson-hi)";
  return seg.ok ? "var(--emerald-hi)" : "var(--crimson-hi)";
}

export const LatencyWaterfall: React.FC<Props> = ({
  nodes,
  totalMs,
  selectedNodeId,
  onSelectNode,
  onJumpToNodeFrame,
}) => {
  if (nodes.length === 0) return null;

  const attemptEnds = nodes.flatMap((n) => (n.attempts || []).map((a) => a.startMs + a.durationMs));
  const maxSpan = Math.max(
    totalMs,
    ...nodes.map((n) => n.startedAtMs + n.latencyMs),
    ...attemptEnds,
    100
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {/* Multi-Segment Sub-Bar Legend */}
      <div className="wf-legend mono">
        <div className="wf-legend-items">
          <span className="wf-legend-item">
            <span className="wf-swatch" style={{ background: "#10B981" }} />
            Primary OK
          </span>
          <span className="wf-legend-item">
            <span className="wf-swatch" style={{ background: "#EF4444" }} />
            Fail / 429 / Blocked
          </span>
          <span className="wf-legend-item">
            <span
              className="wf-swatch"
              style={{
                background:
                  "repeating-linear-gradient(135deg, rgba(56,189,248,0.9) 0 3px, rgba(14,116,144,0.35) 3px 6px)",
                border: "1px solid rgba(56,189,248,0.65)",
              }}
            />
            Full-Jitter Backoff
          </span>
          <span className="wf-legend-item">
            <span className="wf-swatch" style={{ background: "#F59E0B" }} />
            Fallback Mirror
          </span>
        </div>
        <span style={{ color: "var(--ink-dim)" }}>CLICK ROW → JUMP WAL FRAME</span>
      </div>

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
        const attempts = n.attempts || [];
        const hasSegments = attempts.length > 0;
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
            onClick={() => {
              onSelectNode(n.id);
              onJumpToNodeFrame?.(n.id);
            }}
            title={`Click to select ${n.label} & jump Flight Recorder to its key WAL frame`}
            style={{
              display: "grid",
              gridTemplateColumns: "184px minmax(0, 1fr) 74px",
              alignItems: "center",
              gap: 12,
              padding: "6px 8px",
              borderRadius: 6,
              cursor: "pointer",
              border: isSel ? "1px solid rgba(56,189,248,0.42)" : "1px solid transparent",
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

            <div style={{ display: "flex", flexDirection: "column", gap: 3, minWidth: 0 }}>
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

                {hasSegments ? (
                  attempts.map((seg, idx) => {
                    const segLeft = Math.min(97.5, Math.max(0, (seg.startMs / maxSpan) * 100));
                    const segWidth = Math.max(
                      1.8,
                      Math.min(100 - segLeft, (seg.durationMs / maxSpan) * 100)
                    );
                    return (
                      <div
                        key={idx}
                        title={`${seg.label || seg.kind} · +${seg.startMs}ms (${seg.durationMs}ms)`}
                        style={{
                          position: "absolute",
                          left: `${segLeft}%`,
                          width: `${segWidth}%`,
                          top: 2.5,
                          bottom: 2.5,
                          borderRadius: 2.5,
                          transition: "width 0.22s ease, left 0.22s ease",
                          ...segmentStyle(seg),
                        }}
                      />
                    );
                  })
                ) : widthPct > 0 ? (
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
                ) : null}
              </div>

              {attempts.length > 1 && (
                <div className="wf-seg-trace mono">
                  {attempts.map((seg, idx) => {
                    const segLabel = seg.label || seg.kind;
                    const hasMs = /\b\d+ms$/i.test(segLabel.trim());
                    return (
                      <React.Fragment key={idx}>
                        {idx > 0 && <span style={{ color: "var(--ink-dim)" }}>→</span>}
                        <span style={{ color: chipColor(seg) }}>
                          [{hasMs ? segLabel : `${segLabel} ${seg.durationMs}ms`}]
                        </span>
                      </React.Fragment>
                    );
                  })}
                </div>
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

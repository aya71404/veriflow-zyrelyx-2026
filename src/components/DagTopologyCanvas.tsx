import React from "react";
import { DagNodeState } from "../engine/orchestrator";
import {
  NodeFaultMode,
  SabotageNodeId,
} from "../engine/resilience";

interface Props {
  nodes: DagNodeState[];
  nodeFaults: Record<SabotageNodeId, NodeFaultMode>;
  selectedNodeId: string | null;
  isReplaying: boolean;
  onSelectNode: (id: string) => void;
  onCycleNodeFault: (id: SabotageNodeId) => void;
}

const SABOTAGE_IDS = new Set<string>(["wiki", "hn", "github", "verifier"]);

const LAYOUT: Record<string, { x: number; y: number; w: number; h: number }> = {
  planner: { x: 90, y: 206, w: 156, h: 88 },
  wiki: { x: 342, y: 92, w: 222, h: 98 },
  hn: { x: 342, y: 206, w: 222, h: 98 },
  github: { x: 342, y: 320, w: 222, h: 98 },
  verifier: { x: 630, y: 206, w: 210, h: 104 },
  synthesizer: { x: 870, y: 206, w: 156, h: 88 },
};

const EDGES: [string, string][] = [
  ["planner", "wiki"],
  ["planner", "hn"],
  ["planner", "github"],
  ["wiki", "verifier"],
  ["hn", "verifier"],
  ["github", "verifier"],
  ["verifier", "synthesizer"],
];

const SHORT_FAULT_LABEL: Record<NodeFaultMode, string> = {
  HEALTHY: "HEALTHY",
  RATE_LIMIT_429: "HTTP 429",
  OUTAGE_TIMEOUT: "OUTAGE",
  ROGUE_INJECTION: "ROGUE",
};

const STATUS_DISPLAY: Record<DagNodeState["status"], string> = {
  idle: "STANDBY",
  running: "EXECUTING",
  succeeded: "VERIFIED",
  degraded: "FALLBACK",
  quarantined: "QUARANTINED",
  failed: "FAILED",
};

function statusStyle(status: DagNodeState["status"], armedFault: NodeFaultMode) {
  switch (status) {
    case "running":
      return {
        stroke: "#38BDF8",
        halo: "rgba(56, 189, 248, 0.35)",
        fill: "#0E1824",
        led: "#38BDF8",
        text: "#7DD3FC",
        filter: "url(#vf-halo-cyan)",
      };
    case "succeeded":
      return {
        stroke: "#10B981",
        halo: "rgba(16, 185, 129, 0.34)",
        fill: "#0B1915",
        led: "#10B981",
        text: "#6EE7B7",
        filter: "url(#vf-halo-emerald)",
      };
    case "degraded":
      return {
        stroke: "#F59E0B",
        halo: "rgba(245, 158, 11, 0.36)",
        fill: "#1B160B",
        led: "#F59E0B",
        text: "#FCD34D",
        filter: "url(#vf-halo-amber)",
      };
    case "quarantined":
      return {
        stroke: "#EF4444",
        halo: "rgba(239, 68, 68, 0.45)",
        fill: "#1E0E12",
        led: "#EF4444",
        text: "#FCA5A5",
        filter: "url(#vf-halo-crimson)",
      };
    case "failed":
      return {
        stroke: "#EF4444",
        halo: "rgba(239, 68, 68, 0.45)",
        fill: "#200D11",
        led: "#EF4444",
        text: "#FCA5A5",
        filter: "url(#vf-halo-crimson)",
      };
    default: {
      if (armedFault === "ROGUE_INJECTION" || armedFault === "OUTAGE_TIMEOUT") {
        return {
          stroke: "rgba(239, 68, 68, 0.52)",
          halo: "rgba(239, 68, 68, 0.14)",
          fill: "#14131A",
          led: "#EF4444",
          text: "#FCA5A5",
          filter: undefined,
        };
      }
      if (armedFault === "RATE_LIMIT_429") {
        return {
          stroke: "rgba(245, 158, 11, 0.52)",
          halo: "rgba(245, 158, 11, 0.14)",
          fill: "#151519",
          led: "#F59E0B",
          text: "#FCD34D",
          filter: undefined,
        };
      }
      return {
        stroke: "#2A3444",
        halo: "none",
        fill: "#12161E",
        led: "#64748B",
        text: "#94A3B8",
        filter: undefined,
      };
    }
  }
}

function faultPillColors(mode: NodeFaultMode) {
  if (mode === "HEALTHY") {
    return { bg: "rgba(16,185,129,0.14)", stroke: "rgba(16,185,129,0.5)", text: "#34D399" };
  }
  if (mode === "RATE_LIMIT_429") {
    return { bg: "rgba(245,158,11,0.18)", stroke: "rgba(245,158,11,0.7)", text: "#FBBF24" };
  }
  return { bg: "rgba(239,68,68,0.2)", stroke: "rgba(239,68,68,0.8)", text: "#FCA5A5" };
}

function breakerColors(state: DagNodeState["circuitState"]) {
  if (state === "OPEN") {
    return { bg: "rgba(239,68,68,0.22)", stroke: "#EF4444", text: "#FCA5A5", dot: "#EF4444" };
  }
  if (state === "HALF_OPEN") {
    return { bg: "rgba(245,158,11,0.2)", stroke: "#F59E0B", text: "#FCD34D", dot: "#F59E0B" };
  }
  return { bg: "#0C1017", stroke: "#283344", text: "#94A3B8", dot: "#10B981" };
}

export const DagTopologyCanvas: React.FC<Props> = ({
  nodes,
  nodeFaults,
  selectedNodeId,
  isReplaying,
  onSelectNode,
  onCycleNodeFault,
}) => {
  const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));

  return (
    <div className="dag-frame">
      <svg
        viewBox="0 0 960 408"
        style={{ width: "100%", minHeight: 360, height: "auto", display: "block" }}
        role="img"
        aria-label="VeriFlow Interactive Multi-Agent DAG Topology"
      >
        <defs>
          <pattern id="vf-grid-dots" width="24" height="24" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r="1" fill="rgba(148,163,184,0.12)" />
          </pattern>
          <filter id="vf-led-glow" x="-60%" y="-60%" width="220%" height="220%">
            <feGaussianBlur stdDeviation="2.6" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <filter id="vf-halo-emerald" x="-15%" y="-20%" width="130%" height="140%">
            <feDropShadow dx="0" dy="0" stdDeviation="6" floodColor="#10B981" floodOpacity="0.32" />
          </filter>
          <filter id="vf-halo-amber" x="-15%" y="-20%" width="130%" height="140%">
            <feDropShadow dx="0" dy="0" stdDeviation="6" floodColor="#F59E0B" floodOpacity="0.34" />
          </filter>
          <filter id="vf-halo-crimson" x="-15%" y="-20%" width="130%" height="140%">
            <feDropShadow dx="0" dy="0" stdDeviation="7" floodColor="#EF4444" floodOpacity="0.44" />
          </filter>
          <filter id="vf-halo-cyan" x="-15%" y="-20%" width="130%" height="140%">
            <feDropShadow dx="0" dy="0" stdDeviation="6" floodColor="#38BDF8" floodOpacity="0.38" />
          </filter>
        </defs>

        <rect width="960" height="408" fill="#080B10" />
        <rect width="960" height="408" fill="url(#vf-grid-dots)" />

        {/* Subtle Stage Header Band */}
        <line x1="0" y1="30" x2="960" y2="30" stroke="#1A212E" strokeWidth="1" />
        <text x="90" y="19" textAnchor="middle" fontSize="10" fontWeight="700" fontFamily="JetBrains Mono" fill="#64748B" letterSpacing="0.08em">
          01 · PLANNER
        </text>
        <text x="342" y="19" textAnchor="middle" fontSize="10" fontWeight="700" fontFamily="JetBrains Mono" fill="#94A3B8" letterSpacing="0.08em">
          02 · CIRCUIT-GUARDED WORKERS (CLICK TO SABOTAGE)
        </text>
        <text x="630" y="19" textAnchor="middle" fontSize="10" fontWeight="700" fontFamily="JetBrains Mono" fill="#94A3B8" letterSpacing="0.08em">
          03 · SKEPTIC PROVENANCE GATE
        </text>
        <text x="870" y="19" textAnchor="middle" fontSize="10" fontWeight="700" fontFamily="JetBrains Mono" fill="#64748B" letterSpacing="0.08em">
          04 · SYNTHESIS
        </text>

        {/* Directed Cubic-Bézier Telemetry Conduits & Fallback Bypass Arcs */}
        {EDGES.map(([fromId, toId], idx) => {
          const a = LAYOUT[fromId];
          const b = LAYOUT[toId];
          const x1 = a.x + a.w / 2;
          const y1 = a.y;
          const x2 = b.x - b.w / 2;
          const y2 = b.y;
          const c1x = x1 + (x2 - x1) * 0.52;
          const c2x = x2 - (x2 - x1) * 0.52;
          const midX = (x1 + x2) / 2;
          const d = `M ${x1} ${y1} C ${c1x} ${y1}, ${c2x} ${y2}, ${x2} ${y2}`;

          const fromNode = byId[fromId];
          const toNode = byId[toId];

          const isQuarantinedEdge = fromNode?.status === "quarantined" && toId === "verifier";
          const isFallbackReroute =
            (fromNode?.status === "degraded" || fromNode?.circuitState === "OPEN") && toId === "verifier";
          const isFailed = fromNode?.status === "failed" || toNode?.status === "failed";
          const isFlowing =
            fromNode?.status === "running" ||
            fromNode?.status === "succeeded" ||
            fromNode?.status === "degraded" ||
            fromNode?.status === "quarantined";

          const edgeStroke = isQuarantinedEdge
            ? "rgba(239, 68, 68, 0.9)"
            : isFailed
              ? "rgba(239, 68, 68, 0.55)"
              : isFallbackReroute
                ? "rgba(245, 158, 11, 0.85)"
                : fromNode?.status === "succeeded"
                  ? "rgba(16, 185, 129, 0.8)"
                  : fromNode?.status === "running"
                    ? "rgba(56, 189, 248, 0.85)"
                    : "rgba(100, 116, 139, 0.34)";

          const bypassArcY = fromId === "wiki" ? y1 - 30 : fromId === "github" ? y1 + 30 : y1 + 34;
          const bypassD = `M ${x1} ${y1 + 14} Q ${midX} ${bypassArcY}, ${x2} ${y2 + 12}`;

          return (
            <g key={idx}>
              <path
                d={d}
                fill="none"
                stroke={edgeStroke}
                strokeWidth={isFlowing ? 2.4 : 1.5}
                strokeDasharray={isQuarantinedEdge ? "5 4" : isFallbackReroute ? "7 4" : undefined}
              />

              {/* Animated live telemetry pulse */}
              {isFlowing && !isFailed && !isQuarantinedEdge && (
                <circle
                  r="3.5"
                  fill={isFallbackReroute ? "#FBBF24" : fromNode?.status === "succeeded" ? "#34D399" : "#38BDF8"}
                  filter="url(#vf-led-glow)"
                >
                  <animateMotion dur={`${1.25 + (idx % 3) * 0.25}s`} repeatCount="indefinite" path={d} />
                </circle>
              )}

              {/* Quarantined rogue payload interception shield */}
              {isQuarantinedEdge && (
                <g transform={`translate(${midX - 12}, ${(y1 + y2) / 2 - 12})`}>
                  <rect width="24" height="24" rx="5" fill="#2A0E12" stroke="#EF4444" strokeWidth="1.6" />
                  <path d="M 7 7 L 17 17 M 17 7 L 7 17" stroke="#FCA5A5" strokeWidth="2.1" strokeLinecap="round" />
                </g>
              )}

              {/* Deterministic Fallback Bypass Conduit */}
              {(isFallbackReroute || isQuarantinedEdge) && fromNode?.payload?.isFallback && (
                <>
                  <path
                    d={bypassD}
                    fill="none"
                    stroke="#F59E0B"
                    strokeWidth="2"
                    strokeDasharray="6 3"
                  />
                  <circle r="3.2" fill="#FBBF24" filter="url(#vf-led-glow)">
                    <animateMotion dur="1.45s" repeatCount="indefinite" path={bypassD} />
                  </circle>
                </>
              )}
            </g>
          );
        })}

        {/* Interactive Nodes */}
        {nodes.map((node) => {
          const box = LAYOUT[node.id];
          if (!box) return null;
          const { x, y, w, h } = box;
          const isSabotageable = SABOTAGE_IDS.has(node.id);
          const isSelected = selectedNodeId === node.id;
          const armedFault: NodeFaultMode = isSabotageable
            ? (node.faultMode ?? nodeFaults[node.id as SabotageNodeId] ?? "HEALTHY")
            : "HEALTHY";
          const st = statusStyle(node.status, armedFault);
          const fp = faultPillColors(armedFault);
          const cb = breakerColors(node.circuitState);
          const hasQuarantine = node.quarantinedCount > 0;
          const isFallbackActive = node.status === "degraded";

          return (
            <g
              key={node.id}
              className="dag-node-group"
              transform={`translate(${x - w / 2}, ${y - h / 2})`}
              onClick={() => {
                onSelectNode(node.id);
                if (isSabotageable && !isReplaying) {
                  onCycleNodeFault(node.id as SabotageNodeId);
                }
              }}
            >
              <title>
                {isSabotageable
                  ? isReplaying
                    ? `${node.label} (Replay Snapshot — click to highlight)`
                    : `${node.label} · Click to cycle fault injector (Current: ${SHORT_FAULT_LABEL[armedFault]})`
                  : `${node.label} (${STATUS_DISPLAY[node.status]})`}
              </title>

              {/* Outer Selection Ring */}
              {isSelected && (
                <rect
                  x="-4"
                  y="-4"
                  width={w + 8}
                  height={h + 8}
                  rx="11"
                  fill="none"
                  stroke="#38BDF8"
                  strokeWidth="1.4"
                  opacity="0.8"
                />
              )}

              {/* Primary Node Card Body with Color-Coded State Halo */}
              <rect
                className="dag-node-body"
                width={w}
                height={h}
                rx="8"
                fill={st.fill}
                stroke={st.stroke}
                strokeWidth={node.status === "idle" ? 1.4 : 1.9}
                filter={st.filter}
              />

              {/* Top Telemetry Header Row */}
              <circle
                cx="14"
                cy="16"
                r="4"
                fill={st.led}
                filter={node.status !== "idle" ? "url(#vf-led-glow)" : undefined}
              />
              <text x="24" y="19.5" fontSize="9.5" fontWeight="700" fontFamily="JetBrains Mono" fill={st.text} letterSpacing="0.04em">
                {STATUS_DISPLAY[node.status]}
              </text>
              <text
                x={w - 12}
                y="19.5"
                textAnchor="end"
                fontSize="10"
                fontWeight="600"
                fontFamily="JetBrains Mono"
                fill="#94A3B8"
              >
                {node.latencyMs > 0 ? `${node.latencyMs}ms` : "—"}
              </text>

              {/* Bold Legible Node Title (13.5–14px) */}
              <text
                x="13"
                y="42"
                fontSize={isSabotageable ? "13.5" : "13.5"}
                fontWeight="700"
                fontFamily="Space Grotesk, Inter, sans-serif"
                fill="#F8FAFC"
                letterSpacing="-0.015em"
              >
                {node.id === "synthesizer" ? "Synthesizer" : node.label}
              </text>

              {isSabotageable ? (
                <>
                  {/* Circuit Breaker FSM Pill + Failure Counter */}
                  <g transform="translate(12, 53)">
                    <rect
                      width={Math.floor((w - 30) * 0.52)}
                      height="21"
                      rx="4"
                      fill={cb.bg}
                      stroke={cb.stroke}
                      strokeWidth="1"
                    />
                    <circle cx="9" cy="10.5" r="2.6" fill={cb.dot} />
                    <text
                      x="17"
                      y="14"
                      fontSize="9.2"
                      fontWeight="700"
                      fontFamily="JetBrains Mono"
                      fill={cb.text}
                    >
                      {node.circuitState === "HALF_OPEN"
                        ? "HALF_OPEN"
                        : `${node.circuitState} ${node.failureCount}/${node.failureThreshold}`}
                    </text>
                  </g>

                  {/* 1-Click Fault Cycling Pill */}
                  <g transform={`translate(${18 + Math.floor((w - 30) * 0.52)}, 53)`}>
                    <rect
                      width={w - 30 - Math.floor((w - 30) * 0.52)}
                      height="21"
                      rx="4"
                      fill={fp.bg}
                      stroke={fp.stroke}
                      strokeWidth="1.1"
                    />
                    <text
                      x={(w - 30 - Math.floor((w - 30) * 0.52)) / 2}
                      y="14"
                      textAnchor="middle"
                      fontSize="9.2"
                      fontWeight="700"
                      fontFamily="JetBrains Mono"
                      fill={fp.text}
                    >
                      {SHORT_FAULT_LABEL[armedFault]}
                    </text>
                  </g>

                  {/* Bottom Telemetry / Quarantine Banner */}
                  {hasQuarantine ? (
                    <g transform={`translate(12, ${h - 19})`}>
                      <rect
                        width={w - 24}
                        height="14"
                        rx="3"
                        fill="rgba(239,68,68,0.22)"
                        stroke="rgba(239,68,68,0.65)"
                        strokeWidth="0.9"
                      />
                      <text
                        x={(w - 24) / 2}
                        y="10.2"
                        textAnchor="middle"
                        fontSize="8.5"
                        fontWeight="700"
                        fontFamily="JetBrains Mono"
                        fill="#FCA5A5"
                      >
                        SHIELD: {node.quarantinedCount} ROGUE QUARANTINED
                      </text>
                    </g>
                  ) : isFallbackActive ? (
                    <text x="13" y={h - 9} fontSize="8.8" fontWeight="600" fontFamily="JetBrains Mono" fill="#FBBF24">
                      REROUTED · SECONDARY MIRROR VERIFIED
                    </text>
                  ) : (
                    <text x="13" y={h - 9} fontSize="8.8" fontFamily="JetBrains Mono" fill="#64748B">
                      {isReplaying ? "REPLAY SNAPSHOT" : "CLICK NODE TO CYCLE FAULT"}
                    </text>
                  )}
                </>
              ) : (
                <text x="13" y="66" fontSize="9.5" fontWeight="600" fontFamily="JetBrains Mono" fill="#94A3B8">
                  {node.id === "planner"
                    ? "SLA DAG DISPATCH"
                    : node.status === "failed"
                      ? "FAIL-CLOSED HALT"
                      : "SHA-256 CITED BRIEF"}
                </text>
              )}
            </g>
          );
        })}

        {/* Clean Bottom Legend */}
        <g transform="translate(16, 391)">
          <circle cx="5" cy="0" r="3.5" fill="#10B981" />
          <text x="14" y="3.5" fontSize="9.5" fontFamily="JetBrains Mono" fill="#94A3B8">
            VERIFIED PRIMARY
          </text>
          <line x1="138" y1="0" x2="158" y2="0" stroke="#F59E0B" strokeWidth="2.2" strokeDasharray="5 3" />
          <text x="166" y="3.5" fontSize="9.5" fontFamily="JetBrains Mono" fill="#94A3B8">
            FALLBACK REROUTE
          </text>
          <rect x="296" y="-4.5" width="9" height="9" rx="2" fill="#2A0E12" stroke="#EF4444" strokeWidth="1.4" />
          <text x="312" y="3.5" fontSize="9.5" fontFamily="JetBrains Mono" fill="#FCA5A5">
            QUARANTINED ATTACK
          </text>
          <text x="928" y="3.5" textAnchor="end" fontSize="9.5" fontFamily="JetBrains Mono" fill="#64748B">
            {isReplaying ? "TIME-TRAVEL REPLAY ACTIVE" : "ZERO-KEY LIVE PUBLIC APIS · WIKIPEDIA · HN · GITHUB"}
          </text>
        </g>
      </svg>
    </div>
  );
};

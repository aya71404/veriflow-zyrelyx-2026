import React from "react";
import { DagNodeState } from "../engine/orchestrator";
import {
  NODE_FAULT_META,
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

const LAYOUT: Record<string, { x: number; y: number }> = {
  planner: { x: 98, y: 170 },
  wiki: { x: 348, y: 66 },
  hn: { x: 348, y: 170 },
  github: { x: 348, y: 274 },
  verifier: { x: 616, y: 170 },
  synthesizer: { x: 856, y: 170 },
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

function statusStyle(status: DagNodeState["status"]) {
  switch (status) {
    case "running":
      return { stroke: "#38BDF8", fill: "#0F1722", led: "#38BDF8", text: "#7DD3FC" };
    case "succeeded":
      return { stroke: "#10B981", fill: "#0C1814", led: "#10B981", text: "#6EE7B7" };
    case "degraded":
      return { stroke: "#F59E0B", fill: "#1A150B", led: "#F59E0B", text: "#FCD34D" };
    case "quarantined":
      return { stroke: "#EF4444", fill: "#1C0E11", led: "#EF4444", text: "#FCA5A5" };
    case "failed":
      return { stroke: "#EF4444", fill: "#1E0D10", led: "#EF4444", text: "#FCA5A5" };
    default:
      return { stroke: "#283241", fill: "#11151B", led: "#5C6778", text: "#8B949E" };
  }
}

function faultPillColors(mode: NodeFaultMode) {
  if (mode === "HEALTHY") {
    return { bg: "rgba(16,185,129,0.12)", stroke: "rgba(16,185,129,0.45)", text: "#10B981" };
  }
  if (mode === "RATE_LIMIT_429") {
    return { bg: "rgba(245,158,11,0.16)", stroke: "rgba(245,158,11,0.65)", text: "#F59E0B" };
  }
  return { bg: "rgba(239,68,68,0.18)", stroke: "rgba(239,68,68,0.75)", text: "#FCA5A5" };
}

function breakerBadgeColors(state: DagNodeState["circuitState"]) {
  if (state === "OPEN") return { bg: "rgba(239,68,68,0.22)", stroke: "#EF4444", text: "#FCA5A5" };
  if (state === "HALF_OPEN") return { bg: "rgba(245,158,11,0.2)", stroke: "#F59E0B", text: "#FCD34D" };
  return { bg: "#0C0F14", stroke: "#26303E", text: "#8B949E" };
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
      <svg viewBox="0 0 960 342" style={{ width: "100%", height: "auto", display: "block" }}>
        <defs>
          <pattern id="vf-micro-grid" width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M 20 0 L 0 0 0 20" fill="none" stroke="rgba(139,148,158,0.065)" strokeWidth="1" />
          </pattern>
          <filter id="vf-led-glow">
            <feGaussianBlur stdDeviation="2.4" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <rect width="960" height="342" fill="#07090C" />
        <rect width="960" height="342" fill="url(#vf-micro-grid)" />

        {/* Stage Axis Header Band */}
        <line x1="0" y1="26" x2="960" y2="26" stroke="#181F29" strokeWidth="1" />
        <text x="98" y="17" textAnchor="middle" fontSize="9" fontWeight="700" fontFamily="JetBrains Mono" fill="#5C6778">
          01 // PLANNER
        </text>
        <text x="348" y="17" textAnchor="middle" fontSize="9" fontWeight="700" fontFamily="JetBrains Mono" fill="#8B949E">
          02 // CIRCUIT-GUARDED WORKERS (CLICK NODE TO SABOTAGE)
        </text>
        <text x="616" y="17" textAnchor="middle" fontSize="9" fontWeight="700" fontFamily="JetBrains Mono" fill="#8B949E">
          03 // SKEPTIC PROVENANCE GATE
        </text>
        <text x="856" y="17" textAnchor="middle" fontSize="9" fontWeight="700" fontFamily="JetBrains Mono" fill="#5C6778">
          04 // SYNTHESIS
        </text>

        {/* Directed Edges + Deterministic Reroute Bypass Conduits */}
        {EDGES.map(([fromId, toId], idx) => {
          const a = LAYOUT[fromId];
          const b = LAYOUT[toId];
          const fromW = fromId === "planner" || fromId === "synthesizer" ? 74 : 92;
          const toW = toId === "planner" || toId === "synthesizer" ? 74 : 92;
          const x1 = a.x + fromW;
          const y1 = a.y;
          const x2 = b.x - toW;
          const y2 = b.y;
          const midX = (x1 + x2) / 2;
          const d = `M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`;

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
            ? "rgba(239, 68, 68, 0.85)"
            : isFailed
              ? "rgba(239, 68, 68, 0.55)"
              : isFallbackReroute
                ? "rgba(245, 158, 11, 0.8)"
                : fromNode?.status === "succeeded"
                  ? "rgba(16, 185, 129, 0.72)"
                  : fromNode?.status === "running"
                    ? "rgba(56, 189, 248, 0.75)"
                    : "rgba(92, 103, 120, 0.34)";

          // Secondary deterministic fallback bypass arc when a worker circuit trips or quarantines
          const bypassArcY = fromId === "wiki" ? y1 - 24 : fromId === "github" ? y1 + 24 : y1 + 28;
          const bypassD = `M ${x1} ${y1 + 12} Q ${midX} ${bypassArcY}, ${x2} ${y2 + 8}`;

          return (
            <g key={idx}>
              <path
                d={d}
                fill="none"
                stroke={edgeStroke}
                strokeWidth={isFlowing ? 2 : 1.3}
                strokeDasharray={isQuarantinedEdge ? "4 4" : isFallbackReroute ? "6 4" : undefined}
              />

              {/* Animated telemetry packet on primary conduit */}
              {isFlowing && !isFailed && !isQuarantinedEdge && (
                <circle r="3" fill={isFallbackReroute ? "#F59E0B" : "#38BDF8"} filter="url(#vf-led-glow)">
                  <animateMotion dur={`${1.35 + (idx % 3) * 0.28}s`} repeatCount="indefinite" path={d} />
                </circle>
              )}

              {/* Quarantined rogue payload interception marker */}
              {isQuarantinedEdge && (
                <g transform={`translate(${midX - 10}, ${(y1 + y2) / 2 - 10})`}>
                  <rect width="20" height="20" rx="3" fill="#2A0E12" stroke="#EF4444" strokeWidth="1.4" />
                  <path d="M 6 6 L 14 14 M 14 6 L 6 14" stroke="#FCA5A5" strokeWidth="1.8" strokeLinecap="round" />
                </g>
              )}

              {/* Deterministic Fallback Bypass Conduit when circuit is OPEN or quarantined */}
              {(isFallbackReroute || isQuarantinedEdge) && fromNode?.payload?.isFallback && (
                <>
                  <path
                    d={bypassD}
                    fill="none"
                    stroke="#F59E0B"
                    strokeWidth="1.8"
                    strokeDasharray="5 3"
                  />
                  <circle r="2.8" fill="#F59E0B" filter="url(#vf-led-glow)">
                    <animateMotion dur="1.5s" repeatCount="indefinite" path={bypassD} />
                  </circle>
                </>
              )}
            </g>
          );
        })}

        {/* Interactive Nodes */}
        {nodes.map((node) => {
          const pos = LAYOUT[node.id];
          if (!pos) return null;
          const isSabotageable = SABOTAGE_IDS.has(node.id);
          const w = isSabotageable ? 184 : 148;
          const h = isSabotageable ? 82 : 68;
          const st = statusStyle(node.status);
          const isSelected = selectedNodeId === node.id;
          const armedFault: NodeFaultMode = isSabotageable
            ? (node.faultMode ?? nodeFaults[node.id as SabotageNodeId] ?? "HEALTHY")
            : "HEALTHY";
          const fp = faultPillColors(armedFault);
          const cb = breakerBadgeColors(node.circuitState);
          const isRogueArmed = armedFault === "ROGUE_INJECTION";
          const hasQuarantine = node.quarantinedCount > 0;

          return (
            <g
              key={node.id}
              transform={`translate(${pos.x - w / 2}, ${pos.y - h / 2})`}
              style={{ cursor: "pointer" }}
              onClick={() => {
                onSelectNode(node.id);
                if (isSabotageable && !isReplaying) {
                  onCycleNodeFault(node.id as SabotageNodeId);
                }
              }}
            >
              {/* Subtle outer frame highlight on selection or active rogue attack */}
              {(isSelected || hasQuarantine) && (
                <rect
                  x="-3"
                  y="-3"
                  width={w + 6}
                  height={h + 6}
                  rx="7"
                  fill="none"
                  stroke={hasQuarantine ? "rgba(239,68,68,0.65)" : "#38BDF8"}
                  strokeWidth="1.2"
                  strokeDasharray={hasQuarantine && !isSelected ? "4 3" : undefined}
                />
              )}

              {/* Node Body */}
              <rect
                width={w}
                height={h}
                rx="5"
                fill={st.fill}
                stroke={isSelected ? "#E6EDF3" : st.stroke}
                strokeWidth={isSelected ? 1.8 : 1.3}
              />

              {/* Top Telemetry Header Row */}
              <circle
                cx="12"
                cy="14"
                r="3.5"
                fill={st.led}
                filter={node.status === "running" || hasQuarantine ? "url(#vf-led-glow)" : undefined}
              />
              <text x="21" y="17" fontSize="8.5" fontWeight="700" fontFamily="JetBrains Mono" fill={st.text}>
                {node.status.toUpperCase()}
              </text>
              <text
                x={w - 10}
                y="17"
                textAnchor="end"
                fontSize="8.5"
                fontFamily="JetBrains Mono"
                fill="#8B949E"
              >
                {node.latencyMs > 0 ? `${node.latencyMs}ms` : "0ms"}
              </text>

              {/* Node Title */}
              <text x="11" y="36" fontSize="11.5" fontWeight="700" fontFamily="Space Grotesk, Inter, sans-serif" fill="#E6EDF3">
                {node.label}
              </text>

              {isSabotageable ? (
                <>
                  {/* Circuit Breaker FSM Badge + Failure Counter */}
                  <g transform="translate(10, 44)">
                    <rect width="74" height="15" rx="2.5" fill={cb.bg} stroke={cb.stroke} strokeWidth="0.9" />
                    <text x="37" y="10.5" textAnchor="middle" fontSize="7.8" fontWeight="700" fontFamily="JetBrains Mono" fill={cb.text}>
                      {node.circuitState} {node.failureCount}/{node.failureThreshold}
                    </text>
                  </g>

                  {/* Click-to-Sabotage Fault Pill */}
                  <g transform="translate(88, 44)">
                    <rect width="86" height="15" rx="2.5" fill={fp.bg} stroke={fp.stroke} strokeWidth="0.9" />
                    <text x="43" y="10.5" textAnchor="middle" fontSize="7.8" fontWeight="700" fontFamily="JetBrains Mono" fill={fp.text}>
                      {NODE_FAULT_META[armedFault].short}
                    </text>
                  </g>

                  {/* Bottom Hint / Quarantine Shield Banner */}
                  {hasQuarantine ? (
                    <g transform="translate(10, 63)">
                      <rect width="164" height="13" rx="2" fill="rgba(239,68,68,0.22)" stroke="#EF4444" strokeWidth="0.8" />
                      <text x="82" y="9.5" textAnchor="middle" fontSize="7.6" fontWeight="700" fontFamily="JetBrains Mono" fill="#FCA5A5">
                        SHIELD: {node.quarantinedCount} ROGUE QUARANTINED
                      </text>
                    </g>
                  ) : (
                    <text x="11" y="73" fontSize="7.8" fontFamily="JetBrains Mono" fill={isRogueArmed ? "#FCA5A5" : "#5C6778"}>
                      {isReplaying
                        ? "REPLAY SNAPSHOT · CLICK INSPECT"
                        : isRogueArmed
                          ? "ARMED: POISON PAYLOAD · CLICK CYCLE"
                          : "CLICK TO CYCLE FAULT INJECTOR"}
                    </text>
                  )}
                </>
              ) : (
                <text x="11" y="54" fontSize="8.2" fontFamily="JetBrains Mono" fill="#8B949E">
                  {node.id === "planner"
                    ? "DAG CONTRACT DISPATCH"
                    : node.status === "failed"
                      ? "HALTED / FAIL-CLOSED"
                      : "SHA-256 CITED BRIEF"}
                </text>
              )}
            </g>
          );
        })}

        {/* Bottom Legend Strip */}
        <g transform="translate(14, 326)">
          <circle cx="5" cy="0" r="3" fill="#10B981" />
          <text x="13" y="3" fontSize="8.2" fontFamily="JetBrains Mono" fill="#8B949E">
            VERIFIED PRIMARY
          </text>
          <line x1="118" y1="0" x2="136" y2="0" stroke="#F59E0B" strokeWidth="1.8" strokeDasharray="4 2" />
          <text x="142" y="3" fontSize="8.2" fontFamily="JetBrains Mono" fill="#8B949E">
            FALLBACK REROUTE
          </text>
          <rect x="248" y="-4" width="8" height="8" rx="1.5" fill="#2A0E12" stroke="#EF4444" strokeWidth="1.2" />
          <text x="262" y="3" fontSize="8.2" fontFamily="JetBrains Mono" fill="#FCA5A5">
            QUARANTINED THREAT
          </text>
          <text x="932" y="3" textAnchor="end" fontSize="8.2" fontFamily="JetBrains Mono" fill="#5C6778">
            {isReplaying ? "MODE: WAL TIME-TRAVEL REPLAY" : "MODE: INTERACTIVE SABOTAGE ARMED"}
          </text>
        </g>
      </svg>
    </div>
  );
};

import React from "react";
import { DagNodeState } from "../engine/orchestrator";
import { NodeFaultMode, SabotageNodeId } from "../engine/resilience";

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

function statusStyle(status: DagNodeState["status"], armedFault: NodeFaultMode, isPoisonBreach: boolean) {
  if (isPoisonBreach) {
    return {
      stroke: "#EF4444",
      halo: "rgba(239, 68, 68, 0.52)",
      fill: "#220D12",
      led: "#EF4444",
      text: "#FCA5A5",
      filter: "url(#vf-halo-crimson)",
    };
  }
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
        halo: "rgba(245, 158, 11, 0.38)",
        fill: "#1B160B",
        led: "#F59E0B",
        text: "#FCD34D",
        filter: "url(#vf-halo-amber)",
      };
    case "quarantined":
      return {
        stroke: "#EF4444",
        halo: "rgba(239, 68, 68, 0.48)",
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

function isUnprotectedPoisonNode(node?: DagNodeState): boolean {
  return Boolean(
    node &&
      node.payload?.injectedRogue &&
      node.quarantinedCount === 0 &&
      node.note?.startsWith("UNPROTECTED")
  );
}

/** Directional glowing light packet traveling smoothly along an SVG Bezier path */
const TelemetryLightPacket: React.FC<{
  path: string;
  color: string;
  coreColor?: string;
  durSec: number;
  beginSec?: number;
}> = ({ path, color, coreColor = "#FFFFFF", durSec, beginSec = 0 }) => (
  <g filter="url(#vf-packet-glow)">
    <path d="M -9 -2.3 L 5.5 0 L -9 2.3 Q -5.5 0 -9 -2.3 Z" fill={color} opacity="0.92" />
    <circle cx="3.2" cy="0" r="2.1" fill={coreColor} opacity="0.95" />
    <animateMotion
      dur={`${durSec}s`}
      begin={`${beginSec}s`}
      repeatCount="indefinite"
      rotate="auto"
      path={path}
    />
  </g>
);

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
          <filter id="vf-packet-glow" x="-100%" y="-100%" width="300%" height="300%">
            <feGaussianBlur stdDeviation="3.1" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <filter id="vf-halo-emerald" x="-15%" y="-20%" width="130%" height="140%">
            <feDropShadow dx="0" dy="0" stdDeviation="6" floodColor="#10B981" floodOpacity="0.32" />
          </filter>
          <filter id="vf-halo-amber" x="-15%" y="-20%" width="130%" height="140%">
            <feDropShadow dx="0" dy="0" stdDeviation="6.5" floodColor="#F59E0B" floodOpacity="0.4" />
          </filter>
          <filter id="vf-halo-crimson" x="-15%" y="-20%" width="130%" height="140%">
            <feDropShadow dx="0" dy="0" stdDeviation="7.5" floodColor="#EF4444" floodOpacity="0.48" />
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
          const midY = (y1 + y2) / 2;
          const d = `M ${x1} ${y1} C ${c1x} ${y1}, ${c2x} ${y2}, ${x2} ${y2}`;

          const fromNode = byId[fromId];
          const toNode = byId[toId];

          const isQuarantinedEdge = fromNode?.status === "quarantined" && toId === "verifier";
          const isPoisonBreachEdge =
            (isUnprotectedPoisonNode(fromNode) && toId === "verifier") ||
            (fromId === "verifier" &&
              toId === "synthesizer" &&
              fromNode?.note?.includes("POISONED_SYNTHESIS_LEAK"));
          const isCircuitOpenReroute =
            (fromNode?.status === "degraded" || fromNode?.circuitState === "OPEN") &&
            toId === "verifier" &&
            !isQuarantinedEdge;
          const isFailed =
            !isPoisonBreachEdge &&
            (fromNode?.status === "failed" || (toNode?.status === "failed" && fromId === "verifier"));
          const isFlowing =
            fromNode?.status === "running" ||
            fromNode?.status === "succeeded" ||
            fromNode?.status === "degraded" ||
            fromNode?.status === "quarantined";

          const edgeStroke = isQuarantinedEdge || isPoisonBreachEdge
            ? "rgba(239, 68, 68, 0.9)"
            : isFailed
              ? "rgba(239, 68, 68, 0.5)"
              : isCircuitOpenReroute
                ? "rgba(245, 158, 11, 0.85)"
                : fromNode?.status === "succeeded"
                  ? "rgba(16, 185, 129, 0.82)"
                  : fromNode?.status === "running"
                    ? "rgba(56, 189, 248, 0.88)"
                    : "rgba(100, 116, 139, 0.34)";

          const packetColor = isPoisonBreachEdge
            ? "#EF4444"
            : isCircuitOpenReroute
              ? "#FBBF24"
              : fromNode?.status === "succeeded"
                ? "#34D399"
                : "#38BDF8";

          const bypassArcY = fromId === "wiki" ? y1 - 36 : fromId === "github" ? y1 + 36 : y1 + 38;
          const bypassD = `M ${x1} ${y1 + 14} Q ${midX} ${bypassArcY}, ${x2} ${y2 + 12}`;
          // Partial intercepted attack trajectory terminating dead at the Quarantine Shield midpoint
          const attackToShieldD = `M ${x1} ${y1} Q ${(x1 + midX) / 2 + 8} ${y1}, ${midX - 6} ${midY}`;

          const showFallbackArc =
            (isCircuitOpenReroute || isQuarantinedEdge) &&
            (fromNode?.payload?.isFallback || fromNode?.circuitState === "OPEN");

          const packetDur = fromNode?.status === "running" ? 1.05 : 1.55 + (idx % 3) * 0.2;

          return (
            <g key={idx}>
              {/* Subtle Luminous Conduit Under-Glow when Active */}
              {(isFlowing || isPoisonBreachEdge) && !isFailed && (
                <path
                  d={d}
                  fill="none"
                  stroke={edgeStroke}
                  strokeWidth="6"
                  opacity={isPoisonBreachEdge ? 0.22 : 0.12}
                />
              )}

              <path
                d={d}
                fill="none"
                stroke={edgeStroke}
                strokeWidth={isFlowing || isPoisonBreachEdge ? 2.4 : 1.5}
                strokeDasharray={isQuarantinedEdge ? "5 4" : isCircuitOpenReroute ? "7 4" : undefined}
                className={isCircuitOpenReroute ? "vf-conduit-flow" : undefined}
              />

              {/* Smooth Directional SVG <animateMotion> Light Packets along Active Primary Conduit */}
              {isFlowing && !isFailed && !isQuarantinedEdge && !isCircuitOpenReroute && (
                <>
                  <TelemetryLightPacket
                    path={d}
                    color={packetColor}
                    durSec={packetDur}
                    beginSec={0}
                  />
                  <TelemetryLightPacket
                    path={d}
                    color={packetColor}
                    durSec={packetDur}
                    beginSec={Number((packetDur / 2).toFixed(2))}
                  />
                </>
              )}

              {/* Unprotected Poison Breach Stream (Naive Mode) */}
              {isPoisonBreachEdge && (
                <>
                  <TelemetryLightPacket
                    path={d}
                    color="#EF4444"
                    coreColor="#FECACA"
                    durSec={1.05}
                    beginSec={0}
                  />
                  <g transform={`translate(${midX}, ${midY - 14})`}>
                    <rect
                      x="-32"
                      y="-9"
                      width="64"
                      height="16"
                      rx="4"
                      fill="#2A0E12"
                      stroke="#EF4444"
                      strokeWidth="1.2"
                    />
                    <text
                      x="0"
                      y="2.5"
                      textAnchor="middle"
                      fontSize="7.6"
                      fontWeight="700"
                      fontFamily="JetBrains Mono"
                      fill="#FCA5A5"
                    >
                      POISON LEAK
                    </text>
                  </g>
                </>
              )}

              {/* Quarantined Rogue Payload Interception + Pulsing Crimson Quarantine Shield */}
              {isQuarantinedEdge && (
                <>
                  {/* Rogue packet halted at the shield */}
                  <TelemetryLightPacket
                    path={attackToShieldD}
                    color="#EF4444"
                    coreColor="#FCA5A5"
                    durSec={1.15}
                    beginSec={0}
                  />
                  <g transform={`translate(${midX}, ${midY})`}>
                    {/* Expanding Crimson Shield Radar Pulse */}
                    <circle r="13" fill="none" stroke="#EF4444" strokeWidth="1.8" opacity="0.75">
                      <animate attributeName="r" values="12;26" dur="1.65s" repeatCount="indefinite" />
                      <animate attributeName="opacity" values="0.8;0" dur="1.65s" repeatCount="indefinite" />
                    </circle>
                    <circle r="13" fill="none" stroke="#FCA5A5" strokeWidth="1.2" opacity="0.5">
                      <animate attributeName="r" values="12;24" dur="1.65s" begin="0.82s" repeatCount="indefinite" />
                      <animate attributeName="opacity" values="0.65;0" dur="1.65s" begin="0.82s" repeatCount="indefinite" />
                    </circle>
                    {/* Crisp Vector Quarantine Shield Emblem */}
                    <path
                      d="M 0 -14 L 11.5 -9 L 11.5 1 C 11.5 8.5 5.8 13.2 0 15.6 C -5.8 13.2 -11.5 8.5 -11.5 1 L -11.5 -9 Z"
                      fill="#2A0E12"
                      stroke="#EF4444"
                      strokeWidth="1.8"
                      filter="url(#vf-led-glow)"
                    />
                    <path
                      d="M -4.5 -4 L 4.5 5 M 4.5 -4 L -4.5 5"
                      stroke="#FCA5A5"
                      strokeWidth="2.1"
                      strokeLinecap="round"
                    />
                  </g>
                </>
              )}

              {/* Glowing Amber Fallback Bypass Conduit & Directional Reroute Packets */}
              {showFallbackArc && (
                <>
                  <path
                    d={bypassD}
                    fill="none"
                    stroke="#F59E0B"
                    strokeWidth="6.5"
                    opacity="0.16"
                  >
                    <animate attributeName="opacity" values="0.1;0.28;0.1" dur="1.8s" repeatCount="indefinite" />
                  </path>
                  <path
                    d={bypassD}
                    fill="none"
                    stroke="#F59E0B"
                    strokeWidth="2.2"
                    strokeDasharray="7 4"
                    className="vf-conduit-flow"
                  />
                  <TelemetryLightPacket
                    path={bypassD}
                    color="#FBBF24"
                    coreColor="#FEF3C7"
                    durSec={1.35}
                    beginSec={0}
                  />
                  <TelemetryLightPacket
                    path={bypassD}
                    color="#F59E0B"
                    coreColor="#FDE68A"
                    durSec={1.35}
                    beginSec={0.68}
                  />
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
          const isPoisonBreach = isUnprotectedPoisonNode(node);
          const st = statusStyle(node.status, armedFault, isPoisonBreach);
          const fp = faultPillColors(armedFault);
          const cb = breakerColors(node.circuitState);
          const hasQuarantine = node.quarantinedCount > 0;
          const isFallbackActive = node.status === "degraded";
          const isCircuitOpen = node.circuitState === "OPEN";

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

              {/* Glowing Amber Reroute Pulse Ring when Circuit Breaker Opens */}
              {isCircuitOpen && !hasQuarantine && (
                <rect
                  x="-3.5"
                  y="-3.5"
                  width={w + 7}
                  height={h + 7}
                  rx="11"
                  fill="none"
                  stroke="#F59E0B"
                  strokeWidth="2"
                  opacity="0.65"
                >
                  <animate attributeName="opacity" values="0.18;0.85;0.18" dur="1.7s" repeatCount="indefinite" />
                  <animate attributeName="stroke-width" values="1.2;2.8;1.2" dur="1.7s" repeatCount="indefinite" />
                </rect>
              )}

              {/* Crisp Crimson Quarantine Shield Pulse Ring when Rogue Claims are Blocked */}
              {hasQuarantine && (
                <rect
                  x="-3.5"
                  y="-3.5"
                  width={w + 7}
                  height={h + 7}
                  rx="11"
                  fill="none"
                  stroke="#EF4444"
                  strokeWidth="2.2"
                  opacity="0.7"
                >
                  <animate attributeName="opacity" values="0.22;0.92;0.22" dur="1.45s" repeatCount="indefinite" />
                  <animate attributeName="stroke-width" values="1.4;3.2;1.4" dur="1.45s" repeatCount="indefinite" />
                </rect>
              )}

              {/* Outer Selection Ring */}
              {isSelected && (
                <rect
                  x="-5.5"
                  y="-5.5"
                  width={w + 11}
                  height={h + 11}
                  rx="12"
                  fill="none"
                  stroke="#38BDF8"
                  strokeWidth="1.5"
                  opacity="0.9"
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
              >
                {node.status === "running" && (
                  <animate attributeName="r" values="3.2;5;3.2" dur="0.9s" repeatCount="indefinite" />
                )}
              </circle>
              <text x="24" y="19.5" fontSize="9.5" fontWeight="700" fontFamily="JetBrains Mono" fill={st.text} letterSpacing="0.04em">
                {isPoisonBreach ? "BREACH LEAK" : STATUS_DISPLAY[node.status]}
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

              {/* Bold Legible Node Title */}
              <text
                x="13"
                y="42"
                fontSize="13.5"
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
                    <circle cx="9" cy="10.5" r="2.6" fill={cb.dot}>
                      {isCircuitOpen && (
                        <animate attributeName="opacity" values="1;0.25;1" dur="1s" repeatCount="indefinite" />
                      )}
                    </circle>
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
                        stroke="rgba(239,68,68,0.72)"
                        strokeWidth="0.95"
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
                  ) : isPoisonBreach ? (
                    <text x="13" y={h - 9} fontSize="8.8" fontWeight="700" fontFamily="JetBrains Mono" fill="#FCA5A5">
                      UNVERIFIED POISON PASSED DOWNSTREAM
                    </text>
                  ) : isFallbackActive ? (
                    <text x="13" y={h - 9} fontSize="8.8" fontWeight="600" fontFamily="JetBrains Mono" fill="#FBBF24">
                      CB OPEN · AMBER REROUTE VERIFIED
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
                      ? node.note?.startsWith("COMPROMISED")
                        ? "POISON LEAKED"
                        : "FAIL-CLOSED HALT"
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
            PRIMARY FLOW
          </text>
          <line x1="112" y1="0" x2="132" y2="0" stroke="#F59E0B" strokeWidth="2.2" strokeDasharray="5 3" />
          <text x="140" y="3.5" fontSize="9.5" fontFamily="JetBrains Mono" fill="#FCD34D">
            CB OPEN REROUTE
          </text>
          <path
            d="M 262 -5.5 L 267.5 -3 L 267.5 1.2 C 267.5 4.2 264.8 6 262 7 C 259.2 6 256.5 4.2 256.5 1.2 L 256.5 -3 Z"
            fill="#2A0E12"
            stroke="#EF4444"
            strokeWidth="1.3"
          />
          <text x="275" y="3.5" fontSize="9.5" fontFamily="JetBrains Mono" fill="#FCA5A5">
            QUARANTINE SHIELD
          </text>
          <text x="928" y="3.5" textAnchor="end" fontSize="9.5" fontFamily="JetBrains Mono" fill="#64748B">
            {isReplaying ? "TIME-TRAVEL REPLAY ACTIVE" : "ZERO-KEY LIVE PUBLIC APIS · WIKIPEDIA · HN · GITHUB"}
          </text>
        </g>
      </svg>
    </div>
  );
};

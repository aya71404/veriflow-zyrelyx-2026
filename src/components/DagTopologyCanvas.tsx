import React from "react";
import { DagNodeState } from "../engine/orchestrator";

interface Props {
  nodes: DagNodeState[];
  selectedNodeId: string | null;
  onSelectNode: (id: string) => void;
}

const LAYOUT: Record<string, { x: number; y: number }> = {
  planner: { x: 96, y: 155 },
  wiki: { x: 335, y: 58 },
  hn: { x: 335, y: 155 },
  github: { x: 335, y: 252 },
  verifier: { x: 585, y: 155 },
  synthesizer: { x: 805, y: 155 },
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

function nodeColors(status: DagNodeState["status"]) {
  switch (status) {
    case "running":
      return { stroke: "#38bdf8", fill: "rgba(56, 189, 248, 0.14)", dot: "#38bdf8", text: "#7dd3fc" };
    case "succeeded":
      return { stroke: "#10b981", fill: "rgba(16, 185, 129, 0.13)", dot: "#34d399", text: "#6ee7b7" };
    case "degraded":
      return { stroke: "#f59e0b", fill: "rgba(245, 158, 11, 0.15)", dot: "#fbbf24", text: "#fcd34d" };
    case "failed":
      return { stroke: "#f43f5e", fill: "rgba(244, 63, 94, 0.16)", dot: "#fb7185", text: "#fda4af" };
    default:
      return { stroke: "#334155", fill: "rgba(15, 23, 42, 0.85)", dot: "#64748b", text: "#94a3b8" };
  }
}

export const DagTopologyCanvas: React.FC<Props> = ({ nodes, selectedNodeId, onSelectNode }) => {
  const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));
  const placeholderIds = ["planner", "wiki", "hn", "github", "verifier", "synthesizer"];
  const effectiveNodes: DagNodeState[] =
    nodes.length > 0
      ? nodes
      : placeholderIds.map((id) => ({
          id,
          agentRole: id === "planner" ? "Planner" : id === "verifier" ? "Verifier" : id === "synthesizer" ? "Synthesizer" : "ToolWorker",
          label:
            id === "planner"
              ? "TaskDecomposer"
              : id === "wiki"
                ? "Wiki Worker"
                : id === "hn"
                  ? "HN Algolia Worker"
                  : id === "github"
                    ? "GitHub OSS Worker"
                    : id === "verifier"
                      ? "Skeptic Verifier"
                      : "Synthesizer",
          status: "idle",
          latencyMs: 0,
          circuitState: "CLOSED",
          events: [],
        }));

  const map = Object.fromEntries(effectiveNodes.map((n) => [n.id, n]));

  return (
    <div className="svg-stage">
      <svg viewBox="0 0 920 315" style={{ width: "100%", height: "auto", display: "block" }}>
        <defs>
          <filter id="vf-glow">
            <feGaussianBlur stdDeviation="3.2" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <pattern id="vf-grid" width="24" height="24" patternUnits="userSpaceOnUse">
            <path d="M 24 0 L 0 0 0 24" fill="none" stroke="rgba(148,163,184,0.06)" strokeWidth="1" />
          </pattern>
        </defs>

        <rect width="920" height="315" fill="#060911" />
        <rect width="920" height="315" fill="url(#vf-grid)" />

        {/* Stage Columns */}
        <text x="96" y="22" textAnchor="middle" fontSize="9.5" fontFamily="JetBrains Mono" fill="#64748b">
          1 · PLANNER
        </text>
        <text x="335" y="22" textAnchor="middle" fontSize="9.5" fontFamily="JetBrains Mono" fill="#64748b">
          2 · PARALLEL TOOL WORKERS (CIRCUIT GUARDED)
        </text>
        <text x="585" y="22" textAnchor="middle" fontSize="9.5" fontFamily="JetBrains Mono" fill="#64748b">
          3 · QUORUM GATE
        </text>
        <text x="805" y="22" textAnchor="middle" fontSize="9.5" fontFamily="JetBrains Mono" fill="#64748b">
          4 · SYNTHESIS
        </text>

        {/* Cubic Bezier Animated Pipelines */}
        {EDGES.map(([fromId, toId], idx) => {
          const a = LAYOUT[fromId];
          const b = LAYOUT[toId];
          const x1 = a.x + 76;
          const y1 = a.y;
          const x2 = b.x - 76;
          const y2 = b.y;
          const midX = (x1 + x2) / 2;
          const d = `M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`;

          const fromNode = map[fromId];
          const toNode = map[toId];
          const isDegraded = fromNode?.status === "degraded" || toNode?.status === "degraded";
          const isFailed = fromNode?.status === "failed" || toNode?.status === "failed";
          const isActive =
            fromNode?.status === "succeeded" ||
            fromNode?.status === "running" ||
            fromNode?.status === "degraded";

          const stroke = isFailed
            ? "rgba(244, 63, 94, 0.55)"
            : isDegraded
              ? "rgba(245, 158, 11, 0.72)"
              : isActive
                ? "rgba(56, 189, 248, 0.65)"
                : "rgba(100, 116, 139, 0.28)";

          return (
            <g key={idx}>
              <path
                d={d}
                fill="none"
                stroke={stroke}
                strokeWidth={isActive ? 2.4 : 1.5}
                strokeDasharray={isDegraded ? "6 4" : undefined}
              />
              {isActive && !isFailed && (
                <circle r="3.6" fill={isDegraded ? "#fbbf24" : "#38bdf8"} filter="url(#vf-glow)">
                  <animateMotion dur={`${1.4 + (idx % 3) * 0.35}s`} repeatCount="indefinite" path={d} />
                </circle>
              )}
            </g>
          );
        })}

        {/* Interactive Nodes */}
        {effectiveNodes.map((n) => {
          const pos = LAYOUT[n.id];
          if (!pos) return null;
          const c = nodeColors(n.status);
          const isSel = selectedNodeId === n.id;
          const retries = Math.max(0, n.events.length - 1);

          return (
            <g
              key={n.id}
              transform={`translate(${pos.x - 76}, ${pos.y - 34})`}
              style={{ cursor: "pointer" }}
              onClick={() => onSelectNode(n.id)}
            >
              <rect
                width="152"
                height="68"
                rx="11"
                fill={c.fill}
                stroke={isSel ? "#ffffff" : c.stroke}
                strokeWidth={isSel ? 2.4 : 1.7}
                filter={n.status === "running" ? "url(#vf-glow)" : undefined}
              />
              <circle cx="14" cy="17" r="4" fill={c.dot} />
              <text x="24" y="20" fontSize="9" fontWeight="700" fontFamily="JetBrains Mono" fill={c.text}>
                {n.status.toUpperCase()} {n.latencyMs > 0 ? `· ${n.latencyMs}ms` : ""}
              </text>
              <text x="12" y="40" fontSize="12" fontWeight="700" fontFamily="Inter, sans-serif" fill="#f8fafc">
                {n.label.replace(" Agent", "")}
              </text>
              <text x="12" y="57" fontSize="9" fontFamily="JetBrains Mono" fill="#94a3b8">
                {n.agentRole === "ToolWorker"
                  ? `Breaker:${n.circuitState}${retries > 0 ? ` · ${retries}r` : ""}`
                  : byId[n.id]?.note
                    ? byId[n.id].note!.slice(0, 22) + "…"
                    : "Click to inspect"}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

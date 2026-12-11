import React, { useRef } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Upload,
} from "lucide-react";
import { WalFrame } from "../engine/orchestrator";

interface Props {
  wal: WalFrame[];
  activeIdx: number | null; // null = live head
  isPlaying: boolean;
  traceSignature?: string;
  importStatus?: { ok: boolean; text: string } | null;
  onSeek: (idx: number | null) => void;
  onTogglePlay: () => void;
  onExportBundle: () => void;
  onImportBundleFile: (file: File) => void;
}

function tickColor(sev: WalFrame["severity"]) {
  switch (sev) {
    case "CRITICAL":
      return "#EF4444";
    case "WARN":
      return "#F59E0B";
    case "OK":
      return "#10B981";
    default:
      return "#38BDF8";
  }
}

export const FlightRecorderBar: React.FC<Props> = ({
  wal,
  activeIdx,
  isPlaying,
  traceSignature,
  importStatus,
  onSeek,
  onTogglePlay,
  onExportBundle,
  onImportBundleFile,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const count = wal.length;
  const maxIdx = Math.max(0, count - 1);
  const effectiveIdx = activeIdx === null ? maxIdx : Math.min(activeIdx, maxIdx);
  const activeFrame = count > 0 ? wal[effectiveIdx] : null;
  const isReplaying = activeIdx !== null && activeIdx < maxIdx;

  return (
    <div className="recorder-deck">
      <div className="recorder-top">
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span className={`badge ${isReplaying ? "cyan" : count > 0 ? "ok" : ""}`}>
            {isReplaying ? "TIME-TRAVEL REPLAY" : count > 0 ? "WAL RECORDED" : "FLIGHT RECORDER IDLE"}
          </span>

          <div className="recorder-controls">
            <button
              className="btn btn-icon"
              title="Jump to Frame 0"
              disabled={count === 0}
              onClick={() => onSeek(0)}
            >
              <SkipBack size={12} />
            </button>
            <button
              className="btn btn-icon"
              title="Step Back 1 Frame"
              disabled={count === 0 || effectiveIdx <= 0}
              onClick={() => onSeek(Math.max(0, effectiveIdx - 1))}
            >
              <ChevronLeft size={12} />
            </button>
            <button
              className={`btn btn-icon ${isPlaying ? "btn-cyan" : ""}`}
              title={isPlaying ? "Pause Replay" : "Play Frame-by-Frame Replay"}
              disabled={count < 2}
              onClick={onTogglePlay}
            >
              {isPlaying ? <Pause size={12} /> : <Play size={12} />}
            </button>
            <button
              className="btn btn-icon"
              title="Step Forward 1 Frame"
              disabled={count === 0 || effectiveIdx >= maxIdx}
              onClick={() => onSeek(Math.min(maxIdx, effectiveIdx + 1))}
            >
              <ChevronRight size={12} />
            </button>
            <button
              className="btn btn-icon"
              title="Jump to Live Head"
              disabled={count === 0 || activeIdx === null}
              onClick={() => onSeek(null)}
            >
              <SkipForward size={12} />
            </button>
          </div>

          <span className="mono" style={{ fontSize: 11, color: "var(--ink)" }}>
            FRAME{" "}
            <strong>
              {count > 0 ? String(effectiveIdx + 1).padStart(2, "0") : "00"}/
              {String(count).padStart(2, "0")}
            </strong>
          </span>
          {activeFrame && (
            <span className="mono" style={{ fontSize: 10.5, color: "var(--cyan)" }}>
              T+{activeFrame.elapsedMs}ms · {activeFrame.eventType}
            </span>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {traceSignature && (
            <span className="mono" style={{ fontSize: 10, color: "var(--ink-dim)" }} title={`Trace SHA-256: ${traceSignature}`}>
              SHA256:{traceSignature.slice(0, 10)}
            </span>
          )}
          <button
            className="btn btn-sm"
            disabled={count === 0}
            onClick={onExportBundle}
            title="Download signed .veriflow-trace.json incident bundle"
          >
            <Download size={11} /> Export .veriflow-trace.json
          </button>
          <button
            className="btn btn-sm"
            onClick={() => fileInputRef.current?.click()}
            title="Import & cryptographically verify an incident trace bundle"
          >
            <Upload size={11} /> Import Trace
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.veriflow-trace.json"
            style={{ display: "none" }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onImportBundleFile(f);
              e.target.value = "";
            }}
          />
        </div>
      </div>

      {/* Color-Coded WAL Timeline Scrubber */}
      <div className="scrubber-wrap">
        <div className="scrubber-ticks">
          {wal.map((frame, i) => {
            const leftPct = maxIdx > 0 ? (i / maxIdx) * 100 : 0;
            return (
              <span
                key={frame.seq}
                className="scrubber-tick"
                style={{
                  left: `${leftPct}%`,
                  background: tickColor(frame.severity),
                  opacity: i === effectiveIdx ? 1 : 0.62,
                  height: i === effectiveIdx ? 9 : 6,
                }}
              />
            );
          })}
        </div>
        <input
          type="range"
          className="scrubber-slider"
          min={0}
          max={maxIdx}
          value={effectiveIdx}
          disabled={count <= 1}
          onChange={(e) => {
            const v = Number(e.target.value);
            onSeek(v === maxIdx ? null : v);
          }}
        />
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
        <div
          className="mono"
          style={{
            fontSize: 10.5,
            color:
              activeFrame?.severity === "CRITICAL"
                ? "#FCA5A5"
                : activeFrame?.severity === "WARN"
                  ? "var(--amber)"
                  : "var(--ink-muted)",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {activeFrame
            ? `[#${String(activeFrame.seq).padStart(2, "0")} · ${activeFrame.wallTime}] ${activeFrame.message}`
            : "Execute a DAG run or import a signed .veriflow-trace.json bundle to scrub state transitions frame-by-frame."}
        </div>
        {importStatus && (
          <span className={`badge ${importStatus.ok ? "ok" : "crimson"}`}>{importStatus.text}</span>
        )}
      </div>
    </div>
  );
};

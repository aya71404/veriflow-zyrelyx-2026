import React, { useRef } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Link2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Upload,
} from "lucide-react";
import { WalFrame } from "../engine/orchestrator";

interface Props {
  wal: WalFrame[];
  activeIdx: number | null;
  isPlaying: boolean;
  walChainRoot?: string;
  traceSignature?: string;
  importStatus?: { ok: boolean; text: string } | null;
  onSeek: (idx: number | null) => void;
  onTogglePlay: () => void;
  onExportBundle: () => void;
  onExportPostMortem: () => void;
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
  walChainRoot,
  traceSignature,
  importStatus,
  onSeek,
  onTogglePlay,
  onExportBundle,
  onExportPostMortem,
  onImportBundleFile,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const count = wal.length;
  const maxIdx = Math.max(0, count - 1);
  const effectiveIdx = activeIdx === null ? maxIdx : Math.min(activeIdx, maxIdx);
  const activeFrame = count > 0 ? wal[effectiveIdx] : null;
  const isReplaying = activeIdx !== null && activeIdx < maxIdx;
  const rootDisplay = walChainRoot || traceSignature;

  return (
    <div className="recorder-deck">
      <div className="recorder-row">
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <span className={`badge ${isReplaying ? "cyan" : count > 0 ? "ok" : ""}`}>
            {isReplaying ? "TIME-TRAVEL" : count > 0 ? "WAL CHAINED" : "FLIGHT RECORDER"}
          </span>

          <div className="recorder-controls">
            <button
              className="btn btn-icon"
              title="Jump to Frame 1"
              disabled={count === 0}
              onClick={() => onSeek(0)}
            >
              <SkipBack size={13} />
            </button>
            <button
              className="btn btn-icon"
              title="Step Back"
              disabled={count === 0 || effectiveIdx <= 0}
              onClick={() => onSeek(Math.max(0, effectiveIdx - 1))}
            >
              <ChevronLeft size={14} />
            </button>
            <button
              className={`btn btn-icon ${isPlaying ? "btn-cyan" : ""}`}
              title={isPlaying ? "Pause Replay" : "Play Frame-by-Frame Replay"}
              disabled={count < 2}
              onClick={onTogglePlay}
            >
              {isPlaying ? <Pause size={13} /> : <Play size={13} />}
            </button>
            <button
              className="btn btn-icon"
              title="Step Forward"
              disabled={count === 0 || effectiveIdx >= maxIdx}
              onClick={() => onSeek(Math.min(maxIdx, effectiveIdx + 1))}
            >
              <ChevronRight size={14} />
            </button>
            <button
              className="btn btn-icon"
              title="Jump to Live Head"
              disabled={count === 0 || activeIdx === null}
              onClick={() => onSeek(null)}
            >
              <SkipForward size={13} />
            </button>
          </div>

          <span className="mono" style={{ fontSize: 11.5, color: "var(--ink)" }}>
            Frame{" "}
            <strong>
              {count > 0 ? String(effectiveIdx + 1).padStart(2, "0") : "00"}/
              {String(count).padStart(2, "0")}
            </strong>
          </span>

          {activeFrame && (
            <span className="mono" style={{ fontSize: 11, color: "var(--cyan)" }}>
              +{activeFrame.elapsedMs}ms · {activeFrame.eventType}
            </span>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          {rootDisplay && (
            <span
              className="hash-chip"
              style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
              title={`Cryptographic WAL Chain Root (RFC 6234 SHA-256): ${rootDisplay}`}
            >
              <Link2 size={10} />
              root:{rootDisplay.slice(0, 10)}
            </span>
          )}
          <button
            className="btn btn-sm"
            disabled={count === 0}
            onClick={onExportPostMortem}
            title="Export 1-click SRE Incident Post-Mortem (.md) with circuit trips, quarantined SHA-256 digests & WAL chain root"
          >
            <FileText size={12} color="var(--emerald-hi)" /> Post-Mortem .md
          </button>
          <button
            className="btn btn-sm"
            disabled={count === 0}
            onClick={onExportBundle}
            title="Export hash-chained SHA-256 signed .veriflow-trace.json bundle"
          >
            <Download size={12} /> Trace .json
          </button>
          <button
            className="btn btn-sm"
            onClick={() => fileInputRef.current?.click()}
            title="Import & hash-chain verify signed .veriflow-trace.json bundle (detects 1-byte tamper in any frame)"
          >
            <Upload size={12} /> Import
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

      {/* Smooth Color-Coded WAL Timeline Scrubber */}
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
                  opacity: i === effectiveIdx ? 1 : 0.65,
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
          aria-label="Flight Recorder WAL Frame Scrubber"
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
            flex: 1,
            minWidth: 0,
            fontSize: 11,
            color:
              activeFrame?.severity === "CRITICAL"
                ? "var(--crimson-hi)"
                : activeFrame?.severity === "WARN"
                  ? "var(--amber-hi)"
                  : "var(--ink-muted)",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {activeFrame
            ? `[#${String(activeFrame.seq).padStart(2, "0")} · ${activeFrame.wallTime} · sha256:${activeFrame.frameSha256.slice(
                0,
                8
              )}] ${activeFrame.message}`
            : "Run a live DAG or A/B Shootout to record hash-chained WAL frames for deterministic frame-by-frame replay."}
        </div>
        {importStatus && (
          <span
            className={`badge ${importStatus.ok ? "ok" : "crimson"}`}
            title={importStatus.text}
            style={{ flexShrink: 0, maxWidth: 360, overflow: "hidden", textOverflow: "ellipsis" }}
          >
            {importStatus.text}
          </span>
        )}
      </div>
    </div>
  );
};

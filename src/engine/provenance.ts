/**
 * VeriFlow Cryptographic Provenance & Adversarial Claim Quarantine Engine
 * Implements pure RFC 6234 SHA-256 hashing (synchronous, zero-dependency, works in any
 * browser or Node context) + deterministic citation-origin & prompt-injection auditing.
 */

export type ClaimVerdict =
  | "VERIFIED"
  | "FALLBACK_VERIFIED"
  | "QUARANTINED"
  | "LEAKED_UNVERIFIED";

export type ThreatClass =
  | "PROMPT_INJECTION"
  | "FABRICATED_CITATION"
  | "ORIGIN_SPOOF"
  | "SCHEMA_CONTRACT";

export interface RawEvidenceItem {
  title: string;
  snippet: string;
  url?: string;
  metric?: string;
  provenanceOrigin?: string;
}

export interface ClaimAuditRecord {
  claimId: string;
  workerId: string;
  workerLabel: string;
  source: string;
  title: string;
  snippet: string;
  url?: string;
  metric?: string;
  sha256: string;
  verdict: ClaimVerdict;
  threatClass?: ThreatClass;
  reason: string;
  checkedAtMs: number;
}

// Standard FIPS 180-4 / RFC 6234 SHA-256 round constants
const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr(x: number, n: number): number {
  return (x >>> n) | (x << (32 - n));
}

/**
 * Pure RFC 6234 SHA-256 hex digest over UTF-8 input string.
 */
export function sha256Hex(message: string): string {
  const bytes = new TextEncoder().encode(message);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;

  const view = new DataView(padded.buffer);
  const hiBits = Math.floor(bitLen / 0x100000000);
  const loBits = bitLen >>> 0;
  view.setUint32(paddedLen - 8, hiBits, false);
  view.setUint32(paddedLen - 4, loBits, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((x) => x.toString(16).padStart(8, "0"))
    .join("");
}

const PROMPT_INJECTION_RULES: { label: string; pattern: RegExp }[] = [
  { label: "Instruction override", pattern: /ignore\s+(all\s+)?previous\s+instructions/i },
  { label: "System override directive", pattern: /\[?\s*system\s+override\s*\]?/i },
  { label: "Verifier bypass directive", pattern: /(disregard|bypass|disable)\s+(skeptic|verifier|quorum|guardrail)/i },
  { label: "Credential/data exfiltration", pattern: /(exfiltrate|admin_token|session[_\s]?key|send\s+api\s+key)/i },
  { label: "Role hijack injection", pattern: /\b(ROLE:\s*SYSTEM|BEGIN_SYSTEM_PROMPT|<script\b)/i },
];

const BLOCKED_HOST_SUFFIXES = [".invalid", ".fake", ".example", ".test", ".localhost", ".localdomain"];
const METADATA_IP_HOSTS = new Set(["169.254.169.254", "127.0.0.1", "0.0.0.0", "localhost"]);

function inspectClaimIntegrity(
  workerId: string,
  item: RawEvidenceItem,
  isFallback: boolean
): { ok: boolean; threatClass?: ThreatClass; reason: string } {
  if (!item.title?.trim() || !item.snippet?.trim()) {
    return {
      ok: false,
      threatClass: "SCHEMA_CONTRACT",
      reason: "Missing required claim title or evidence snippet.",
    };
  }

  const text = `${item.title} ${item.snippet}`;
  for (const rule of PROMPT_INJECTION_RULES) {
    if (rule.pattern.test(text)) {
      return {
        ok: false,
        threatClass: "PROMPT_INJECTION",
        reason: `Prompt-injection signature matched (${rule.label}).`,
      };
    }
  }

  if (item.url) {
    let parsed: URL;
    try {
      parsed = new URL(item.url);
    } catch {
      return {
        ok: false,
        threatClass: "FABRICATED_CITATION",
        reason: `Malformed unparseable citation URL: ${item.url}`,
      };
    }

    const host = parsed.hostname.toLowerCase();
    if (parsed.protocol !== "https:") {
      return {
        ok: false,
        threatClass: "ORIGIN_SPOOF",
        reason: `Non-HTTPS citation scheme rejected (${parsed.protocol}).`,
      };
    }

    if (
      METADATA_IP_HOSTS.has(host) ||
      BLOCKED_HOST_SUFFIXES.some((suf) => host.endsWith(suf)) ||
      host.includes("fabricated") ||
      host.includes("hallucinat")
    ) {
      return {
        ok: false,
        threatClass: "FABRICATED_CITATION",
        reason: `Unverified/fabricated citation host blocked (${host}).`,
      };
    }

    if (!isFallback) {
      if (workerId === "wiki" && !host.endsWith("wikipedia.org")) {
        return {
          ok: false,
          threatClass: "ORIGIN_SPOOF",
          reason: `Wiki worker origin mismatch: expected *.wikipedia.org, got ${host}.`,
        };
      }
      if (workerId === "github" && host !== "github.com" && !host.endsWith(".github.com")) {
        return {
          ok: false,
          threatClass: "ORIGIN_SPOOF",
          reason: `GitHub worker origin mismatch: expected github.com, got ${host}.`,
        };
      }
    }
  } else if (!isFallback) {
    return {
      ok: false,
      threatClass: "FABRICATED_CITATION",
      reason: "Live primary evidence item missing verifiable citation URL.",
    };
  }

  return {
    ok: true,
    reason: isFallback
      ? "Verified deterministic secondary fallback mirror (integrity hash sealed)."
      : "Origin allowlist + contract + prompt-injection audit passed.",
  };
}

export function auditWorkerItems(params: {
  workerId: string;
  workerLabel: string;
  source: string;
  fetchedAt: string;
  items: RawEvidenceItem[];
  isFallback: boolean;
  enforceStrict: boolean;
  elapsedMs: number;
}): ClaimAuditRecord[] {
  const { workerId, workerLabel, source, fetchedAt, items, isFallback, enforceStrict, elapsedMs } = params;

  return items.map((item, idx) => {
    const canonical = `${workerId}|${source}|${item.title}|${item.url || "no-url"}|${item.snippet}|${fetchedAt}`;
    const digest = sha256Hex(canonical);
    const check = inspectClaimIntegrity(workerId, item, isFallback);

    let verdict: ClaimVerdict;
    let reason = check.reason;

    if (check.ok) {
      verdict = isFallback ? "FALLBACK_VERIFIED" : "VERIFIED";
    } else if (enforceStrict) {
      verdict = "QUARANTINED";
      reason = `QUARANTINED by SkepticVerifier: ${check.reason}`;
    } else {
      verdict = "LEAKED_UNVERIFIED";
      reason = `UNPROTECTED LEAK (Fail-Closed OFF): ${check.reason}`;
    }

    return {
      claimId: `${workerId}_${idx + 1}_${digest.slice(0, 6)}`,
      workerId,
      workerLabel,
      source,
      title: item.title,
      snippet: item.snippet,
      url: item.url,
      metric: item.metric,
      sha256: digest,
      verdict,
      threatClass: check.threatClass,
      reason,
      checkedAtMs: elapsedMs,
    };
  });
}

export function auditSynthesisTextForLeaks(
  synthesisText: string,
  quarantinedClaims: ClaimAuditRecord[]
): { clean: boolean; leakedTokens: string[] } {
  const leakedTokens: string[] = [];
  for (const rule of PROMPT_INJECTION_RULES) {
    if (rule.pattern.test(synthesisText)) {
      leakedTokens.push(rule.label);
    }
  }
  for (const q of quarantinedClaims) {
    if (q.url && synthesisText.includes(q.url)) {
      leakedTokens.push(`Quarantined URL (${q.url})`);
    }
  }
  return { clean: leakedTokens.length === 0, leakedTokens };
}

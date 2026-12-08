import { closeSync, fstatSync, openSync, readSync } from "node:fs";
import { join } from "node:path";
import { THRESHOLDS } from "./cutlist";
import { priceFor } from "./pricing";
import { claudeDirs, type ScanOptions } from "./sources/claude";
import { mtime, walk } from "./sources/fsutil";

export interface SessionState {
  file: string;
  sessionId: string;
  model: string;
  /** Time of the last main-thread response. */
  lastTs: number;
  /** Tokens the next request will send as cached prefix: last context plus last output. */
  context: number;
  ttl: "5m" | "1h";
}

export interface CacheStatus {
  warm: boolean;
  /** Milliseconds until the cache expires (0 when cold). */
  remainingMs: number;
  /** Estimated cost of the prefix on the next message, given the cache state now. */
  nextCost: number;
  /** Cost of the same prefix if the cache were the other way. */
  warmCost: number;
  coldCost: number;
}

/** The most recently written main Claude Code transcript. */
export function latestClaudeSession(opts: ScanOptions): string | null {
  let best: string | null = null,
    bestM = 0;
  for (const d of claudeDirs(opts)) {
    for (const f of walk(join(d, "projects"), (n) => n.endsWith(".jsonl"))) {
      if (f.includes("/subagents/")) continue;
      const m = mtime(f);
      if (m > bestM) {
        bestM = m;
        best = f;
      }
    }
  }
  return best;
}

/** Reads only the end of a transcript and returns its last main-thread response. */
export function readSessionState(file: string, tailBytes = 2_000_000): SessionState | null {
  const fd = openSync(file, "r");
  try {
    const size = fstatSync(fd).size;
    const start = Math.max(0, size - tailBytes);
    const buf = Buffer.alloc(size - start);
    readSync(fd, buf, 0, buf.length, start);
    const lines = buf.toString("utf8").split("\n");
    for (let i = lines.length - 1; i >= 0; i--) {
      const l = lines[i];
      if (!l.includes('"usage"') || !l.includes('"assistant"')) continue;
      let o: any;
      try {
        o = JSON.parse(l);
      } catch {
        continue;
      }
      const u = o.message?.usage;
      if (o.type !== "assistant" || !u || o.isSidechain || !o.message?.model || o.message.model === "<synthetic>") continue;
      const ctx = (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.output_tokens ?? 0);
      const ttl = o.promptCacheRequested === "1h" || (u.cache_creation?.ephemeral_1h_input_tokens ?? 0) > 0 ? "1h" : "5m";
      return { file, sessionId: o.sessionId ?? "", model: o.message.model, lastTs: Date.parse(o.timestamp), context: ctx, ttl };
    }
    return null;
  } finally {
    closeSync(fd);
  }
}

export function cacheStatus(s: SessionState, now = Date.now()): CacheStatus {
  const ttlMs = s.ttl === "1h" ? THRESHOLDS.ttl1h : THRESHOLDS.ttl5m;
  const remainingMs = Math.max(0, s.lastTs + ttlMs - now);
  const p = priceFor(s.model);
  const warmCost = p ? s.context * p.cacheRead : 0;
  const coldCost = p ? s.context * (s.ttl === "1h" ? p.cacheWrite1h : p.cacheWrite5m) : 0;
  const warm = remainingMs > 0;
  return { warm, remainingMs, nextCost: warm ? warmCost : coldCost, warmCost, coldCost };
}

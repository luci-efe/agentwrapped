import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { cleanPrompt } from "../prompts";
import type { Dataset, SessionMeta, Turn } from "../types";
import type { ScanOptions } from "./claude";
import { eachLogLine, mtime, parseTs } from "./fsutil";

/** GROK_HOME overrides ~/.grok (documented in Grok CLI's README: "Override config directory"). */
export function grokSessionsDir({ home, env = {} }: ScanOptions): string {
  return join(env.GROK_HOME || join(home, ".grok"), "sessions");
}

const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const readJson = (path: string): any => {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
};
const isDir = (p: string) => {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
};
const list = (p: string) => {
  try {
    return readdirSync(p);
  } catch {
    return [];
  }
};

/** Grok reports cost in ticks: 1e10 ticks per USD. A partial or zero (unpriced) cost is not used. */
export const grokCost = (u: any): number | undefined =>
  typeof u?.costUsdTicks === "number" && Number.isFinite(u.costUsdTicks) && u.costUsdTicks > 0 && u.costIsPartial !== true
    ? u.costUsdTicks / 1e10
    : undefined;

/**
 * Grok usage counters: inputTokens is the whole prompt (cached reads and cache writes included, totalTokens =
 * inputTokens + outputTokens) and reasoningTokens are part of outputTokens. Turn buckets must not overlap.
 */
function grokTurn(sessionId: string, ts: number, model: string, u: any, subagent: boolean): Turn | null {
  const prompt = n(u?.inputTokens);
  const cacheRead = Math.min(n(u?.cachedReadTokens), prompt);
  const cacheWrite = Math.min(n(u?.cacheCreationTokens), prompt - cacheRead);
  const t: Turn = {
    agent: "grok",
    sessionId,
    thread: "main",
    ts,
    model: model || "unknown",
    input: Math.max(0, prompt - cacheRead - cacheWrite),
    output: n(u?.outputTokens),
    cacheRead,
    cacheWrite5m: cacheWrite,
    cacheWrite1h: 0,
    sidechain: subagent,
    toolCalls: 0,
  };
  if (t.input + t.output + t.cacheRead + t.cacheWrite5m === 0) return null;
  const cost = grokCost(u);
  if (cost !== undefined) t.recordedCost = cost;
  return t;
}

/** One Turn per model of a prompt (Grok aggregates every model call of a prompt into one usage record). */
function turnsOf(sessionId: string, ts: number, usage: any, fallbackModel: string, subagent: boolean): Turn[] {
  const per = usage?.modelUsage && typeof usage.modelUsage === "object" ? Object.entries<any>(usage.modelUsage) : [];
  const rows: [string, any][] = per.length ? per : [[usage?.primaryModelId || fallbackModel, usage]];
  return rows.map(([model, u]) => grokTurn(sessionId, ts, model, u, subagent)).filter((t): t is Turn => t !== null);
}

const NEEDLES = ['"turn_completed"', '"tool_call"', '"user_message_chunk"'];

/**
 * Grok CLI (2.x) keeps one folder per session: $GROK_HOME/sessions/<url-encoded cwd>/<session id>/ with
 * summary.json (info.id, info.cwd), usage.json (session and per-prompt totals), updates.jsonl (the ACP update
 * stream: user_message_chunk, tool_call, turn_completed with usage per model) and prompt_context.json
 * (is_non_interactive). Child sessions of subagents live in the same tree; a parent lists them under subagents/.
 */
export function scanGrok(ds: Dataset, opts: ScanOptions): void {
  const root = grokSessionsDir(opts);
  if (!existsSync(root)) {
    ds.sources.push({ agent: "grok", found: false, files: 0, note: "no ~/.grok/sessions folder" });
    return;
  }
  const dirs: string[] = [];
  for (const group of list(root)) {
    const g = join(root, group);
    if (!isDir(g)) continue;
    for (const id of list(g)) {
      const d = join(g, id);
      if (isDir(d) && (existsSync(join(d, "updates.jsonl")) || existsSync(join(d, "usage.json")))) dirs.push(d);
    }
  }
  // Subagent children: named by the parent's subagents/<child>/ folder (or its meta.json), or by a parent id in summary.json.
  const children = new Set<string>();
  for (const d of dirs) {
    for (const entry of list(join(d, "subagents"))) {
      const meta = readJson(join(d, "subagents", entry, "meta.json")) ?? readJson(join(d, "subagents", entry));
      children.add(entry.replace(/\.json$/, ""));
      for (const k of ["sessionId", "session_id", "childSessionId", "child_session_id", "id"])
        if (typeof meta?.[k] === "string") children.add(meta[k]);
    }
  }
  const since = opts.since ?? 0;
  let files = 0;
  for (const [i, d] of dirs.entries()) {
    opts.onProgress?.("grok", i, dirs.length);
    const updates = join(d, "updates.jsonl");
    if (since && Math.max(mtime(updates), mtime(join(d, "usage.json"))) < since) continue;
    files++;
    const summary = readJson(join(d, "summary.json"));
    const sessionId: string = typeof summary?.info?.id === "string" ? summary.info.id : basename(d);
    const subagent =
      children.has(sessionId) ||
      children.has(basename(d)) ||
      typeof summary?.parent_session_id === "string" ||
      typeof summary?.parentSessionId === "string";
    const meta: SessionMeta = { agent: "grok", id: sessionId, subagent, times: [] };
    const cwd = grokCwd(d, summary);
    if (cwd) meta.cwd = cwd;
    const ctx = readJson(join(d, "prompt_context.json"));
    if (typeof ctx?.is_non_interactive === "boolean") meta.automated = ctx.is_non_interactive;
    const model = typeof summary?.current_model_id === "string" ? summary.current_model_id : "unknown";

    const turns: Turn[] = [];
    const toolIds = new Set<string>();
    let pendingTools = 0;
    const prompts = new Map<string, { ts: number; text: string[] }>();
    if (existsSync(updates)) {
      try {
        eachLogLine(updates, NEEDLES, 4096, (o) => {
          const ts = parseTs(o.timestamp);
          const up = o.params?.update;
          if (!ts || !up) return;
          meta.times.push(ts);
          if (up.sessionUpdate === "tool_call") {
            const id = typeof up.toolCallId === "string" ? up.toolCallId : `${ts}:${toolIds.size}`;
            if (toolIds.has(id)) return;
            toolIds.add(id);
            const name = up._meta?.["x.ai/tool"]?.name ?? up.title;
            ds.tools.push({ agent: "grok", sessionId, ts, name: typeof name === "string" ? name : "unknown" });
            pendingTools++;
          } else if (up.sessionUpdate === "turn_completed") {
            const made = turnsOf(sessionId, ts, up.usage, model, subagent);
            if (made[0]) {
              made[0].toolCalls = pendingTools;
              pendingTools = 0;
            }
            for (const x of made) turns.push(x);
          } else if (up.sessionUpdate === "user_message_chunk" && typeof up.content?.text === "string") {
            const key = String(up._meta?.promptIndex ?? ts);
            const p = prompts.get(key) ?? { ts, text: [] };
            p.text.push(up.content.text);
            prompts.set(key, p);
          }
        });
      } catch {
        // unreadable stream: usage.json below still gives the totals
      }
    }
    if (!turns.length) {
      // No turn_completed records: fall back to usage.json's per-prompt totals.
      const usage = readJson(join(d, "usage.json"));
      for (const t of Array.isArray(usage?.turns) ? usage.turns : []) {
        const ts = parseTs(t?.endedAt);
        if (!ts) continue;
        meta.times.push(ts);
        for (const x of turnsOf(sessionId, ts, t, model, subagent)) turns.push(x);
      }
    }
    if (pendingTools && turns.length) turns[turns.length - 1]!.toolCalls += pendingTools;
    for (const x of turns) ds.turns.push(x);
    if (!subagent)
      for (const p of prompts.values()) {
        const text = cleanPrompt(p.text.join(""));
        if (text) ds.prompts.push({ agent: "grok", sessionId, ts: p.ts, text });
      }
    if (meta.times.length) ds.sessions.push(meta);
  }
  opts.onProgress?.("grok", dirs.length, dirs.length);
  ds.sources.push({ agent: "grok", found: true, files });
}

/** summary.json info.cwd, else the group folder's .cwd file (used when the encoded name is too long), else the decoded folder name. */
function grokCwd(dir: string, summary: any): string | undefined {
  if (typeof summary?.info?.cwd === "string" && summary.info.cwd) return summary.info.cwd;
  const group = dirname(dir);
  try {
    const c = readFileSync(join(group, ".cwd"), "utf8").trim();
    if (c) return c;
  } catch {}
  try {
    const decoded = decodeURIComponent(basename(group));
    return decoded.startsWith("/") ? decoded : undefined;
  } catch {
    return undefined;
  }
}

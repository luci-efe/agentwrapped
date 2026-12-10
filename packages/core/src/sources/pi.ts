import { existsSync, readdirSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { cleanPrompt } from "../prompts";
import type { Dataset, SessionMeta, Turn } from "../types";
import type { ScanOptions } from "./claude";
import { eachLogLine, mtime, parseTs, walk } from "./fsutil";

type PiAgent = "pi" | "omp";

const tilde = (p: string, home: string) => (p === "~" ? home : p.startsWith("~/") ? join(home, p.slice(2)) : p);
const list = (p: string) => {
  try {
    return readdirSync(p);
  } catch {
    return [];
  }
};

/**
 * pi (@earendil-works/pi-coding-agent, config.js): sessions live in <agent dir>/sessions, where the agent dir is
 * PI_CODING_AGENT_DIR (tilde expanded) or ~/.pi/agent. PI_CODING_AGENT_SESSION_DIR replaces the sessions folder.
 * (A sessionDir in settings.json is not read.)
 */
export function piSessionDirs({ home, env = {} }: ScanOptions): string[] {
  if (env.PI_CODING_AGENT_SESSION_DIR) return [tilde(env.PI_CODING_AGENT_SESSION_DIR, home)].filter(existsSync);
  const agentDir = env.PI_CODING_AGENT_DIR ? tilde(env.PI_CODING_AGENT_DIR, home) : join(home, ".pi", "agent");
  return [join(agentDir, "sessions")].filter(existsSync);
}

/**
 * oh-my-pi (@oh-my-pi/pi-utils dirs.ts): ~/<PI_CONFIG_DIR or .omp>/agent/sessions, named profiles under
 * profiles/<name>/agent/sessions, and $XDG_DATA_HOME/omp/sessions (+ profiles/<name>/sessions) once migrated.
 * PI_CODING_AGENT_DIR is shared with pi and is left to pi so one folder is never counted twice.
 */
export function ompSessionDirs({ home, env = {} }: ScanOptions): string[] {
  const root = join(home, env.PI_CONFIG_DIR || ".omp");
  const dirs = [join(root, "agent", "sessions")];
  for (const p of list(join(root, "profiles"))) dirs.push(join(root, "profiles", p, "agent", "sessions"));
  if (env.XDG_DATA_HOME) {
    const x = join(env.XDG_DATA_HOME, "omp");
    dirs.push(join(x, "sessions"));
    for (const p of list(join(x, "profiles"))) dirs.push(join(x, "profiles", p, "sessions"));
  }
  return dirs.filter(existsSync);
}

const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/** pi's usage buckets don't overlap (totalTokens = input + output + cacheRead + cacheWrite); reasoning is inside output. */
function usageTurn(agent: PiAgent, sessionId: string, ts: number, model: string, u: any, subagent: boolean): Turn | null {
  if (!u || typeof u !== "object") return null;
  const t: Turn = {
    agent,
    sessionId,
    thread: "main",
    ts,
    model: model || "unknown",
    input: n(u.input),
    output: n(u.output),
    cacheRead: n(u.cacheRead),
    cacheWrite5m: n(u.cacheWrite),
    cacheWrite1h: 0,
    sidechain: subagent,
    toolCalls: 0,
  };
  if (t.input + t.output + t.cacheRead + t.cacheWrite5m === 0) return null; // aborted or failed request
  // cost.total comes from pi's model registry; 0 also means "no rate configured" (custom providers), so only > 0 counts.
  const cost = u.cost?.total;
  if (typeof cost === "number" && Number.isFinite(cost) && cost > 0) t.recordedCost = cost;
  return t;
}

const textOf = (content: unknown): string =>
  typeof content === "string"
    ? content
    : Array.isArray(content)
      ? content
          .filter((c: any) => c?.type === "text" && typeof c.text === "string")
          .map((c: any) => c.text)
          .join("\n")
      : "";

/**
 * pi and oh-my-pi share one session format (pi docs/session-format.md, version 3): one JSONL file per session with a
 * {type:"session", id, cwd, timestamp} header (oh-my-pi may put a {type:"title"} line first), then entries such as
 * {type:"message", message:{role, content, model, usage, responseId?}}, and compaction / branch_summary entries
 * whose usage also counts. oh-my-pi subagent runs are separate files in the parent's artifact folder
 * (<parent>.jsonl → <parent>/<task>.jsonl) and start with a session_init entry. Neither tool stores an
 * interactive/headless marker, so `automated` stays unset.
 */
export function scanPiLike(agent: PiAgent, ds: Dataset, opts: ScanOptions): void {
  const dirs = agent === "pi" ? piSessionDirs(opts) : ompSessionDirs(opts);
  const label = agent === "pi" ? "~/.pi/agent/sessions" : "~/.omp/agent/sessions";
  if (!dirs.length) {
    ds.sources.push({ agent, found: false, files: 0, note: `no ${label} folder` });
    return;
  }
  const seen = new Set<string>();
  const all = dirs.flatMap((d) => walk(d, (f) => f.endsWith(".jsonl"), [], seen));
  const files = all.filter((f) => !opts.since || mtime(f) >= opts.since);
  const present = new Set(all);
  const seenMsg = new Set<string>(); // forks and clones copy entries into a new file
  const seenTool = new Set<string>();
  const seenPrompt = new Set<string>();
  let skipped = 0;

  for (const [fi, file] of files.entries()) {
    opts.onProgress?.(agent, fi, files.length);
    const dir = dirname(file);
    let subagent = agent === "omp" && present.has(`${dir}.jsonl`); // <parent>/<task>.jsonl next to <parent>.jsonl
    let sessionId = basename(file, ".jsonl");
    let cwd: string | undefined;
    let model = "unknown";
    const times: number[] = [];
    const turns: Turn[] = [];
    const tools: { ts: number; name: string }[] = [];
    const prompts: { ts: number; text: string }[] = [];
    try {
      eachLogLine(file, null, 0, (o) => {
        const ts = parseTs(o.timestamp);
        if (o.type === "session") {
          if (typeof o.id === "string" && o.id) sessionId = o.id;
          if (typeof o.cwd === "string" && o.cwd) cwd = o.cwd;
          return;
        }
        if (o.type === "session_init") {
          subagent = true;
          return;
        }
        if (!ts) return;
        times.push(ts);
        if ((o.type === "compaction" || o.type === "branch_summary") && o.usage) {
          // The entry names no model; the summary is written by the session's current model.
          const t = usageTurn(agent, sessionId, ts, model, o.usage, subagent);
          if (t) turns.push(t);
          return;
        }
        if (o.type !== "message" || !o.message) return;
        const m = o.message;
        if (m.role === "assistant") {
          if (typeof m.model === "string" && m.model) model = m.model;
          const content: any[] = Array.isArray(m.content) ? m.content : [];
          const calls = content.filter((c) => c?.type === "toolCall");
          const key = `${m.provider}|${m.model}|${m.responseId ?? ""}|${m.timestamp ?? o.timestamp}|${n(m.usage?.totalTokens)}`;
          if (seenMsg.has(key)) return;
          seenMsg.add(key);
          const t = usageTurn(agent, sessionId, parseTs(m.timestamp) || ts, m.model, m.usage, subagent);
          for (const c of calls) {
            const id = typeof c.id === "string" ? `${sessionId}:${c.id}` : null;
            if (id && seenTool.has(id)) continue;
            if (id) seenTool.add(id);
            tools.push({ ts, name: typeof c.name === "string" ? c.name : "unknown" });
          }
          if (t) {
            t.toolCalls = calls.length;
            turns.push(t);
          }
          return;
        }
        // A person's prompt: role user, not written by the agent (oh-my-pi marks those attribution "agent" or synthetic).
        if (m.role === "user" && m.attribution !== "agent" && !m.synthetic) {
          const text = cleanPrompt(textOf(m.content));
          const key = `${m.timestamp ?? o.timestamp}|${text}`;
          if (text && !seenPrompt.has(key)) {
            seenPrompt.add(key);
            prompts.push({ ts: parseTs(m.timestamp) || ts, text });
          }
        }
      });
    } catch {
      skipped++;
      continue;
    }
    for (const t of turns) {
      t.sessionId = sessionId;
      t.sidechain = subagent;
    }
    for (const x of turns) ds.turns.push(x);
    for (const x of tools) ds.tools.push({ agent, sessionId, ts: x.ts, name: x.name });
    if (!subagent) for (const p of prompts) ds.prompts.push({ agent, sessionId, ts: p.ts, text: p.text });
    if (times.length) {
      const meta: SessionMeta = { agent, id: sessionId, subagent, times };
      if (cwd) meta.cwd = cwd;
      ds.sessions.push(meta);
    }
  }
  opts.onProgress?.(agent, files.length, files.length);
  const note = skipped ? `${skipped} of ${files.length} files couldn't be read` : undefined;
  ds.sources.push({ agent, found: true, files: files.length, ...(note ? { note } : {}) });
}

export const scanPi = (ds: Dataset, opts: ScanOptions) => scanPiLike("pi", ds, opts);
export const scanOmp = (ds: Dataset, opts: ScanOptions) => scanPiLike("omp", ds, opts);

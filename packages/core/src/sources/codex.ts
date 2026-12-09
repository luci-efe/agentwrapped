import { existsSync } from "node:fs";
import { basename, join } from "node:path";
import { cleanPrompt } from "../prompts";
import type { Dataset, SessionMeta, Turn } from "../types";
import type { ScanOptions } from "./claude";
import { canReadZstd, eachLogLine, mtime, parseTs, walk } from "./fsutil";

export function codexDirs({ home, env = {} }: ScanOptions): string[] {
  const set = (env.CODEX_HOME ?? "")
    .split(",")
    .map((d) => d.trim())
    .filter(Boolean);
  const roots = set.length ? set : [join(home, ".codex")]; // an empty CODEX_HOME counts as unset
  return roots.flatMap((r) => [join(r, "sessions"), join(r, "archived_sessions")]).filter(existsSync);
}

const NEEDLES = [
  "token_count",
  "turn_context",
  "session_meta",
  "UserMessage",
  "user_message",
  "SubAgentActivity",
  "function_call",
  "custom_tool_call",
];
/** Every line we use names its type in the first few hundred bytes; tool output after that is never decoded. */
export const CODEX_HEAD = 512;
const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/**
 * session_meta.payload.source is Codex's SessionSource enum (checked in the 0.167 binary: cli, vscode, exec, mcp,
 * custom, internal, subagent, unknown). "exec" is `codex exec` (headless) and "mcp" is `codex mcp-server` driven by
 * another program; "cli" is the TUI and "vscode" is the app-server used by the IDE extension and the desktop app.
 * Subagent threads carry an object ({subagent: ...}) and are counted as subagents instead.
 *
 * The app-server also serves other programs (bots, daemons, ACP bridges): they report source "vscode" too, with
 * their own originator (the client name they pass to Codex). Codex's own apps name themselves codex-tui,
 * codex_vscode, codex_cli_rs, "Codex Desktop" and so on, so an app-server session whose originator does not start
 * with "codex" is treated as automated.
 */
export function codexAutomated(source: unknown, originator?: unknown): boolean | undefined {
  if (source === "exec" || source === "mcp") return true;
  if (source === "vscode" && typeof originator === "string" && originator.trim() && !/^codex/i.test(originator.trim())) return true;
  if (source === "cli" || source === "vscode") return false;
  return undefined;
}

export function scanCodex(ds: Dataset, opts: ScanOptions): void {
  const dirs = codexDirs(opts);
  if (!dirs.length) {
    ds.sources.push({ agent: "codex", found: false, files: 0, note: "no ~/.codex/sessions folder" });
    return;
  }
  const all = dirs.flatMap((d) => walk(d, (f) => /\.jsonl(\.zst|\.gz)?$/.test(f)));
  // When both a plain and a compressed copy exist, the plain one wins.
  const plain = new Set(all.filter((f) => f.endsWith(".jsonl")));
  const files = all
    .filter((f) => f.endsWith(".jsonl") || !plain.has(f.replace(/\.(zst|gz)$/, "")))
    .filter((f) => !opts.since || mtime(f) >= opts.since);
  const seenUsage = new Set<string>();
  let skipped = 0;
  const seenPrompt = new Set<string>();

  for (const [fi, file] of files.entries()) {
    opts.onProgress?.("codex", fi, files.length);
    let sessionId = basename(file)
      .replace(/^rollout-[\dT:-]+?-(?=[0-9a-f]{8}-)/, "")
      .replace(/\.jsonl.*$/, "");
    let model = "gpt-5";
    let subagent = false;
    let automated: boolean | undefined;
    let cwd: string | undefined;
    let lastTotal = -1;
    const times: number[] = [];
    const agentState = new Map<string, "running" | "done">();
    // A file that fails midway (corrupt .zst) is dropped whole, as before streaming.
    const mark = [ds.turns.length, ds.tools.length, ds.prompts.length, ds.polls.length] as const;
    try {
      eachLogLine(file, NEEDLES, CODEX_HEAD, (o) => {
        const ts = parseTs(o.timestamp);
        if (ts) times.push(ts);
        const p = o.payload ?? {};
        if (o.type === "session_meta") {
          if (typeof p.id === "string") sessionId = p.id;
          automated ??= codexAutomated(p.source, p.originator);
          if (!cwd && typeof p.cwd === "string" && p.cwd) cwd = p.cwd;
          if (p.agent_path || p.agent_role || p.agent_nickname || (p.source && typeof p.source === "object" && "subagent" in p.source))
            subagent = true;
          return;
        }
        if (o.type === "turn_context") {
          if (typeof p.model === "string") model = p.model;
          return;
        }
        if (o.type === "event_msg" && p.type === "token_count") {
          const info = p.info;
          const total = info?.total_token_usage;
          if (!total) return;
          const tt = n(total.total_tokens);
          if (tt === lastTotal) return; // repeated snapshot, nothing new was billed
          const last = info.last_token_usage ?? null;
          const delta = last ?? {
            input_tokens: n(total.input_tokens),
            cached_input_tokens: n(total.cached_input_tokens),
            output_tokens: n(total.output_tokens),
          };
          lastTotal = tt;
          // Forked threads replay their parent's events; identical snapshots are counted once.
          const key = `${o.timestamp}|${tt}|${n(delta.total_tokens)}`;
          if (seenUsage.has(key)) return;
          seenUsage.add(key);
          const inputAll = n(delta.input_tokens ?? delta.prompt_tokens);
          const cached = Math.min(n(delta.cached_input_tokens ?? delta.cache_read_input_tokens ?? delta.cached_tokens), inputAll);
          const write = Math.min(n(delta.cache_write_input_tokens), inputAll - cached);
          const t: Turn = {
            agent: "codex",
            sessionId,
            thread: "main",
            ts,
            model,
            input: Math.max(0, inputAll - cached - write),
            output: n(delta.output_tokens ?? delta.completion_tokens),
            cacheRead: cached,
            cacheWrite5m: write,
            cacheWrite1h: 0,
            sidechain: subagent,
            toolCalls: 0,
          };
          ds.turns.push(t);
          return;
        }
        if (o.type === "event_msg" && p.type === "user_message" && typeof p.message === "string") {
          pushPrompt(p.message, ts, `${sessionId}:${o.timestamp}`);
          return;
        }
        if (o.type === "event_msg" && p.type === "item_completed" && p.item) {
          const item = p.item;
          if (item.type === "UserMessage" && Array.isArray(item.content)) {
            const raw = item.content
              .filter((c: any) => c?.type === "text")
              .map((c: any) => c.text)
              .join("\n");
            pushPrompt(raw, ts, item.id ?? `${sessionId}:${o.timestamp}`);
          } else if (item.type === "SubAgentActivity" && typeof item.agent_thread_id === "string") {
            const id = item.agent_thread_id;
            if (item.kind === "completed") agentState.set(id, "done");
            else if (item.kind === "started") agentState.set(id, "running");
            else if (item.kind === "interacted" && agentState.get(id) === "done") ds.polls.push({ agent: "codex", sessionId, ts });
          }
          return;
        }
        if (o.type === "response_item" && (p.type === "function_call" || p.type === "custom_tool_call") && typeof p.name === "string") {
          ds.tools.push({ agent: "codex", sessionId, ts, name: p.name });
          const lastTurn = ds.turns[ds.turns.length - 1];
          if (lastTurn?.sessionId === sessionId) lastTurn.toolCalls++;
        }
      });
    } catch {
      ds.turns.length = mark[0];
      ds.tools.length = mark[1];
      ds.prompts.length = mark[2];
      ds.polls.length = mark[3];
      skipped++;
      continue;
    }
    if (times.length) {
      const meta: SessionMeta = { agent: "codex", id: sessionId, subagent, times };
      if (automated !== undefined && !subagent) meta.automated = automated;
      if (cwd) meta.cwd = cwd;
      ds.sessions.push(meta);
    }

    function pushPrompt(raw: string, ts: number, key: string) {
      if (subagent || !ts || seenPrompt.has(key)) return;
      const text = cleanPrompt(raw);
      if (!text) return;
      seenPrompt.add(key);
      ds.prompts.push({ agent: "codex", sessionId, ts, text });
    }
  }
  const zst = files.filter((f) => f.endsWith(".zst")).length;
  const note = skipped
    ? `${skipped} of ${files.length} files couldn't be read${zst && !canReadZstd() ? " (compressed rollouts need Node 22.15+ or Bun)" : ""}`
    : undefined;
  ds.sources.push({ agent: "codex", found: true, files: files.length, ...(note ? { note } : {}) });
}

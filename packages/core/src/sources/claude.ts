import { existsSync } from "node:fs";
import { basename, join } from "node:path";
import { cleanPrompt } from "../prompts";
import type { Dataset, SessionMeta, Turn } from "../types";
import { eachLogLine, mtime, parseTs, walk } from "./fsutil";

export interface ScanOptions {
  home: string;
  /** Called after each file, for a progress line. */
  onProgress?: (agent: import("../types").Agent, done: number, total: number) => void;
  since?: number;
  env?: Record<string, string | undefined>;
}

export function claudeDirs({ home, env = {} }: ScanOptions): string[] {
  const fromEnv =
    env.CLAUDE_CONFIG_DIR?.split(",")
      .map((d) => d.trim().replace(/^~(?=$|\/)/, home))
      .filter(Boolean) ?? [];
  const dirs = fromEnv.length
    ? fromEnv.map((d) => (basename(d) === "projects" ? join(d, "..") : d))
    : [join(env.XDG_CONFIG_HOME || join(home, ".config"), "claude"), join(home, ".claude")];
  return [...new Set(dirs)].filter((d) => existsSync(join(d, "projects")));
}

const POLL_TOOLS = new Set(["TaskOutput", "AgentOutputTool", "BashOutput"]);
const DONE = new Set(["completed", "failed", "killed", "cancelled"]);

function usageOf(u: any) {
  // Advisor-style responses carry several iterations; the top level covers only the first.
  const parts: any[] = Array.isArray(u.iterations) && u.iterations.length > 1 ? u.iterations : [u];
  let input = 0,
    output = 0,
    cacheRead = 0,
    w5 = 0,
    w1 = 0;
  for (const p of parts) {
    input += p.input_tokens ?? 0;
    output += p.output_tokens ?? 0;
    cacheRead += p.cache_read_input_tokens ?? 0;
    const cw = p.cache_creation_input_tokens ?? 0;
    const b = p.cache_creation;
    if (b && (typeof b.ephemeral_5m_input_tokens === "number" || typeof b.ephemeral_1h_input_tokens === "number")) {
      w1 += b.ephemeral_1h_input_tokens ?? 0;
      w5 += b.ephemeral_5m_input_tokens ?? 0;
    } else w5 += cw;
  }
  return { input, output, cacheRead, cacheWrite5m: w5, cacheWrite1h: w1 };
}

/**
 * Claude Code writes `entrypoint` (CLAUDE_CODE_ENTRYPOINT) on every line. Checked in the 2.x binary: "cli" is an
 * interactive terminal; "sdk-cli" is -p/--print, --init-only, --sdk-url or a non-TTY stdout; "sdk-ts"/"sdk-py" are the
 * Agent SDKs; "mcp" is `claude mcp serve`; "claude-code-github-action" is the GitHub Action. Desktop, IDE and remote
 * (web/mobile) entrypoints are people typing. Anything else stays unknown.
 */
export function claudeAutomated(entrypoint: unknown): boolean | undefined {
  if (typeof entrypoint !== "string" || !entrypoint) return undefined;
  if (entrypoint.startsWith("sdk-") || entrypoint === "mcp" || entrypoint === "claude-code-github-action") return true;
  if (
    entrypoint === "cli" ||
    entrypoint.startsWith("claude-desktop") ||
    entrypoint === "claude-vscode" ||
    entrypoint === "claude-in-teams" ||
    entrypoint.startsWith("remote")
  )
    return false;
  return undefined;
}

export function scanClaude(ds: Dataset, opts: ScanOptions): void {
  const dirs = claudeDirs(opts);
  if (!dirs.length) {
    ds.sources.push({ agent: "claude", found: false, files: 0, note: "no ~/.claude/projects folder" });
    return;
  }
  const files = dirs
    .flatMap((d) => walk(join(d, "projects"), (n) => n.endsWith(".jsonl")))
    .filter((f) => !opts.since || mtime(f) >= opts.since);
  const turns = new Map<string, Turn>();
  const seenTools = new Set<string>();
  const seenPrompts = new Set<string>();
  const sessions = new Map<string, { subagent: boolean; times: number[]; entrypoint?: string; cwd?: string }>();
  const pollTarget = new Map<string, string>();
  const doneTargets = new Set<string>();

  for (const [fi, file] of files.entries()) {
    opts.onProgress?.("claude", fi, files.length);
    const subagentFile = file.includes(`${"/"}subagents${"/"}`);
    try {
      eachLogLine(file, null, 0, (o) => {
        const ts = parseTs(o.timestamp);
        const sessionId: string = o.sessionId ?? basename(file, ".jsonl");
        if (ts) {
          const key = `claude:${sessionId}`;
          const s = sessions.get(key) ?? { subagent: subagentFile, times: [] };
          if (!o.isSidechain) s.subagent = false;
          s.times.push(ts);
          if (s.entrypoint === undefined && typeof o.entrypoint === "string") s.entrypoint = o.entrypoint;
          if (s.cwd === undefined && typeof o.cwd === "string" && o.cwd) s.cwd = o.cwd;
          sessions.set(key, s);
        }
        const msg = o.message;
        if (o.type === "assistant" && msg?.usage && msg.model && msg.model !== "<synthetic>" && !o.isApiErrorMessage) {
          const u = usageOf(msg.usage);
          const content: any[] = Array.isArray(msg.content) ? msg.content : [];
          const key = msg.id ? `${msg.id}:${o.requestId ?? ""}` : `${sessionId}:${o.timestamp}:${o.uuid}`;
          const ttl = o.promptCacheRequested === "1h" || u.cacheWrite1h > 0 ? "1h" : o.promptCacheRequested === "5m" ? "5m" : undefined;
          const t: Turn = {
            agent: "claude",
            sessionId,
            thread: o.agentId ?? (o.isSidechain ? "side" : "main"),
            ts,
            model: msg.model,
            ...u,
            sidechain: !!o.isSidechain,
            ttl,
            toolCalls: content.filter((c) => c?.type === "tool_use").length,
          };
          const prev = turns.get(key);
          // Responses are split over several lines and copied into several transcripts: keep the best copy.
          if (
            !prev ||
            (prev.sidechain && !t.sidechain) ||
            (prev.sidechain === t.sidechain &&
              t.input + t.output + t.cacheRead + t.cacheWrite5m + t.cacheWrite1h >
                prev.input + prev.output + prev.cacheRead + prev.cacheWrite5m + prev.cacheWrite1h)
          ) {
            t.toolCalls = Math.max(t.toolCalls, prev?.toolCalls ?? 0);
            turns.set(key, t);
          } else if (prev) prev.toolCalls = Math.max(prev.toolCalls, t.toolCalls);
          for (const c of content) {
            if (c?.type !== "tool_use" || !c.id || seenTools.has(c.id)) continue;
            seenTools.add(c.id);
            const name = String(c.name ?? "");
            const skill = name === "Skill" && typeof c.input?.skill === "string" ? c.input.skill : undefined;
            ds.tools.push({ agent: "claude", sessionId, ts, name, skill });
            if (POLL_TOOLS.has(name)) {
              const target = c.input?.task_id ?? c.input?.agentId ?? c.input?.bash_id ?? c.input?.shell_id;
              if (typeof target === "string") {
                pollTarget.set(c.id, target);
                if (doneTargets.has(target)) ds.polls.push({ agent: "claude", sessionId, ts });
              }
            }
          }
          return;
        }
        if (o.type === "user" && msg) {
          const content = msg.content;
          if (Array.isArray(content)) {
            for (const c of content) {
              if (c?.type !== "tool_result") continue;
              const target = pollTarget.get(c.tool_use_id);
              const status = o.toolUseResult?.status ?? o.toolUseResult?.task?.status;
              if (target && typeof status === "string" && DONE.has(status)) doneTargets.add(target);
            }
          }
          if (o.isSidechain || o.isMeta || o.promptSource === "system") return;
          let raw = "";
          if (typeof content === "string") raw = content;
          else if (Array.isArray(content) && content.every((c: any) => c?.type === "text" || c?.type === "image"))
            raw = content
              .filter((c: any) => c.type === "text")
              .map((c: any) => c.text)
              .join("\n");
          const text = cleanPrompt(raw);
          const pkey = o.uuid ?? `${sessionId}:${o.timestamp}`;
          if (text && ts && !seenPrompts.has(pkey)) {
            seenPrompts.add(pkey);
            ds.prompts.push({ agent: "claude", sessionId, ts, text });
          }
          return;
        }
        if (o.type === "attachment" && o.attachment) {
          const a = o.attachment;
          if (a.type === "skill_listing") {
            if (typeof a.content === "string") {
              const names = Array.isArray(a.names) ? a.names.filter((x: unknown): x is string => typeof x === "string") : undefined;
              ds.listings.push({ agent: "claude", sessionId, ts, chars: a.content.length, kind: "skills", names });
            }
          } else if (a.type === "deferred_tools_record" && Array.isArray(a.entries)) {
            let chars = 0;
            for (const e of a.entries)
              chars +=
                (e?.name?.length ?? 0) + (e?.description?.length ?? 0) + (e?.input_schema ? JSON.stringify(e.input_schema).length : 0);
            ds.listings.push({ agent: "claude", sessionId, chars, kind: "tools" });
          }
        }
      });
    } catch {
      // unreadable file: skip it
    }
  }
  for (const x of turns.values()) ds.turns.push(x);
  for (const [id, s] of sessions) {
    const meta: SessionMeta = { agent: "claude", id: id.slice(7), subagent: s.subagent, times: s.times };
    const automated = claudeAutomated(s.entrypoint);
    if (automated !== undefined) meta.automated = automated;
    if (s.cwd) meta.cwd = s.cwd;
    ds.sessions.push(meta);
  }
  ds.sources.push({ agent: "claude", found: true, files: files.length });
}

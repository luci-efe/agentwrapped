import { existsSync } from "node:fs";
import { basename, join } from "node:path";
import { cleanPrompt } from "../prompts";
import type { Dataset } from "../types";
import type { ScanOptions } from "./claude";
import { eachJsonLine, mtime, parseTs, readLogText, walk } from "./fsutil";

/**
 * Gemini CLI chat recordings: ~/.gemini/tmp/<project>/chats/session-*.jsonl
 * (subagents in chats/<parentSessionId>/<id>.jsonl). Each line is a metadata record
 * ({sessionId, projectHash, startTime, kind}), a {$set} / {$rewindTo} update, or a message
 * {id, timestamp, type: "user" | "gemini" | "info" | ..., content, model?, tokens?, toolCalls?}.
 * A message is re-appended under the same id whenever it changes, so the last copy wins.
 * Rewound messages are still counted: their tokens were billed.
 */
const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

function promptText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content))
    return content
      .map((p) => (typeof p === "string" ? p : typeof p?.text === "string" ? p.text : ""))
      .filter(Boolean)
      .join("\n");
  return "";
}

export function scanGemini(ds: Dataset, opts: ScanOptions): void {
  const tmp = join(opts.home, ".gemini", "tmp");
  if (!existsSync(tmp)) {
    ds.sources.push({ agent: "gemini", found: false, files: 0, note: "no ~/.gemini/tmp folder" });
    return;
  }
  const files = walk(tmp, (f) => f.endsWith(".jsonl"))
    .filter((f) => basename(join(f, "..", "..")) === "chats" || basename(join(f, "..")) === "chats")
    .filter((f) => !opts.since || mtime(f) >= opts.since);

  for (const [fi, file] of files.entries()) {
    opts.onProgress?.("gemini", fi, files.length);
    let text: string;
    try {
      text = readLogText(file);
    } catch {
      continue;
    }
    let sessionId = basename(file).replace(/\.jsonl$/, "");
    let subagent = basename(join(file, "..")) !== "chats";
    const times: number[] = [];
    const msgs = new Map<string, any>();
    eachJsonLine(text, null, (o) => {
      if (typeof o.sessionId === "string" && typeof o.projectHash === "string") {
        sessionId = o.sessionId;
        if (o.kind === "subagent") subagent = true;
        const ts = parseTs(o.startTime);
        if (ts) times.push(ts);
        return;
      }
      if (typeof o.id === "string" && typeof o.type === "string") msgs.set(o.id, o);
    });
    for (const m of msgs.values()) {
      const ts = parseTs(m.timestamp);
      if (ts) times.push(ts);
      if (m.type === "user") {
        if (subagent || !ts) continue;
        const clean = cleanPrompt(promptText(m.content));
        if (clean) ds.prompts.push({ agent: "gemini", sessionId, ts, text: clean });
        continue;
      }
      if (m.type !== "gemini") continue;
      const calls = Array.isArray(m.toolCalls) ? m.toolCalls.filter((c: any) => typeof c?.name === "string") : [];
      for (const c of calls) ds.tools.push({ agent: "gemini", sessionId, ts, name: c.name });
      const tk = m.tokens;
      if (!tk || typeof tk !== "object") continue;
      // input (promptTokenCount) includes cached tokens; tool-use prompt tokens are billed as input, thoughts as output.
      const inputAll = n(tk.input) + n(tk.tool);
      const cached = Math.min(n(tk.cached), inputAll);
      ds.turns.push({
        agent: "gemini",
        sessionId,
        thread: "main",
        ts,
        model: typeof m.model === "string" ? m.model : "gemini",
        input: inputAll - cached,
        output: n(tk.output) + n(tk.thoughts),
        cacheRead: cached,
        cacheWrite5m: 0,
        cacheWrite1h: 0,
        sidechain: subagent,
        toolCalls: calls.length,
      });
    }
    if (times.length) ds.sessions.push({ agent: "gemini", id: sessionId, subagent, times });
  }
  ds.sources.push({ agent: "gemini", found: true, files: files.length });
}

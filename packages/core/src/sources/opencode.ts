import { existsSync } from "node:fs";
import { join } from "node:path";
import { cleanPrompt } from "../prompts";
import type { Dataset, SessionMeta, Turn } from "../types";
import type { ScanOptions } from "./claude";
import { openReadOnly, type Row } from "./sqlite";

export function opencodeDb({ home, env = {} }: ScanOptions): string {
  return join(env.XDG_DATA_HOME || join(home, ".local", "share"), "opencode", "opencode.db");
}

const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/**
 * OpenCode (1.x) keeps everything in opencode.db: `session` (id, parent_id), `message` (data JSON with
 * role, modelID, tokens{input,output,reasoning,cache{read,write}}, cost in USD) and `part` (data JSON: text, tool, ...).
 * Token fields don't overlap: tokens.total = input + output + reasoning + cache.read + cache.write.
 */
export async function scanOpenCode(ds: Dataset, opts: ScanOptions): Promise<void> {
  const path = opencodeDb(opts);
  const db = existsSync(path) ? await openReadOnly(path) : null;
  if (!db) {
    ds.sources.push({ agent: "opencode", found: false, files: 0, note: "no OpenCode database found" });
    return;
  }
  const since = opts.since ?? 0;
  const safe = (sql: string, ...p: unknown[]): Row[] => {
    try {
      return db.all(sql, ...p);
    } catch {
      return [];
    }
  };
  const parents = new Map<string, boolean>();
  const dirs = new Map<string, string>();
  let rows = safe("SELECT id, parent_id, directory FROM session");
  if (!rows.length) rows = safe("SELECT id, parent_id FROM session"); // older schema without directory
  for (const r of rows) {
    parents.set(String(r.id), r.parent_id != null && r.parent_id !== "");
    if (typeof r.directory === "string" && r.directory) dirs.set(String(r.id), r.directory);
  }

  // json_valid guards every row: malformed JSON is skipped instead of failing the whole query.
  const messages = safe(
    `SELECT id, session_id AS s, time_created AS t,
       json_extract(data,'$.role') AS role, json_extract(data,'$.modelID') AS model,
       json_extract(data,'$.tokens.input') AS i, json_extract(data,'$.tokens.output') AS o,
       json_extract(data,'$.tokens.reasoning') AS r, json_extract(data,'$.tokens.cache.read') AS cr,
       json_extract(data,'$.tokens.cache.write') AS cw, json_extract(data,'$.time.created') AS tc,
       json_extract(data,'$.cost') AS cost
     FROM message WHERE json_valid(data) AND time_created >= ? ORDER BY time_created`,
    since,
  );
  const sessions = new Map<string, SessionMeta>();
  const turnByMsg = new Map<string, Turn>();
  const userMsg = new Map<string, { s: string; ts: number }>();
  for (const [i, m] of messages.entries()) {
    if (i % 500 === 0) opts.onProgress?.("opencode", i, messages.length);
    const sessionId = String(m.s);
    const ts = n(m.tc) || n(m.t);
    if (!ts) continue;
    const subagent = parents.get(sessionId) ?? false;
    let meta = sessions.get(sessionId);
    if (!meta) {
      // OpenCode stores no interactive/headless marker (session and message JSON checked), so automated stays unset.
      meta = { agent: "opencode", id: sessionId, subagent, times: [] };
      const cwd = dirs.get(sessionId);
      if (cwd) meta.cwd = cwd;
      sessions.set(sessionId, meta);
    }
    meta.times.push(ts);
    if (m.role === "user") userMsg.set(String(m.id), { s: sessionId, ts });
    if (m.role !== "assistant") continue;
    const t: Turn = {
      agent: "opencode",
      sessionId,
      thread: "main",
      ts,
      model: typeof m.model === "string" && m.model ? m.model : "unknown",
      input: n(m.i),
      // Reasoning is billed as output; OpenCode stores it apart from output.
      output: n(m.o) + n(m.r),
      cacheRead: n(m.cr),
      cacheWrite5m: n(m.cw),
      cacheWrite1h: 0,
      sidechain: subagent,
      toolCalls: 0,
    };
    // OpenCode's own cost for the message in USD, priced from its models.dev table. 0 also means "no rate known"
    // (unlisted models, subscription logins), so only a positive cost is recorded.
    if (typeof m.cost === "number" && Number.isFinite(m.cost) && m.cost > 0) t.recordedCost = m.cost;
    if (t.input + t.output + t.cacheRead + t.cacheWrite5m === 0) continue; // failed request, nothing billed
    ds.turns.push(t);
    turnByMsg.set(String(m.id), t);
  }

  const parts = safe(
    `SELECT message_id AS m, session_id AS s, time_created AS t, json_extract(data,'$.type') AS type,
       json_extract(data,'$.tool') AS tool, json_extract(data,'$.state.input.name') AS skill,
       json_extract(data,'$.text') AS text, json_extract(data,'$.synthetic') AS synthetic
     FROM part WHERE json_valid(data) AND json_extract(data,'$.type') IN ('tool','text') AND time_created >= ?
     ORDER BY time_created, id`,
    since,
  );
  const promptText = new Map<string, string[]>();
  for (const p of parts) {
    const msgId = String(p.m);
    if (p.type === "tool" && typeof p.tool === "string") {
      const turn = turnByMsg.get(msgId);
      const sessionId = String(p.s);
      ds.tools.push({
        agent: "opencode",
        sessionId,
        ts: turn?.ts ?? n(p.t),
        name: p.tool,
        ...(p.tool === "skill" && typeof p.skill === "string" ? { skill: p.skill } : {}),
      });
      if (turn) turn.toolCalls++;
    } else if (p.type === "text" && typeof p.text === "string" && !p.synthetic) {
      const u = userMsg.get(msgId);
      if (!u || parents.get(u.s)) continue; // subagent prompts are written by the parent agent
      promptText.set(msgId, [...(promptText.get(msgId) ?? []), p.text]);
    }
  }
  for (const [msgId, texts] of promptText) {
    const u = userMsg.get(msgId)!;
    const text = cleanPrompt(texts.join("\n"));
    if (text) ds.prompts.push({ agent: "opencode", sessionId: u.s, ts: u.ts, text });
  }
  db.close();
  opts.onProgress?.("opencode", messages.length, messages.length);
  for (const x of sessions.values()) ds.sessions.push(x);
  ds.sources.push({ agent: "opencode", found: true, files: 1 });
}

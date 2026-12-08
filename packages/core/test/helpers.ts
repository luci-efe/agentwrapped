// Builds synthetic agent homes in a temp dir. Every value here is made up.
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { zstdCompressSync } from "node:zlib";

export function tempHome(): string {
  return mkdtempSync(join(tmpdir(), "aw-test-"));
}

export function write(path: string, content: string | Buffer) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

export const jsonl = (rows: object[]) => rows.map((r) => JSON.stringify(r)).join("\n") + "\n";

export const iso = (s: string) => new Date(s).toISOString();

export function claudeAssistant(o: {
  session: string;
  ts: string;
  id: string;
  req: string;
  model?: string;
  input?: number;
  output?: number;
  read?: number;
  w5?: number;
  w1?: number;
  side?: boolean;
  tools?: { id: string; name: string; input?: object }[];
  agentId?: string;
}) {
  return {
    type: "assistant",
    sessionId: o.session,
    timestamp: iso(o.ts),
    requestId: o.req,
    isSidechain: !!o.side,
    uuid: `u-${o.id}-${o.req}`,
    ...(o.agentId ? { agentId: o.agentId } : {}),
    message: {
      id: o.id,
      model: o.model ?? "claude-sonnet-4-5",
      role: "assistant",
      content: (o.tools ?? []).map((t) => ({ type: "tool_use", id: t.id, name: t.name, input: t.input ?? {} })),
      usage: {
        input_tokens: o.input ?? 10,
        output_tokens: o.output ?? 100,
        cache_read_input_tokens: o.read ?? 0,
        cache_creation_input_tokens: (o.w5 ?? 0) + (o.w1 ?? 0),
        cache_creation: { ephemeral_5m_input_tokens: o.w5 ?? 0, ephemeral_1h_input_tokens: o.w1 ?? 0 },
      },
    },
  };
}

export function claudeUser(o: {
  session: string;
  ts: string;
  text: string | object[];
  uuid: string;
  meta?: boolean;
  side?: boolean;
  result?: object;
}) {
  return {
    type: "user",
    sessionId: o.session,
    timestamp: iso(o.ts),
    uuid: o.uuid,
    isMeta: !!o.meta,
    isSidechain: !!o.side,
    message: { role: "user", content: o.text },
    ...(o.result ? { toolUseResult: o.result } : {}),
  };
}

export function codexTokenCount(ts: string, total: number, last: { input: number; cached: number; output: number; write?: number }) {
  return {
    timestamp: iso(ts),
    type: "event_msg",
    payload: {
      type: "token_count",
      info: {
        total_token_usage: {
          input_tokens: total,
          cached_input_tokens: 0,
          output_tokens: 0,
          reasoning_output_tokens: 0,
          total_tokens: total,
        },
        last_token_usage: {
          input_tokens: last.input,
          cached_input_tokens: last.cached,
          cache_write_input_tokens: last.write ?? 0,
          output_tokens: last.output,
          reasoning_output_tokens: 0,
          total_tokens: last.input + last.output,
        },
      },
    },
  };
}

export function writeCodex(home: string, name: string, rows: object[], compress = false) {
  const p = join(home, ".codex", "sessions", "2026", "03", "02", `${name}.jsonl${compress ? ".zst" : ""}`);
  const text = jsonl(rows);
  write(p, compress ? zstdCompressSync(Buffer.from(text)) : text);
  return p;
}

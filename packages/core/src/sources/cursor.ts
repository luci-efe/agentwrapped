import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Dataset } from "../types";
import type { ScanOptions } from "./claude";

type Row = Record<string, unknown>;
type Query = (sql: string) => Row[];

/** Opens a sqlite file read-only with whatever the runtime offers (bun:sqlite or node:sqlite). */
async function openReadOnly(path: string): Promise<{ all: Query; close: () => void } | null> {
  const bunMod = "bun:sqlite";
  const nodeMod = "node:sqlite";
  try {
    if (typeof (globalThis as any).Bun !== "undefined") {
      const { Database } = await import(bunMod);
      const db = new Database(path, { readonly: true });
      return { all: (sql) => db.query(sql).all() as Row[], close: () => db.close() };
    }
    const { DatabaseSync } = await import(nodeMod);
    const db = new DatabaseSync(path, { readOnly: true });
    return { all: (sql) => db.prepare(sql).all() as Row[], close: () => db.close() };
  } catch {
    return null;
  }
}

export function cursorPaths({ home }: ScanOptions) {
  return {
    tracking: join(home, ".cursor", "ai-tracking", "ai-code-tracking.db"),
    state: [
      join(home, "Library", "Application Support", "Cursor", "User", "globalStorage", "state.vscdb"),
      join(home, ".config", "Cursor", "User", "globalStorage", "state.vscdb"),
      join(home, "AppData", "Roaming", "Cursor", "User", "globalStorage", "state.vscdb"),
    ],
  };
}

/** Cursor keeps no token counts on disk. We count conversations and models, nothing else. */
export async function scanCursor(ds: Dataset, opts: ScanOptions): Promise<void> {
  const paths = cursorPaths(opts);
  const conversations = new Set<string>();
  const models: Record<string, number> = {};
  let firstTs: number | undefined, lastTs: number | undefined;
  let files = 0;
  const since = opts.since ?? 0;

  if (existsSync(paths.tracking)) {
    const db = await openReadOnly(paths.tracking);
    if (db) {
      files++;
      try {
        for (const r of db.all(
          "SELECT conversationId AS c, model AS m, MIN(timestamp) AS t0, MAX(timestamp) AS t1 FROM ai_code_hashes WHERE conversationId IS NOT NULL GROUP BY conversationId, model",
        )) {
          const t1 = Number(r.t1) || 0;
          if (t1 && t1 < since) continue;
          conversations.add(String(r.c));
          const m = String(r.m ?? "unknown");
          models[m] = (models[m] ?? 0) + 1;
          const t0 = Number(r.t0) || 0;
          if (t0 && (!firstTs || t0 < firstTs)) firstTs = t0;
          if (t1 && (!lastTs || t1 > lastTs)) lastTs = t1;
        }
      } catch {
        /* schema changed: report what we have */
      }
      db.close();
    }
  }
  for (const p of paths.state) {
    if (!existsSync(p)) continue;
    const db = await openReadOnly(p);
    if (!db) continue;
    files++;
    try {
      for (const r of db.all("SELECT key FROM cursorDiskKV WHERE key LIKE 'composerData:%'")) conversations.add(String(r.key).slice(13));
    } catch {
      /* older Cursor without composer data */
    }
    db.close();
  }
  if (!files) {
    ds.sources.push({ agent: "cursor", found: false, files: 0, note: "no Cursor data found" });
    return;
  }
  ds.cursor = { conversations: conversations.size, models, firstTs, lastTs };
  ds.sources.push({ agent: "cursor", found: true, files, note: "Cursor stores no token counts locally: conversations and models only" });
}

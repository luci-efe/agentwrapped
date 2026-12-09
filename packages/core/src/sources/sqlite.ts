export type Row = Record<string, unknown>;
export type Query = (sql: string, ...params: unknown[]) => Row[];
export interface ReadOnlyDb {
  all: Query;
  close: () => void;
}

/**
 * Imports node:sqlite while dropping only its "SQLite is an experimental feature" ExperimentalWarning
 * (Node 22 prints it on first load). Every other warning still goes through to process.emitWarning.
 */
async function importNodeSqlite(): Promise<any> {
  const nodeMod = "node:sqlite";
  const original = process.emitWarning;
  process.emitWarning = function (this: unknown, warning: string | Error, ...rest: any[]) {
    const type = typeof rest[0] === "string" ? rest[0] : rest[0]?.type;
    const name = warning instanceof Error ? warning.name : type;
    const text = warning instanceof Error ? warning.message : String(warning);
    if (name === "ExperimentalWarning" && /\bSQLite\b/.test(text)) return;
    return (original as (...a: unknown[]) => void).call(process, warning, ...rest);
  } as typeof process.emitWarning;
  try {
    return await import(nodeMod);
  } finally {
    process.emitWarning = original;
  }
}

/** Opens a sqlite file read-only with whatever the runtime offers (bun:sqlite or node:sqlite). */
export async function openReadOnly(path: string): Promise<ReadOnlyDb | null> {
  const bunMod = "bun:sqlite";
  try {
    if (typeof (globalThis as any).Bun !== "undefined") {
      const { Database } = await import(bunMod);
      const db = new Database(path, { readonly: true });
      return { all: (sql, ...p) => db.query(sql).all(...p) as Row[], close: () => db.close() };
    }
    const { DatabaseSync } = await importNodeSqlite();
    const db = new DatabaseSync(path, { readOnly: true });
    return { all: (sql, ...p) => db.prepare(sql).all(...p) as Row[], close: () => db.close() };
  } catch {
    return null;
  }
}

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import * as zlib from "node:zlib";

export function walk(dir: string, match: (name: string) => boolean, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  let entries: import("node:fs").Dirent[];
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, match, out);
    else if (e.isFile() && match(e.name)) out.push(p);
  }
  return out;
}

export function mtime(path: string): number {
  try {
    return statSync(path).mtimeMs;
  } catch {
    return 0;
  }
}

export const canReadZstd = () => typeof (zlib as any).zstdDecompressSync === "function";

/** Reads a log file as text. Handles .zst and .gz. Read-only. */
export function readLogText(path: string): string {
  let buf: Buffer = readFileSync(path);
  if (path.endsWith(".zst")) {
    if (!canReadZstd()) throw new Error("zstd needs Node 22.15+ or Bun");
    buf = (zlib as any).zstdDecompressSync(buf) as Buffer;
  } else if (path.endsWith(".gz")) buf = zlib.gunzipSync(buf);
  return buf.toString("utf8");
}

/** Calls fn for each non-empty line that contains one of the needles (cheap pre-filter before JSON.parse). */
export function eachJsonLine(text: string, needles: string[] | null, fn: (o: any) => void): void {
  let start = 0;
  const n = text.length;
  while (start < n) {
    let end = text.indexOf("\n", start);
    if (end === -1) end = n;
    if (end > start) {
      const line = text.slice(start, end);
      if (!needles || needles.some((k) => line.includes(k))) {
        let o: unknown;
        try {
          o = JSON.parse(line);
        } catch {
          o = undefined;
        }
        if (o && typeof o === "object") fn(o);
      }
    }
    start = end + 1;
  }
}

export const parseTs = (v: unknown): number => {
  if (typeof v === "number") return v < 1e12 ? v * 1000 : v;
  if (typeof v === "string") {
    const t = Date.parse(v);
    return Number.isNaN(t) ? 0 : t;
  }
  return 0;
};

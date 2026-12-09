import { closeSync, existsSync, openSync, readdirSync, readFileSync, readSync, realpathSync, statSync } from "node:fs";
import { join } from "node:path";
import * as zlib from "node:zlib";

/** Lists matching files under dir. Follows symlinks, visiting each real directory once (no loops). */
export function walk(dir: string, match: (name: string) => boolean, out: string[] = [], seen = new Set<string>()): string[] {
  if (!existsSync(dir)) return out;
  try {
    const real = realpathSync(dir);
    if (seen.has(real)) return out;
    seen.add(real);
  } catch {
    return out;
  }
  let entries: import("node:fs").Dirent[];
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const p = join(dir, e.name);
    let isDir = e.isDirectory();
    let isFile = e.isFile();
    if (e.isSymbolicLink()) {
      try {
        const st = statSync(p);
        isDir = st.isDirectory();
        isFile = st.isFile();
      } catch {
        continue; // broken link
      }
    }
    if (isDir) walk(p, match, out, seen);
    else if (isFile && match(e.name)) out.push(p);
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
  return readLogBuffer(path).toString("utf8");
}

function readLogBuffer(path: string): Buffer {
  let buf: Buffer = readFileSync(path);
  if (path.endsWith(".zst")) {
    if (!canReadZstd()) throw new Error("zstd needs Node 22.15+ or Bun");
    buf = (zlib as any).zstdDecompressSync(buf) as Buffer;
  } else if (path.endsWith(".gz")) buf = zlib.gunzipSync(buf);
  return buf;
}

const CHUNK = 1 << 20;
const IN_CHUNK = 256 << 10;

interface Inflater {
  stream: any;
  handle: any;
  state: Uint32Array;
  cont: number;
  finish: number;
  failed: Error | null;
}

/** Wraps a zlib stream's native handle for synchronous use, or returns null if the runtime lacks the internals. */
function makeInflater(zst: boolean): Inflater | null {
  const z = zlib as any;
  if (zst && typeof z.createZstdDecompress !== "function") return null;
  const stream = zst ? z.createZstdDecompress() : zlib.createGunzip();
  const handle = stream._handle;
  const state = stream._writeState;
  const cont = stream._defaultFlushFlag;
  const finish = stream._finishFlushFlag;
  if (
    typeof handle?.writeSync !== "function" ||
    !(state instanceof Uint32Array) ||
    typeof cont !== "number" ||
    typeof finish !== "number"
  ) {
    stream.close?.();
    return null;
  }
  const inf: Inflater = { stream, handle, state, cont, finish, failed: null };
  handle.onerror = (message: unknown, _errno: unknown, code: unknown) => {
    inf.failed = Object.assign(new Error(String(message)), { code });
  };
  stream.on("error", () => {});
  return inf;
}

// One zstd decompressor and one pair of buffers are reused across files. Node frees a closed
// decompressor's window only at GC, so a fresh one per file grew RSS by ~2 MB per file.
let zstdCache: Inflater | null = null;
let shared: { input: Buffer; out: Buffer } | null = null;
let busy = false;

/**
 * Synchronous streaming decompression. Node and Bun only offer one-shot sync zlib calls
 * (zstdDecompressSync/gunzipSync) or async streams, so this drives the stream's native handle
 * the way Node's own processChunkSync does (handle.writeSync + _writeState) without closing it
 * after one call. Returns null when the runtime lacks those internals (callers fall back to
 * whole-file decompression). Errors arrive through handle.onerror and are thrown; a failed
 * handle is closed and never written again.
 */
function inflateChunks(path: string, fd: number): Generator<Buffer> | null {
  const zst = path.endsWith(".zst");
  const reuse = zst && !busy;
  let inf: Inflater | null;
  if (reuse && zstdCache) {
    inf = zstdCache;
    inf.stream.reset();
  } else inf = makeInflater(zst);
  if (!inf) return null;
  if (reuse) zstdCache = inf;
  const own = !busy;
  busy = true;
  const bufs = own
    ? (shared ??= { input: Buffer.allocUnsafe(IN_CHUNK), out: Buffer.allocUnsafe(CHUNK) })
    : { input: Buffer.allocUnsafe(IN_CHUNK), out: Buffer.allocUnsafe(CHUNK) };
  const z = inf;
  return (function* () {
    const { input, out } = bufs;
    try {
      for (;;) {
        const got = readSync(fd, input, 0, IN_CHUNK, null);
        const flush = got === 0 ? z.finish : z.cont;
        let inOff = 0;
        let availIn = got;
        for (;;) {
          z.handle.writeSync(flush, input, inOff, availIn, out, 0, CHUNK);
          if (z.failed) throw z.failed;
          const availOut = z.state[0]!;
          const left = z.state[1]!;
          if (availOut < CHUNK) yield out.subarray(0, CHUNK - availOut);
          inOff += availIn - left;
          availIn = left;
          if (availOut !== 0) break; // output buffer not filled: this input is used up
        }
        if (got === 0) return;
      }
    } finally {
      if (own) busy = false;
      if (z.failed || !reuse) {
        if (zstdCache === z) zstdCache = null;
        z.stream.close?.();
      }
    }
  })();
}

/** Reads 1 MB at a time; .zst and .gz are decompressed as they stream. The yielded buffer is reused. */
function* logChunks(path: string): Generator<Buffer> {
  const packed = path.endsWith(".zst") || path.endsWith(".gz");
  if (path.endsWith(".zst") && !canReadZstd()) throw new Error("zstd needs Node 22.15+ or Bun");
  const fd = openSync(path, "r");
  try {
    if (packed) {
      const it = inflateChunks(path, fd);
      if (it) yield* it;
      else yield readLogBuffer(path);
      return;
    }
    const own = !busy;
    busy = true;
    try {
      const buf = own
        ? (shared ??= { input: Buffer.allocUnsafe(IN_CHUNK), out: Buffer.allocUnsafe(CHUNK) }).out
        : Buffer.allocUnsafe(CHUNK);
      for (;;) {
        const got = readSync(fd, buf, 0, CHUNK, null);
        if (got === 0) return;
        yield buf.subarray(0, got);
      }
    } finally {
      if (own) busy = false;
    }
  } finally {
    closeSync(fd);
  }
}

/**
 * Streams a JSONL log file and calls fn for each line whose first `head` bytes contain a needle.
 * Lines are never decoded unless they match, so huge tool outputs cost almost nothing. Read-only.
 */
export function eachLogLine(path: string, needles: string[] | null, head: number, fn: (o: any) => void): void {
  const keys = (needles ?? []).map((k) => Buffer.from(k));
  const hit = (b: Buffer) => {
    if (!needles) return true;
    const h = b.length > head ? b.subarray(0, head) : b;
    return keys.some((k) => h.includes(k));
  };
  const emit = (line: Buffer) => {
    if (!line.length || !hit(line)) return;
    let o: unknown;
    try {
      o = JSON.parse(line.toString("utf8"));
    } catch {
      return;
    }
    if (o && typeof o === "object") fn(o);
  };
  let pending: Buffer[] = [];
  let pendingLen = 0;
  let skip = false; // the open line already failed the head check
  for (const chunk of logChunks(path)) {
    let start = 0;
    for (;;) {
      const nl = chunk.indexOf(10, start);
      const piece = chunk.subarray(start, nl === -1 ? chunk.length : nl);
      if (nl === -1) {
        if (piece.length && !skip) {
          pending.push(Buffer.from(piece));
          pendingLen += piece.length;
          if (pendingLen >= head && !hit(Buffer.concat(pending))) {
            skip = true;
            pending = [];
            pendingLen = 0;
          }
        }
        break;
      }
      if (skip) skip = false;
      else if (pending.length) {
        pending.push(piece);
        emit(Buffer.concat(pending));
      } else emit(piece);
      pending = [];
      pendingLen = 0;
      start = nl + 1;
    }
  }
  if (pending.length && !skip) emit(Buffer.concat(pending));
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

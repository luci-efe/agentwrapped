// Streaming .zst/.gz decompression vs whole-file decompression, on synthetic lines only.
import { expect, test } from "bun:test";
import { join } from "node:path";
import { gzipSync, zstdCompressSync } from "node:zlib";
import { CODEX_HEAD } from "../src/sources/codex";
import { eachJsonLine, eachLogLine, readLogText } from "../src/sources/fsutil";
import { tempHome, write } from "./helpers";

const NEEDLES = ["token_count", "session_meta", "function_call"];

/** Deterministic pseudo-random lines, some far longer than the 1 MB output chunk, so lines straddle chunks. */
function makeLines(count: number, seed = 7): string[] {
  let x = seed;
  const rnd = () => (x = (x * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    const kind = rnd();
    if (kind < 0.02)
      out.push(
        JSON.stringify({ type: "response_item", payload: { type: "function_call", name: "shell", arguments: "y".repeat(1_500_000 + i) } }),
      );
    else if (kind < 0.5)
      out.push(JSON.stringify({ type: "event_msg", payload: { type: "token_count", n: i, pad: "z".repeat(Math.floor(rnd() * 4000)) } }));
    else if (kind < 0.55) out.push("not json token_count");
    else
      out.push(JSON.stringify({ type: "response_item", payload: { type: "message", n: i, text: "q".repeat(Math.floor(rnd() * 20000)) } }));
  }
  return out;
}

function compare(path: string, needles: string[] | null, head: number) {
  const whole: unknown[] = [];
  const streamed: unknown[] = [];
  eachJsonLine(readLogText(path), needles, (o) => whole.push(o));
  eachLogLine(path, needles, head, (o) => streamed.push(o));
  return { whole, streamed };
}

const truncated = '{"type":"event_msg","payload":{"type":"token_cou';

test("a .zst file streams to exactly the rows of whole-file decompression, truncated last line included", () => {
  const dir = tempHome();
  const text = `${makeLines(600).join("\n")}\n${truncated}`;
  const f = join(dir, "a.jsonl.zst");
  write(f, zstdCompressSync(Buffer.from(text)));
  expect(text.length).toBeGreaterThan(8 << 20);
  for (const [needles, head] of [
    [null, 0],
    [NEEDLES, CODEX_HEAD],
  ] as const) {
    const { whole, streamed } = compare(f, needles as string[] | null, head);
    expect(streamed.length).toBeGreaterThan(100);
    expect(streamed).toEqual(whole);
  }
});

test("a .gz file with CRLF endings streams identically", () => {
  const dir = tempHome();
  const f = join(dir, "b.jsonl.gz");
  write(f, gzipSync(Buffer.from(`${makeLines(300, 11).join("\r\n")}\r\n${truncated}`)));
  const { whole, streamed } = compare(f, NEEDLES, CODEX_HEAD);
  expect(streamed).toEqual(whole);
});

test("concatenated zstd frames and back-to-back files reuse the decompressor correctly", () => {
  const dir = tempHome();
  const a = makeLines(120, 3);
  const b = makeLines(120, 5);
  const multi = join(dir, "multi.jsonl.zst");
  write(multi, Buffer.concat([zstdCompressSync(Buffer.from(`${a.join("\n")}\n`)), zstdCompressSync(Buffer.from(b.join("\n")))]));
  const single = join(dir, "single.jsonl.zst");
  write(single, zstdCompressSync(Buffer.from(b.join("\n"))));
  for (let round = 0; round < 3; round++)
    for (const f of [multi, single]) {
      const { whole, streamed } = compare(f, null, 0);
      expect(streamed).toEqual(whole);
    }
});

test("a corrupt .zst throws like before, and the next file still reads", () => {
  const dir = tempHome();
  const good = zstdCompressSync(Buffer.from(makeLines(200, 9).join("\n")));
  const bad = join(dir, "bad.jsonl.zst");
  write(bad, Buffer.concat([good.subarray(0, 40), Buffer.alloc(4000, 7), good.subarray(4040)]));
  expect(() => eachLogLine(bad, null, 0, () => {})).toThrow();
  const garbage = join(dir, "garbage.jsonl.zst");
  write(garbage, "this is not zstd data at all");
  expect(() => eachLogLine(garbage, null, 0, () => {})).toThrow();
  const ok = join(dir, "ok.jsonl.zst");
  write(ok, good);
  const { whole, streamed } = compare(ok, null, 0);
  expect(streamed.length).toBeGreaterThan(0);
  expect(streamed).toEqual(whole);
});

test("an empty .zst stream yields nothing; reading one file inside another's callback works", () => {
  const dir = tempHome();
  const empty = join(dir, "empty.jsonl.zst");
  write(empty, zstdCompressSync(Buffer.alloc(0)));
  const rows: unknown[] = [];
  eachLogLine(empty, null, 0, (o) => rows.push(o));
  expect(rows).toEqual([]);

  const outer = join(dir, "outer.jsonl.zst");
  const inner = join(dir, "inner.jsonl.zst");
  write(outer, zstdCompressSync(Buffer.from(makeLines(40, 13).join("\n"))));
  write(inner, zstdCompressSync(Buffer.from(makeLines(40, 17).join("\n"))));
  const innerWhole: unknown[] = [];
  eachJsonLine(readLogText(inner), null, (o) => innerWhole.push(o));
  const outerRows: unknown[] = [];
  let nested = 0;
  eachLogLine(outer, null, 0, (o) => {
    outerRows.push(o);
    if (nested++ < 2) {
      const got: unknown[] = [];
      eachLogLine(inner, null, 0, (x) => got.push(x));
      expect(got).toEqual(innerWhole);
    }
  });
  const outerWhole: unknown[] = [];
  eachJsonLine(readLogText(outer), null, (o) => outerWhole.push(o));
  expect(outerRows).toEqual(outerWhole);
});

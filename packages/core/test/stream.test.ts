// Streaming reader vs the old read-whole-file reader, on synthetic lines only.
import { expect, test } from "bun:test";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { CODEX_HEAD } from "../src/sources/codex";
import { eachJsonLine, eachLogLine, readLogText } from "../src/sources/fsutil";
import { tempHome, write } from "./helpers";

const NEEDLES = ["token_count", "session_meta", "function_call"];
const big = "x".repeat(3 << 20); // a 3 MB tool output, bigger than one read chunk

const lines = [
  JSON.stringify({ type: "session_meta", payload: { id: "s1" } }),
  JSON.stringify({ type: "event_msg", payload: { type: "token_count", info: { total_token_usage: { total_tokens: 5 } } } }),
  JSON.stringify({ type: "response_item", payload: { type: "message", text: big } }),
  JSON.stringify({ type: "response_item", payload: { type: "function_call", name: "shell", arguments: big } }),
  '{"type":"event_msg","payload":{"type":"token_count"', // truncated mid-object
  "not json at all token_count",
  "",
  "[1,2,3]",
  JSON.stringify({ type: "event_msg", payload: { type: "token_count", n: 2 } }),
];

function both(path: string) {
  const oldRows: unknown[] = [];
  const newRows: unknown[] = [];
  eachJsonLine(readLogText(path), NEEDLES, (o) => oldRows.push(o));
  eachLogLine(path, NEEDLES, CODEX_HEAD, (o) => newRows.push(o));
  return { oldRows, newRows };
}

test("streaming reader yields the same rows as the whole-file reader", () => {
  const dir = tempHome();
  const plain = join(dir, "a.jsonl");
  write(plain, lines.join("\n"));
  const { oldRows, newRows } = both(plain);
  expect(newRows).toEqual(oldRows);
  expect(newRows.length).toBe(4);
});

test("same rows from a gzip file, with CRLF endings and a truncated last line", () => {
  const dir = tempHome();
  const gz = join(dir, "b.jsonl.gz");
  write(gz, gzipSync(Buffer.from(`${lines.join("\r\n")}\r\n{"type":"session_meta","payl`)));
  const { oldRows, newRows } = both(gz);
  expect(newRows).toEqual(oldRows);
  expect(newRows.length).toBe(4);
});

test("a needle buried past the head of a huge line is skipped without decoding it", () => {
  const dir = tempHome();
  const f = join(dir, "c.jsonl");
  write(f, `${JSON.stringify({ type: "response_item", payload: { text: `${big}token_count` } })}\n${lines[0]}\n`);
  const rows: any[] = [];
  eachLogLine(f, NEEDLES, CODEX_HEAD, (o) => rows.push(o));
  expect(rows.map((r) => r.type)).toEqual(["session_meta"]);
});

test("an empty file and a file of only blank lines yield nothing", () => {
  const dir = tempHome();
  write(join(dir, "e.jsonl"), "");
  write(join(dir, "f.jsonl"), "\n\n\n");
  for (const f of ["e.jsonl", "f.jsonl"]) {
    const rows: unknown[] = [];
    eachLogLine(join(dir, f), NEEDLES, CODEX_HEAD, (o) => rows.push(o));
    expect(rows).toEqual([]);
  }
});

test("walk follows symlinked folders once and survives a link loop", () => {
  const { mkdirSync, symlinkSync } = require("node:fs");
  const { walk } = require("../src/sources/fsutil");
  const dir = tempHome();
  write(join(dir, "real", "a", "SKILL.md"), "x");
  mkdirSync(join(dir, "skills"));
  symlinkSync(join(dir, "real", "a"), join(dir, "skills", "a")); // symlinked skill folder
  symlinkSync(join(dir, "skills"), join(dir, "skills", "loop")); // loop back to itself
  symlinkSync(join(dir, "nowhere"), join(dir, "skills", "broken")); // broken link
  expect(walk(join(dir, "skills"), (n: string) => n === "SKILL.md").length).toBe(1);
});

test("an empty CODEX_HOME counts as unset", () => {
  const { codexDirs } = require("../src/sources/codex");
  const home = tempHome();
  write(join(home, ".codex", "sessions", "x.jsonl"), "");
  expect(codexDirs({ home, env: { CODEX_HOME: "" } })).toEqual([join(home, ".codex", "sessions")]);
  expect(codexDirs({ home, env: { CODEX_HOME: " , " } })).toEqual([join(home, ".codex", "sessions")]);
});

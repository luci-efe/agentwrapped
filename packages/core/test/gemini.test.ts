import { expect, test } from "bun:test";
import { join } from "node:path";
import { scanGemini } from "../src/sources/gemini";
import { emptyDataset } from "../src/types";
import { iso, jsonl, tempHome, write } from "./helpers";

const S = "aaaaaaaa-1111-2222-3333-444444444444";
const tokens = (input: number, output: number, cached = 0, thoughts = 0, tool = 0) => ({
  input,
  output,
  cached,
  thoughts,
  tool,
  total: input + output + thoughts + tool,
});

function geminiHome(extra = "") {
  const home = tempHome();
  const rows = [
    {
      sessionId: S,
      projectHash: "hash-demo",
      startTime: iso("2026-03-02T09:00:00Z"),
      lastUpdated: iso("2026-03-02T09:00:00Z"),
      kind: "main",
    },
    { id: "m1", timestamp: iso("2026-03-02T09:00:01Z"), type: "user", content: [{ text: "rename the demo widget" }] },
    // Recorded first without tokens, then re-appended with them: counted once.
    { id: "m2", timestamp: iso("2026-03-02T09:00:05Z"), type: "gemini", content: "", model: "gemini-2.5-pro", tokens: null },
    {
      id: "m2",
      timestamp: iso("2026-03-02T09:00:05Z"),
      type: "gemini",
      content: "",
      model: "gemini-2.5-pro",
      tokens: tokens(1000, 50, 400, 20, 10),
      toolCalls: [
        { id: "c1", name: "read_file" },
        { id: "c2", name: "replace" },
      ],
    },
    { $set: { lastUpdated: iso("2026-03-02T09:00:05Z") } },
    { id: "m3", timestamp: iso("2026-03-02T09:00:09Z"), type: "info", content: "made-up notice" },
    { id: "m4", timestamp: iso("2026-03-02T09:01:00Z"), type: "user", content: "now add a test" },
    {
      id: "m5",
      timestamp: iso("2026-03-02T09:01:30Z"),
      type: "gemini",
      content: "done",
      model: "gemini-2.5-flash",
      tokens: tokens(2000, 100),
    },
  ];
  write(join(home, ".gemini", "tmp", "demo-project", "chats", "session-2026-03-02T09-00-aaaaaaaa.jsonl"), jsonl(rows) + extra);
  return home;
}

test("gemini: session totals, prompts, tools", () => {
  const ds = emptyDataset();
  const progress: number[] = [];
  scanGemini(ds, { home: geminiHome(), onProgress: (_a, i) => progress.push(i) });
  expect(ds.sources).toEqual([{ agent: "gemini", found: true, files: 1 }]);
  expect(progress).toEqual([0]);
  expect(ds.turns.length).toBe(2);
  const [a, b] = ds.turns;
  expect(a).toMatchObject({ agent: "gemini", sessionId: S, model: "gemini-2.5-pro", input: 610, cacheRead: 400, output: 70, toolCalls: 2 });
  expect(b).toMatchObject({ model: "gemini-2.5-flash", input: 2000, cacheRead: 0, output: 100, toolCalls: 0 });
  expect(ds.turns.reduce((s, t) => s + t.input + t.cacheRead, 0)).toBe(3010);
  expect(ds.prompts.map((p) => p.text)).toEqual(["rename the demo widget", "now add a test"]);
  expect(ds.tools.map((t) => t.name)).toEqual(["read_file", "replace"]);
  expect(ds.sessions).toHaveLength(1);
  expect(ds.sessions[0]).toMatchObject({ agent: "gemini", id: S, subagent: false });
});

test("gemini: malformed line is skipped", () => {
  const ds = emptyDataset();
  const home = geminiHome(
    "{not json at all\n" +
      JSON.stringify({ id: "m6", timestamp: iso("2026-03-02T09:02:00Z"), type: "gemini", model: "gemini-2.5-pro", tokens: tokens(5, 5) }) +
      "\n",
  );
  scanGemini(ds, { home });
  expect(ds.turns.length).toBe(3);
});

test("gemini: truncated last line is skipped", () => {
  const ds = emptyDataset();
  scanGemini(ds, { home: geminiHome('{"id":"m6","timestamp":"2026-03-02T09:02:00Z","type":"gemini","tokens":{"input":9') });
  expect(ds.turns.length).toBe(2);
  expect(ds.turns.reduce((s, t) => s + t.output, 0)).toBe(170);
});

test("gemini: missing home", () => {
  const ds = emptyDataset();
  scanGemini(ds, { home: tempHome() });
  expect(ds.sources).toEqual([{ agent: "gemini", found: false, files: 0, note: "no ~/.gemini/tmp folder" }]);
  expect(ds.turns).toEqual([]);
});

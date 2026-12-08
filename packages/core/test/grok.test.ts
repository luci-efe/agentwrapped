// Grok CLI sessions, synthetic fixtures only (layout and field names from Grok CLI 2.x).
import { expect, test } from "bun:test";
import { join } from "node:path";
import { analyze, loadDataset } from "../src/index";
import { scanGrok } from "../src/sources/grok";
import { emptyDataset } from "../src/types";
import { jsonl, tempHome, write } from "./helpers";

const sec = (s: string) => Math.floor(Date.parse(s) / 1000);
const usage = (o: { input: number; output: number; read: number; write?: number; ticks?: number; model?: string; partial?: boolean }) => {
  const row = {
    inputTokens: o.input,
    outputTokens: o.output,
    totalTokens: o.input + o.output,
    cachedReadTokens: o.read,
    cacheCreationTokens: o.write ?? 0,
    reasoningTokens: Math.floor(o.output / 2),
    modelCalls: 2,
    ...(o.ticks !== undefined ? { costUsdTicks: o.ticks } : {}),
    ...(o.partial ? { costIsPartial: true } : {}),
  };
  return { ...row, modelUsage: { [o.model ?? "grok-test-model"]: row } };
};
const update = (ts: string, u: object) => ({
  timestamp: sec(ts),
  timestamp_us: sec(ts) * 1e6,
  method: "session/update",
  params: { sessionId: "x", update: u },
});

function grokHome() {
  const home = tempHome();
  const group = join(home, ".grok", "sessions", encodeURIComponent("/work/demo"));
  const a = join(group, "sess-a");
  write(join(a, "summary.json"), JSON.stringify({ info: { id: "sess-a", cwd: "/work/demo" }, current_model_id: "grok-test-model" }));
  write(join(a, "prompt_context.json"), JSON.stringify({ is_non_interactive: false, prompt_mode: "extend", audience: "primary" }));
  write(join(a, "usage.json"), JSON.stringify({ sessionId: "sess-a", turns: [] }));
  write(
    join(a, "updates.jsonl"),
    jsonl([
      update("2026-04-01T10:00:00Z", {
        sessionUpdate: "user_message_chunk",
        content: { type: "text", text: "fix the flaky test" },
        _meta: { promptIndex: 0 },
      }),
      update("2026-04-01T10:00:05Z", {
        sessionUpdate: "tool_call",
        toolCallId: "t1",
        title: "Read file",
        _meta: { "x.ai/tool": { name: "read_file" } },
      }),
      update("2026-04-01T10:00:06Z", { sessionUpdate: "tool_call_update", toolCallId: "t1", status: "completed" }),
      update("2026-04-01T10:00:07Z", {
        sessionUpdate: "tool_call",
        toolCallId: "t2",
        title: "Run",
        _meta: { "x.ai/tool": { name: "run_terminal_command" } },
      }),
      update("2026-04-01T10:00:09Z", { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "done" } }),
      update("2026-04-01T10:00:10Z", {
        sessionUpdate: "turn_completed",
        prompt_id: "p1",
        stop_reason: "end_turn",
        usage: usage({ input: 1000, output: 200, read: 600, write: 100, ticks: 25_000_000 }),
      }),
      update("2026-04-01T10:05:00Z", {
        sessionUpdate: "user_message_chunk",
        content: { type: "text", text: "now ship it" },
        _meta: { promptIndex: 1 },
      }),
      update("2026-04-01T10:05:10Z", {
        sessionUpdate: "turn_completed",
        prompt_id: "p2",
        usage: usage({ input: 500, output: 50, read: 0, ticks: 7, partial: true }),
      }),
    ]),
  );
  // Headless run with no update stream: usage.json per-prompt totals are the fallback.
  const b = join(group, "sess-b");
  write(join(b, "summary.json"), JSON.stringify({ info: { id: "sess-b", cwd: "/work/demo" } }));
  write(join(b, "prompt_context.json"), JSON.stringify({ is_non_interactive: true }));
  write(
    join(b, "usage.json"),
    JSON.stringify({
      sessionId: "sess-b",
      turns: [
        {
          turnNumber: 1,
          endedAt: "2026-04-02T09:00:00Z",
          primaryModelId: "grok-test-model",
          ...usage({ input: 300, output: 30, read: 100 }),
        },
      ],
    }),
  );
  write(join(b, "subagents", "sess-c", "meta.json"), JSON.stringify({}));
  // A child session of sess-b.
  const c = join(home, ".grok", "sessions", encodeURIComponent("/work/demo"), "sess-c");
  write(join(c, "summary.json"), JSON.stringify({ info: { id: "sess-c", cwd: "/work/demo" } }));
  write(
    join(c, "updates.jsonl"),
    jsonl([update("2026-04-02T09:00:30Z", { sessionUpdate: "turn_completed", usage: usage({ input: 40, output: 4, read: 0 }) })]),
  );
  return home;
}

test("grok: one turn per prompt and model, buckets split out of the full prompt count", () => {
  const ds = emptyDataset();
  scanGrok(ds, { home: grokHome(), env: {} });
  expect(ds.sources).toEqual([{ agent: "grok", found: true, files: 3 }]);
  const a = ds.turns.filter((t) => t.sessionId === "sess-a");
  expect(a.length).toBe(2);
  // inputTokens 1000 includes 600 cached reads and 100 cache writes.
  expect(a[0]).toMatchObject({ input: 300, cacheRead: 600, cacheWrite5m: 100, output: 200, model: "grok-test-model", toolCalls: 2 });
  expect(a[0]!.recordedCost).toBeCloseTo(0.0025, 10); // 25,000,000 ticks / 1e10
  expect(a[1]!.recordedCost).toBeUndefined(); // costIsPartial
  expect(ds.tools.map((t) => t.name)).toEqual(["read_file", "run_terminal_command"]);
  expect(ds.prompts.map((p) => p.text)).toEqual(["fix the flaky test", "now ship it"]);
});

test("grok: usage.json fallback, cwd, headless and subagent sessions", () => {
  const ds = emptyDataset();
  scanGrok(ds, { home: grokHome(), env: {} });
  const by = Object.fromEntries(ds.sessions.map((s) => [s.id, s]));
  expect(by["sess-a"]).toMatchObject({ subagent: false, automated: false, cwd: "/work/demo" });
  expect(by["sess-b"]).toMatchObject({ subagent: false, automated: true });
  expect(by["sess-c"]!.subagent).toBe(true);
  expect(ds.turns.find((t) => t.sessionId === "sess-b")).toMatchObject({ input: 200, cacheRead: 100, output: 30 });
  expect(ds.turns.find((t) => t.sessionId === "sess-c")!.sidechain).toBe(true);
});

test("grok: GROK_HOME overrides the folder; a missing folder is reported", async () => {
  const home = grokHome();
  const ds = await loadDataset({ home: tempHome(), env: { GROK_HOME: join(home, ".grok") }, agents: ["grok"] });
  expect(ds.sources).toEqual([{ agent: "grok", found: true, files: 3 }]);
  const r = analyze(ds, { year: null, agents: ["grok"] });
  expect(r.totals.turns).toBe(4);
  const none = emptyDataset();
  scanGrok(none, { home: tempHome(), env: {} });
  expect(none.sources[0]!.found).toBe(false);
});

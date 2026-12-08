// pi and oh-my-pi sessions, synthetic fixtures only (format: pi docs/session-format.md, version 3).
import { expect, test } from "bun:test";
import { join } from "node:path";
import { loadDataset } from "../src/index";
import { ompSessionDirs, piSessionDirs, scanOmp, scanPi } from "../src/sources/pi";
import { emptyDataset } from "../src/types";
import { iso, jsonl, tempHome, write } from "./helpers";

const assistant = (o: {
  ts: string;
  model?: string;
  input: number;
  output: number;
  read?: number;
  write?: number;
  cost?: number;
  tools?: string[];
  responseId?: string;
}) => ({
  type: "message",
  id: `m-${o.ts}`,
  parentId: null,
  timestamp: iso(o.ts),
  message: {
    role: "assistant",
    content: [
      { type: "text", text: "ok" },
      ...(o.tools ?? []).map((name, i) => ({ type: "toolCall", id: `call-${o.ts}-${i}`, name, arguments: {} })),
    ],
    api: "openai-completions",
    provider: "test-provider",
    model: o.model ?? "claude-sonnet-4-5",
    usage: {
      input: o.input,
      output: o.output,
      cacheRead: o.read ?? 0,
      cacheWrite: o.write ?? 0,
      totalTokens: o.input + o.output + (o.read ?? 0) + (o.write ?? 0),
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: o.cost ?? 0 },
    },
    stopReason: "stop",
    timestamp: Date.parse(o.ts),
    ...(o.responseId ? { responseId: o.responseId } : {}),
  },
});
const user = (ts: string, text: string, extra: object = {}) => ({
  type: "message",
  id: `u-${ts}`,
  timestamp: iso(ts),
  message: { role: "user", content: [{ type: "text", text }], timestamp: Date.parse(ts), ...extra },
});
const header = (id: string, ts: string) => ({ type: "session", version: 3, id, timestamp: iso(ts), cwd: "/work/demo" });

test("pi: turns, recorded cost, tools, prompts and cwd", () => {
  const home = tempHome();
  write(
    join(home, ".pi", "agent", "sessions", "--work-demo--", "2026-05-01_p1.jsonl"),
    jsonl([
      header("pi-1", "2026-05-01T08:00:00Z"),
      user("2026-05-01T08:00:01Z", "rename the config loader"),
      assistant({ ts: "2026-05-01T08:00:05Z", input: 100, output: 40, read: 900, write: 50, cost: 0.012, tools: ["read", "edit"] }),
      assistant({ ts: "2026-05-01T08:00:09Z", input: 0, output: 0 }), // aborted: nothing billed
      {
        type: "compaction",
        id: "c1",
        timestamp: iso("2026-05-01T08:10:00Z"),
        summary: "s",
        tokensBefore: 5000,
        usage: { input: 3000, output: 200, cacheRead: 0, cacheWrite: 0, totalTokens: 3200, cost: { total: 0 } },
      },
    ]),
  );
  const ds = emptyDataset();
  scanPi(ds, { home, env: {} });
  expect(ds.sources).toEqual([{ agent: "pi", found: true, files: 1 }]);
  expect(ds.turns.length).toBe(2);
  expect(ds.turns[0]).toMatchObject({
    agent: "pi",
    sessionId: "pi-1",
    input: 100,
    output: 40,
    cacheRead: 900,
    cacheWrite5m: 50,
    toolCalls: 2,
    recordedCost: 0.012,
  });
  // A zero cost means pi had no rate for the model, so it isn't recorded.
  expect(ds.turns[1]).toMatchObject({ input: 3000, output: 200, model: "claude-sonnet-4-5" });
  expect(ds.turns[1]!.recordedCost).toBeUndefined();
  expect(ds.tools.map((t) => t.name)).toEqual(["read", "edit"]);
  expect(ds.prompts.map((p) => p.text)).toEqual(["rename the config loader"]);
  expect(ds.sessions).toMatchObject([{ agent: "pi", id: "pi-1", subagent: false, cwd: "/work/demo" }]);
  expect(ds.sessions[0]!.automated).toBeUndefined();
});

test("pi: PI_CODING_AGENT_DIR and PI_CODING_AGENT_SESSION_DIR move the folder", () => {
  const home = tempHome();
  expect(piSessionDirs({ home, env: {} })).toEqual([]);
  write(join(home, "custom", "sessions", "a.jsonl"), jsonl([header("x", "2026-05-01T00:00:00Z")]));
  expect(piSessionDirs({ home, env: { PI_CODING_AGENT_DIR: "~/custom" } })).toEqual([join(home, "custom", "sessions")]);
  write(join(home, "flat", "b.jsonl"), "");
  expect(piSessionDirs({ home, env: { PI_CODING_AGENT_SESSION_DIR: join(home, "flat"), PI_CODING_AGENT_DIR: "~/custom" } })).toEqual([
    join(home, "flat"),
  ]);
});

function ompHome() {
  const home = tempHome();
  const dir = join(home, ".omp", "agent", "sessions", "-work-demo");
  write(
    join(dir, "2026-06-01_parent.jsonl"),
    jsonl([
      { type: "title", v: 1, title: "t", source: "auto", updatedAt: iso("2026-06-01T09:00:00Z") },
      header("omp-parent", "2026-06-01T09:00:00Z"),
      user("2026-06-01T09:00:01Z", "audit the error handling"),
      user("2026-06-01T09:00:02Z", "agent-written follow up", { attribution: "agent" }),
      user("2026-06-01T09:00:03Z", "synthetic reminder", { synthetic: true }),
      assistant({
        ts: "2026-06-01T09:00:10Z",
        model: "cc/claude-sonnet-4-5",
        input: 10,
        output: 20,
        cost: 0.5,
        tools: ["task"],
        responseId: "r1",
      }),
      // An identical copy of the same response (written twice): counted once.
      assistant({
        ts: "2026-06-01T09:00:10Z",
        model: "cc/claude-sonnet-4-5",
        input: 10,
        output: 20,
        cost: 0.5,
        tools: ["task"],
        responseId: "r1",
      }),
    ]),
  );
  // Subagent run in the parent's artifact folder, with a session_init entry.
  write(
    join(dir, "2026-06-01_parent", "0-Worker.jsonl"),
    jsonl([
      header("omp-child", "2026-06-01T09:00:11Z"),
      { type: "session_init", id: "i1", timestamp: iso("2026-06-01T09:00:11Z"), systemPrompt: "x", task: "y", tools: [] },
      user("2026-06-01T09:00:11Z", "task text from the parent"),
      assistant({ ts: "2026-06-01T09:00:20Z", model: "made-up-model", input: 5, output: 5, cost: 0.01, tools: ["read", "grep"] }),
    ]),
  );
  // An older subtask file without session_init: still a subagent because it sits next to <parent>.jsonl.
  write(
    join(dir, "2026-06-01_parent", "1-Old.jsonl"),
    jsonl([header("omp-child-2", "2026-06-01T09:01:00Z"), assistant({ ts: "2026-06-01T09:01:05Z", input: 1, output: 1 })]),
  );
  return home;
}

test("omp: subagents by session_init or artifact folder, human prompts only, duplicates once", () => {
  const ds = emptyDataset();
  scanOmp(ds, { home: ompHome(), env: {} });
  expect(ds.sources).toEqual([{ agent: "omp", found: true, files: 3 }]);
  const by = Object.fromEntries(ds.sessions.map((s) => [s.id, s]));
  expect(by["omp-parent"]).toMatchObject({ subagent: false, cwd: "/work/demo" });
  expect(by["omp-child"]!.subagent).toBe(true);
  expect(by["omp-child-2"]!.subagent).toBe(true);
  expect(ds.turns.length).toBe(3);
  expect(ds.turns.filter((t) => t.sidechain).length).toBe(2);
  expect(ds.turns.reduce((s, t) => s + (t.recordedCost ?? 0), 0)).toBeCloseTo(0.51, 10);
  expect(ds.tools.map((t) => t.name).sort()).toEqual(["grep", "read", "task"]);
  expect(ds.prompts.map((p) => p.text)).toEqual(["audit the error handling"]);
});

test("omp: profiles, PI_CONFIG_DIR and XDG_DATA_HOME folders; pi and omp stay apart", async () => {
  const home = ompHome();
  write(
    join(home, ".omp", "profiles", "work", "agent", "sessions", "p.jsonl"),
    jsonl([header("prof", "2026-06-02T00:00:00Z"), assistant({ ts: "2026-06-02T00:00:01Z", input: 1, output: 1 })]),
  );
  write(
    join(home, "xdg", "omp", "sessions", "x.jsonl"),
    jsonl([header("xdg", "2026-06-03T00:00:00Z"), assistant({ ts: "2026-06-03T00:00:01Z", input: 1, output: 1 })]),
  );
  expect(ompSessionDirs({ home, env: { XDG_DATA_HOME: join(home, "xdg") } }).length).toBe(3);
  expect(ompSessionDirs({ home, env: { PI_CONFIG_DIR: ".other" } })).toEqual([]);
  const ds = await loadDataset({ home, env: { XDG_DATA_HOME: join(home, "xdg") }, agents: ["pi", "omp"] });
  expect(ds.sources).toEqual([
    { agent: "pi", found: false, files: 0, note: "no ~/.pi/agent/sessions folder" },
    { agent: "omp", found: true, files: 5 },
  ]);
  expect(new Set(ds.sessions.map((s) => s.agent))).toEqual(new Set(["omp"]));
});

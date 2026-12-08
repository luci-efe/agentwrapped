import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { scanOpenCode } from "../src/sources/opencode";
import { emptyDataset } from "../src/types";
import { tempHome } from "./helpers";

// Same shape as a real OpenCode 1.x opencode.db, trimmed to the columns the scanner reads. Values are made up.
function openCodeHome() {
  const home = tempHome();
  const dir = join(home, ".local", "share", "opencode");
  mkdirSync(dir, { recursive: true });
  const db = new Database(join(dir, "opencode.db"));
  db.run("CREATE TABLE session (id text PRIMARY KEY, parent_id text, time_created integer NOT NULL)");
  db.run("CREATE TABLE message (id text PRIMARY KEY, session_id text NOT NULL, time_created integer NOT NULL, data text NOT NULL)");
  db.run(
    "CREATE TABLE part (id text PRIMARY KEY, message_id text NOT NULL, session_id text NOT NULL, time_created integer NOT NULL, data text NOT NULL)",
  );
  const T = Date.parse("2026-03-02T09:00:00Z");
  db.run("INSERT INTO session VALUES ('ses_a', NULL, ?), ('ses_sub', 'ses_a', ?)", [T, T]);
  const msg = (id: string, s: string, t: number, data: object | string) =>
    db.run("INSERT INTO message VALUES (?,?,?,?)", [id, s, t, typeof data === "string" ? data : JSON.stringify(data)]);
  const part = (id: string, m: string, s: string, t: number, data: object | string) =>
    db.run("INSERT INTO part VALUES (?,?,?,?,?)", [id, m, s, t, typeof data === "string" ? data : JSON.stringify(data)]);
  const tokens = (input: number, output: number, reasoning: number, read: number, write: number) => ({
    input,
    output,
    reasoning,
    cache: { read, write },
    total: input + output + reasoning + read + write,
  });

  msg("msg_u1", "ses_a", T, { role: "user", time: { created: T }, agent: "build" });
  part("prt_1", "msg_u1", "ses_a", T, { type: "text", text: "make the button blue" });
  part("prt_2", "msg_u1", "ses_a", T, { type: "text", text: "injected context", synthetic: true });
  msg("msg_a1", "ses_a", T + 1000, {
    role: "assistant",
    time: { created: T + 1000, completed: T + 2000 },
    modelID: "claude-sonnet-4-5",
    providerID: "anthropic",
    cost: 0.5,
    tokens: tokens(10, 100, 0, 2000, 500),
  });
  part("prt_3", "msg_a1", "ses_a", T + 1500, { type: "tool", tool: "bash", callID: "c1", state: { status: "completed" } });
  part("prt_4", "msg_a1", "ses_a", T + 1600, {
    type: "tool",
    tool: "skill",
    callID: "c2",
    state: { status: "completed", input: { name: "demo-skill" } },
  });
  msg("msg_a2", "ses_a", T + 3000, {
    role: "assistant",
    time: { created: T + 3000 },
    modelID: "gpt-5",
    providerID: "openai",
    tokens: tokens(20, 30, 50, 0, 0),
  });
  // Failed request: no tokens billed, no turn.
  msg("msg_a3", "ses_a", T + 4000, { role: "assistant", time: { created: T + 4000 }, modelID: "gpt-5", tokens: tokens(0, 0, 0, 0, 0) });
  // Malformed JSON rows are skipped.
  msg("msg_bad", "ses_a", T + 5000, "{not json");
  part("prt_bad", "msg_a1", "ses_a", T + 5000, "{also not json");
  // Subagent session: turn is a sidechain, its prompt is not a human prompt.
  msg("msg_su", "ses_sub", T + 6000, { role: "user", time: { created: T + 6000 } });
  part("prt_5", "msg_su", "ses_sub", T + 6000, { type: "text", text: "explore the repo" });
  msg("msg_sa", "ses_sub", T + 7000, {
    role: "assistant",
    time: { created: T + 7000 },
    modelID: "claude-haiku-4-5",
    tokens: tokens(1, 2, 0, 3, 4),
  });
  db.close();
  return { home, T };
}

test("opencode: turns, tokens, tools, prompts and subagent sessions from opencode.db", async () => {
  const { home } = openCodeHome();
  const ds = emptyDataset();
  const progress: number[] = [];
  await scanOpenCode(ds, { home, onProgress: (_a, i) => progress.push(i) });

  expect(ds.sources).toEqual([{ agent: "opencode", found: true, files: 1 }]);
  expect(ds.turns).toHaveLength(3);
  const sum = (k: "input" | "output" | "cacheRead" | "cacheWrite5m") => ds.turns.reduce((a, t) => a + t[k], 0);
  expect(sum("input")).toBe(31);
  expect(sum("output")).toBe(182); // reasoning counts as output
  expect(sum("cacheRead")).toBe(2003);
  expect(sum("cacheWrite5m")).toBe(504);
  expect(ds.turns.every((t) => t.agent === "opencode" && t.cacheWrite1h === 0)).toBe(true);

  const first = ds.turns.find((t) => t.model === "claude-sonnet-4-5")!;
  expect(first.toolCalls).toBe(2);
  expect(first.sidechain).toBe(false);
  expect(ds.turns.find((t) => t.model === "claude-haiku-4-5")!.sidechain).toBe(true);

  expect(ds.tools.map((t) => t.name)).toEqual(["bash", "skill"]);
  expect(ds.tools[1].skill).toBe("demo-skill");
  expect(ds.prompts.map((p) => p.text)).toEqual(["make the button blue"]);

  expect(ds.sessions).toHaveLength(2);
  expect(ds.sessions.find((s) => s.id === "ses_a")!.subagent).toBe(false);
  expect(ds.sessions.find((s) => s.id === "ses_sub")!.subagent).toBe(true);
  expect(progress.length).toBeGreaterThan(0);
});

test("opencode: since drops older messages", async () => {
  const { home, T } = openCodeHome();
  const ds = emptyDataset();
  await scanOpenCode(ds, { home, since: T + 5000 });
  expect(ds.turns).toHaveLength(1);
  expect(ds.prompts).toHaveLength(0);
  expect(ds.sessions.map((s) => s.id)).toEqual(["ses_sub"]);
});

test("opencode: missing home reports found:false", async () => {
  const ds = emptyDataset();
  await scanOpenCode(ds, { home: join(tempHome(), "nope") });
  expect(ds.sources).toEqual([{ agent: "opencode", found: false, files: 0, note: "no OpenCode database found" }]);
  expect(ds.turns).toHaveLength(0);
});

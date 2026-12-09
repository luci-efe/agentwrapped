// SessionMeta.automated and cwd per harness, and OpenCode's recorded cost. Synthetic fixtures only.
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { claudeAutomated, scanClaude } from "../src/sources/claude";
import { codexAutomated, scanCodex } from "../src/sources/codex";
import { scanOpenCode } from "../src/sources/opencode";
import { emptyDataset } from "../src/types";
import { claudeAssistant, claudeUser, codexTokenCount, iso, jsonl, tempHome, write, writeCodex } from "./helpers";

test("claudeAutomated maps entrypoints", () => {
  for (const e of ["sdk-cli", "sdk-ts", "sdk-py", "mcp", "claude-code-github-action"]) expect(claudeAutomated(e)).toBe(true);
  for (const e of ["cli", "claude-desktop", "claude-desktop-3p", "claude-vscode", "claude-in-teams", "remote", "remote-mobile"])
    expect(claudeAutomated(e)).toBe(false);
  for (const e of [undefined, "", "something-new", 3]) expect(claudeAutomated(e)).toBeUndefined();
});

test("claude: first entrypoint and cwd of a session land on its SessionMeta", () => {
  const home = tempHome();
  const proj = join(home, ".claude", "projects", "-work-demo");
  const line = (o: object, entrypoint: string | undefined, cwd: string) => ({ ...o, ...(entrypoint ? { entrypoint } : {}), cwd });
  write(
    join(proj, "s-print.jsonl"),
    jsonl([
      line(claudeUser({ session: "s-print", ts: "2026-04-01T10:00:00Z", text: "summarise the diff", uuid: "u1" }), "sdk-cli", "/work/demo"),
      line(claudeAssistant({ session: "s-print", ts: "2026-04-01T10:00:05Z", id: "m1", req: "r1" }), "cli", "/work/other"),
    ]),
  );
  write(
    join(proj, "s-tty.jsonl"),
    jsonl([line(claudeAssistant({ session: "s-tty", ts: "2026-04-01T11:00:00Z", id: "m2", req: "r2" }), "cli", "/work/demo")]),
  );
  write(
    join(proj, "s-old.jsonl"),
    jsonl([line(claudeAssistant({ session: "s-old", ts: "2026-04-01T12:00:00Z", id: "m3", req: "r3" }), undefined, "/work/demo")]),
  );
  const ds = emptyDataset();
  scanClaude(ds, { home, env: {} });
  const by = Object.fromEntries(ds.sessions.map((s) => [s.id, s]));
  expect(by["s-print"]).toMatchObject({ automated: true, cwd: "/work/demo" });
  expect(by["s-tty"]).toMatchObject({ automated: false, cwd: "/work/demo" });
  expect(by["s-old"]!.automated).toBeUndefined();
  expect(by["s-old"]!.cwd).toBe("/work/demo");
});

test("codexAutomated maps SessionSource", () => {
  expect(codexAutomated("exec")).toBe(true);
  expect(codexAutomated("mcp")).toBe(true);
  expect(codexAutomated("cli")).toBe(false);
  expect(codexAutomated("vscode")).toBe(false);
  // The app-server: Codex's own apps are people; any other client program is automated.
  for (const o of ["Codex Desktop", "codex-tui", "codex_vscode", "codex_cli_rs", "codex_work_desktop"])
    expect(codexAutomated("vscode", o)).toBe(false);
  for (const o of ["some-bot", "acme-daemon", "bridge-acp"]) expect(codexAutomated("vscode", o)).toBe(true);
  expect(codexAutomated("vscode", "")).toBe(false);
  expect(codexAutomated("cli", "some-bot")).toBe(false);
  for (const s of ["custom", "internal", "unknown", { subagent: "review" }, undefined]) expect(codexAutomated(s)).toBeUndefined();
});

test("codex: session_meta source and cwd; subagents carry no automated flag", () => {
  const home = tempHome();
  const session = (id: string, source: unknown, sub = false) => [
    {
      timestamp: iso("2026-03-02T10:00:00Z"),
      type: "session_meta",
      payload: { id, source, cwd: "/work/demo", ...(sub ? { agent_path: "/root/worker" } : {}) },
    },
    { timestamp: iso("2026-03-02T10:00:00Z"), type: "turn_context", payload: { model: "gpt-5" } },
    codexTokenCount("2026-03-02T10:00:05Z", 100, { input: 100, cached: 0, output: 10 }),
  ];
  writeCodex(home, "rollout-exec", session("c-exec", "exec"));
  writeCodex(home, "rollout-tui", session("c-tui", "cli"), true);
  writeCodex(home, "rollout-sub", session("c-sub", { subagent: "review" }, true));
  const ds = emptyDataset();
  scanCodex(ds, { home, env: {} });
  const by = Object.fromEntries(ds.sessions.map((s) => [s.id, s]));
  expect(by["c-exec"]).toMatchObject({ automated: true, cwd: "/work/demo", subagent: false });
  expect(by["c-tui"]).toMatchObject({ automated: false, cwd: "/work/demo" });
  expect(by["c-sub"]!.subagent).toBe(true);
  expect(by["c-sub"]!.automated).toBeUndefined();
});

test("codex: a corrupt .zst adds nothing at all", () => {
  const home = tempHome();
  writeCodex(home, "rollout-ok", [
    { timestamp: iso("2026-03-02T10:00:00Z"), type: "session_meta", payload: { id: "ok", source: "cli" } },
    codexTokenCount("2026-03-02T10:00:05Z", 100, { input: 100, cached: 0, output: 10 }),
  ]);
  const bad = join(home, ".codex", "sessions", "2026", "03", "02", "rollout-bad.jsonl.zst");
  write(bad, Buffer.from("not zstd at all, just bytes"));
  const ds = emptyDataset();
  scanCodex(ds, { home, env: {} });
  expect(ds.turns.length).toBe(1);
  expect(ds.sessions.map((s) => s.id)).toEqual(["ok"]);
});

test("opencode: recordedCost only when > 0, cwd from session.directory", async () => {
  const home = tempHome();
  const dir = join(home, ".local", "share", "opencode");
  mkdirSync(dir, { recursive: true });
  const db = new Database(join(dir, "opencode.db"));
  db.run("CREATE TABLE session (id text PRIMARY KEY, parent_id text, directory text, time_created integer NOT NULL)");
  db.run("CREATE TABLE message (id text PRIMARY KEY, session_id text NOT NULL, time_created integer NOT NULL, data text NOT NULL)");
  db.run(
    "CREATE TABLE part (id text PRIMARY KEY, message_id text NOT NULL, session_id text NOT NULL, time_created integer NOT NULL, data text NOT NULL)",
  );
  const T = Date.parse("2026-03-02T09:00:00Z");
  db.run("INSERT INTO session VALUES ('ses_a', NULL, '/work/demo', ?)", [T]);
  const tokens = { input: 10, output: 20, reasoning: 0, cache: { read: 0, write: 0 }, total: 30 };
  const msg = (id: string, t: number, cost: unknown) =>
    db.run("INSERT INTO message VALUES (?,?,?,?)", [
      id,
      "ses_a",
      t,
      JSON.stringify({
        role: "assistant",
        time: { created: t },
        modelID: "made-up-model",
        providerID: "custom",
        tokens,
        ...(cost === undefined ? {} : { cost }),
      }),
    ]);
  msg("msg_1", T, 0.25);
  msg("msg_2", T + 1000, 0);
  msg("msg_3", T + 2000, undefined);
  db.close();
  const ds = emptyDataset();
  await scanOpenCode(ds, { home, env: {} });
  expect(ds.turns.map((t) => t.recordedCost)).toEqual([0.25, undefined, undefined]);
  expect(ds.sessions).toMatchObject([{ agent: "opencode", id: "ses_a", subagent: false, cwd: "/work/demo" }]);
  expect(ds.sessions[0]!.automated).toBeUndefined();
});

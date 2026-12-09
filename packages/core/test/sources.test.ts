import { expect, test } from "bun:test";
import { join } from "node:path";
import { loadDataset } from "../src/index";
import { claudeAssistant, claudeUser, codexTokenCount, iso, jsonl, tempHome, write, writeCodex } from "./helpers";

function claudeHome() {
  const home = tempHome();
  const s = "11111111-aaaa-bbbb-cccc-000000000001";
  const dir = join(home, ".claude", "projects", "-tmp-demo");
  write(
    join(dir, `${s}.jsonl`),
    jsonl([
      claudeUser({ session: s, ts: "2026-03-02T09:00:00Z", text: "make the button blue", uuid: "p1" }),
      claudeUser({ session: s, ts: "2026-03-02T09:00:01Z", text: "<command-name>/compact</command-name>", uuid: "p2" }),
      claudeUser({ session: s, ts: "2026-03-02T09:00:02Z", text: "caveat text", uuid: "p3", meta: true }),
      {
        type: "attachment",
        sessionId: s,
        timestamp: iso("2026-03-02T09:00:03Z"),
        attachment: { type: "skill_listing", names: ["demo-skill", "never-used"], content: "x".repeat(400), skillCount: 2 },
      },
      // One response split over two lines with the same id: counted once.
      claudeAssistant({ session: s, ts: "2026-03-02T09:00:05Z", id: "msg_1", req: "req_1", input: 5, output: 50, w5: 20_000 }),
      claudeAssistant({
        session: s,
        ts: "2026-03-02T09:00:06Z",
        id: "msg_1",
        req: "req_1",
        input: 5,
        output: 120,
        w5: 20_000,
        tools: [{ id: "tu_1", name: "Skill", input: { skill: "demo-skill" } }],
      }),
      claudeAssistant({
        session: s,
        ts: "2026-03-02T09:01:00Z",
        id: "msg_2",
        req: "req_2",
        output: 80,
        read: 20_000,
        tools: [{ id: "tu_2", name: "Agent", input: { description: "look around" } }],
      }),
      claudeUser({
        session: s,
        ts: "2026-03-02T09:02:00Z",
        text: [{ type: "tool_result", tool_use_id: "tu_9" }],
        uuid: "r1",
        result: { status: "completed" },
      }),
      claudeAssistant({ session: s, ts: "2026-03-02T09:30:00Z", id: "msg_3", req: "req_3", output: 30, read: 0, w5: 21_000 }),
      {
        type: "user",
        sessionId: s,
        timestamp: iso("2026-03-02T09:31:00Z"),
        uuid: "p4",
        message: { role: "user", content: "make the button blue!" },
      },
    ]),
  );
  // A subagent transcript that repeats one of the parent's responses.
  write(
    join(dir, s, "subagents", "agent-a1.jsonl"),
    jsonl([
      claudeAssistant({
        session: s,
        ts: "2026-03-02T09:01:10Z",
        id: "msg_s1",
        req: "req_s1",
        output: 40,
        w5: 3_000,
        side: true,
        agentId: "a1",
        model: "claude-haiku-4-5",
      }),
      claudeAssistant({ session: s, ts: "2026-03-02T09:01:00Z", id: "msg_2", req: "req_2", output: 80, read: 20_000, side: true }),
    ]),
  );
  return home;
}

test("reads Claude Code transcripts and dedupes split responses", async () => {
  const ds = await loadDataset({ home: claudeHome(), agents: ["claude"] });
  expect(ds.sources[0]).toMatchObject({ agent: "claude", found: true, files: 2 });
  expect(ds.turns).toHaveLength(4);
  const first = ds.turns.find((t) => t.output === 120)!;
  expect(first.cacheWrite5m).toBe(20_000);
  expect(first.toolCalls).toBe(1);
  // The copy in the subagent file loses to the main-thread copy.
  expect(ds.turns.filter((t) => t.cacheRead === 20_000)[0].sidechain).toBe(false);
  expect(ds.turns.find((t) => t.model === "claude-haiku-4-5")?.thread).toBe("a1");
  expect(ds.prompts.map((p) => p.text)).toEqual(["make the button blue", "/compact", "make the button blue!"]);
  expect(ds.tools.find((t) => t.name === "Skill")?.skill).toBe("demo-skill");
  expect(ds.listings[0]).toMatchObject({ kind: "skills", chars: 400, names: ["demo-skill", "never-used"] });
  expect(ds.sessions.find((s) => !s.subagent)).toBeTruthy();
});

test("missing folders are reported, not thrown", async () => {
  const ds = await loadDataset({ home: tempHome() });
  expect(ds.turns).toHaveLength(0);
  expect(ds.sources.filter((s) => s.agent !== "cursor").every((s) => !s.found)).toBe(true);
});

function codexHome() {
  const home = tempHome();
  const rows = (id: string, sub = false) => [
    { timestamp: iso("2026-03-02T10:00:00Z"), type: "session_meta", payload: { id, ...(sub ? { agent_path: "/root/worker" } : {}) } },
    { timestamp: iso("2026-03-02T10:00:00Z"), type: "turn_context", payload: { model: "gpt-5" } },
    { timestamp: iso("2026-03-02T10:00:01Z"), type: "event_msg", payload: { type: "user_message", message: "fix the flaky test" } },
    codexTokenCount("2026-03-02T10:00:05Z", 1_000, { input: 900, cached: 0, output: 100 }),
    // Same snapshot again: nothing new billed.
    codexTokenCount("2026-03-02T10:00:06Z", 1_000, { input: 900, cached: 0, output: 100 }),
    { timestamp: iso("2026-03-02T10:00:07Z"), type: "response_item", payload: { type: "function_call", name: "shell" } },
    codexTokenCount("2026-03-02T10:00:09Z", 2_100, { input: 1_000, cached: 800, output: 100 }),
    {
      timestamp: iso("2026-03-02T10:00:10Z"),
      type: "event_msg",
      payload: { type: "item_completed", item: { type: "SubAgentActivity", kind: "completed", agent_thread_id: "t1" } },
    },
    {
      timestamp: iso("2026-03-02T10:00:11Z"),
      type: "event_msg",
      payload: { type: "item_completed", item: { type: "SubAgentActivity", kind: "interacted", agent_thread_id: "t1" } },
    },
  ];
  writeCodex(home, "rollout-2026-03-02T10-00-00-aaaaaaaa-0000-0000-0000-000000000001", rows("aaaaaaaa-0000-0000-0000-000000000001"));
  writeCodex(
    home,
    "rollout-2026-03-02T11-00-00-bbbbbbbb-0000-0000-0000-000000000002",
    rows("bbbbbbbb-0000-0000-0000-000000000002", true).map((r: any) => ({ ...r, timestamp: r.timestamp.replace("T10", "T11") })),
    true,
  );
  return home;
}

test("reads Codex rollouts, plain and zstd, without double counting", async () => {
  const ds = await loadDataset({ home: codexHome(), agents: ["codex"] });
  expect(ds.sources[0]).toMatchObject({ agent: "codex", found: true, files: 2 });
  expect(ds.turns).toHaveLength(4);
  const t = ds.turns.find((x) => x.cacheRead === 800)!;
  expect(t).toMatchObject({ input: 200, output: 100, model: "gpt-5", toolCalls: 0 });
  expect(ds.turns[0].toolCalls).toBe(1);
  expect(ds.turns.filter((x) => x.sidechain)).toHaveLength(2);
  // Subagent sessions don't contribute prompts.
  expect(ds.prompts).toHaveLength(1);
  expect(ds.polls).toHaveLength(2);
});

test("reads Cursor's tracking db: conversations and models only", async () => {
  const home = tempHome();
  const path = join(home, ".cursor", "ai-tracking", "ai-code-tracking.db");
  write(path, "");
  const { Database } = await import("bun:sqlite");
  const db = new Database(path);
  db.run(
    "CREATE TABLE ai_code_hashes (hash TEXT, source TEXT, fileExtension TEXT, fileName TEXT, requestId TEXT, conversationId TEXT, timestamp INTEGER, model TEXT, createdAt INTEGER)",
  );
  const ins = db.prepare("INSERT INTO ai_code_hashes VALUES (?,?,?,?,?,?,?,?,?)");
  ins.run("h1", "composer", "ts", "a.ts", "r1", "c1", 1772445600000, "demo-model", 1772445600000);
  ins.run("h2", "composer", "ts", "b.ts", "r2", "c1", 1772445700000, "demo-model", 1772445700000);
  ins.run("h3", "tab", "ts", "c.ts", "r3", "c2", 1772445800000, "other-model", 1772445800000);
  db.close();
  const ds = await loadDataset({ home, agents: ["cursor"] });
  expect(ds.cursor?.conversations).toBe(2);
  expect(ds.cursor?.models).toEqual({ "demo-model": 1, "other-model": 1 });
  expect(ds.turns).toHaveLength(0);
  expect(ds.sources[0].note).toContain("no token counts");
});

test("environment: skill folders and MCP server names only", async () => {
  const home = tempHome();
  write(join(home, ".claude", "skills", "tidy", "SKILL.md"), "---\nname: tidy\ndescription: Tidies things up.\n---\nbody");
  write(
    join(home, ".claude.json"),
    JSON.stringify({ mcpServers: { alpha: { command: "x", env: { TOKEN: "fake" } } }, projects: { "/p": { mcpServers: { beta: {} } } } }),
  );
  write(join(home, ".codex", "config.toml"), '[mcp_servers.gamma]\ncommand = "y"\n');
  const ds = await loadDataset({ home });
  expect(ds.env.skills).toEqual([{ name: "tidy", agent: "claude", descriptionChars: 4 + "Tidies things up.".length }]);
  expect(ds.env.mcpServers.map((s) => s.name).sort()).toEqual(["alpha", "beta", "gamma"]);
  expect(JSON.stringify(ds)).not.toContain("fake");
});

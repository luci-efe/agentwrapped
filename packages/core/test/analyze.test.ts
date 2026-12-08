import { expect, test } from "bun:test";
import type { Dataset, Turn } from "../src/index";

// Fake key-shaped strings, assembled at runtime so secret scanners don't flag the test file.
const FAKE_KEY = ["sk", "ant", "THISISAFAKEKEY1234567890"].join("-");

import { analyze, cleanPrompt, emptyDataset, findCliffs, scrubPrompt, THRESHOLDS } from "../src/index";

const T0 = Date.parse("2026-03-02T09:00:00Z"); // a Monday
const MIN = 60_000;
let n = 0;
const turn = (o: Partial<Turn>): Turn => ({
  agent: "claude",
  sessionId: "s1",
  thread: "main",
  ts: T0 + n++ * MIN,
  model: "claude-sonnet-4-5",
  input: 10,
  output: 200,
  cacheRead: 0,
  cacheWrite5m: 0,
  cacheWrite1h: 0,
  sidechain: false,
  toolCalls: 0,
  ...o,
});

function dataset(turns: Turn[], extra: Partial<Dataset> = {}): Dataset {
  const ds = emptyDataset();
  ds.turns = turns;
  ds.sources = [{ agent: "claude", found: true, files: 1 }];
  const bySession = new Map<string, number[]>();
  for (const t of turns) bySession.set(t.sessionId, [...(bySession.get(t.sessionId) ?? []), t.ts]);
  ds.sessions = [...bySession].map(([id, times]) => ({ agent: "claude" as const, id, subagent: false, times }));
  return Object.assign(ds, extra);
}

test("cache cliff: gap past the TTL that rewrites the context", () => {
  const a = turn({ ts: T0, cacheWrite5m: 50_000 });
  const warm = turn({ ts: T0 + 4 * MIN, cacheRead: 50_000 });
  const cold = turn({ ts: T0 + 20 * MIN, cacheWrite5m: 52_000 });
  const ev = findCliffs([a, warm, cold]);
  expect(ev).toHaveLength(1);
  // Rewrite capped at the previous context, priced at (write - read).
  const capped = Math.min(52_000, 50_000 + 200 + 10);
  expect(ev[0].tokens).toBe(capped);
  expect(ev[0].dollars).toBeCloseTo(capped * (3.75e-6 - 3e-7), 6);
});

test("cache cliff: a 1-hour cache survives a 20-minute break", () => {
  const a = turn({ ts: T0, cacheWrite1h: 50_000, ttl: "1h" });
  const b = turn({ ts: T0 + 20 * MIN, cacheRead: 50_000, ttl: "1h" });
  const c = turn({ ts: T0 + 90 * MIN, cacheWrite1h: 50_000, ttl: "1h" });
  expect(findCliffs([a, b, c])).toHaveLength(1);
  expect(findCliffs([a, b])).toHaveLength(0);
});

test("small contexts never count as cliffs", () => {
  const a = turn({ ts: T0, cacheWrite5m: 1_000 });
  const b = turn({ ts: T0 + 60 * MIN, cacheWrite5m: 1_000 });
  expect(THRESHOLDS.cliffMinContext).toBeGreaterThan(1_000);
  expect(findCliffs([a, b])).toHaveLength(0);
});

test("analyze: totals, models, busiest hour, streak and cut list", () => {
  n = 0;
  const turns: Turn[] = [];
  // Session 1: 30 heavy turns on the pricey model, a few minutes apart.
  for (let i = 0; i < 30; i++)
    turns.push(
      turn({ sessionId: "s1", model: "claude-opus-4-5", ts: T0 + i * 2 * MIN, cacheRead: 150_000 + i * 1_000, output: 100, toolCalls: 1 }),
    );
  // Session 2 on the next day, cheap model, then a cold return.
  const d2 = T0 + 86_400_000;
  for (let i = 0; i < 10; i++)
    turns.push(turn({ sessionId: "s2", model: "claude-haiku-4-5", ts: d2 + i * MIN, cacheRead: 30_000, output: 800 }));
  turns.push(turn({ sessionId: "s2", model: "claude-haiku-4-5", ts: d2 + 60 * MIN, cacheWrite5m: 30_000, output: 800 }));
  const ds = dataset(turns, {
    prompts: [
      { agent: "claude", sessionId: "s1", ts: T0, text: "Run the tests." },
      { agent: "claude", sessionId: "s1", ts: T0 + MIN, text: "run the tests" },
      { agent: "claude", sessionId: "s2", ts: d2, text: `deploy with key ${FAKE_KEY}` },
    ],
    polls: [{ agent: "claude", sessionId: "s1", ts: T0 + 5 * MIN }],
    env: {
      skills: [{ name: "unused-thing", agent: "claude", descriptionChars: 400 }],
      mcpServers: [{ name: "idle-server", agent: "claude" }],
    },
  });
  const r = analyze(ds, { year: 2026, timeZone: "UTC", now: new Date("2026-12-08T00:00:00Z") });

  expect(r.schema).toBe("agentwrapped/v1");
  expect(r.totals.turns).toBe(41);
  expect(r.totals.sessions).toBe(2);
  expect(r.totals.activeDays).toBe(2);
  expect(r.streak).toEqual({ days: 2, from: "2026-03-02", to: "2026-03-03" });
  expect(r.busiest.hour).toBe(9);
  expect(r.busiest.weekday).toBe(0);
  expect(r.models[0].model).toBe("claude-opus-4-5");
  expect(r.topPrompt).toEqual({ text: "Run the tests.", count: 2 });
  expect(r.totals.cost).toBeGreaterThan(0);

  const ids = r.cutListAll.map((c) => c.id).sort();
  expect(ids).toEqual(["cache-cliff", "finished-subagents", "priciest-model", "setup-overhead", "stale-sessions", "unused-skills"]);
  expect(r.cutList.length).toBe(5);
  for (const c of r.cutListAll) {
    expect(c.headline.length).toBeGreaterThan(10);
    expect(c.action.length).toBeGreaterThan(5);
    if (c.measurable) expect(typeof c.dollars).toBe("number");
  }
  const by = Object.fromEntries(r.cutListAll.map((c) => [c.id, c]));
  expect(by["stale-sessions"].count).toBe(1);
  expect(by["cache-cliff"].count).toBe(1);
  expect(by["finished-subagents"].count).toBe(1);
  expect(by["unused-skills"].count).toBe(1);
  expect(by["priciest-model"].headline).toContain("claude-opus-4-5");
  // Sorted by dollars, biggest first.
  const dollars = r.cutListAll.filter((c) => c.measurable).map((c) => c.dollars!);
  expect([...dollars].sort((a, b) => b - a)).toEqual(dollars);

  expect(r.roast.length).toBeGreaterThanOrEqual(1);
  expect(r.roast.length).toBeLessThanOrEqual(3);
  expect(JSON.stringify(r)).not.toContain("sk-ant");
});

test("analyze: year and agent filters", () => {
  const ds = dataset([turn({ ts: Date.parse("2025-06-01T12:00:00Z") }), turn({ ts: Date.parse("2026-06-01T12:00:00Z") })]);
  expect(analyze(ds, { year: 2026, timeZone: "UTC" }).totals.turns).toBe(1);
  expect(analyze(ds, { year: null, timeZone: "UTC" }).totals.turns).toBe(2);
  expect(analyze(ds, { agents: ["codex"], timeZone: "UTC" }).totals.turns).toBe(0);
});

test("analyze: empty logs still produce a valid report", () => {
  const r = analyze(emptyDataset(), { timeZone: "UTC" });
  expect(r.totals.turns).toBe(0);
  expect(r.longestSession).toBeNull();
  expect(r.cutListAll.find((c) => c.id === "cache-cliff")?.measurable).toBe(false);
  expect(r.roast.length).toBeGreaterThan(0);
});

test("redact hides prompt text", () => {
  const ds = dataset([turn({})], {
    prompts: [1, 2].map((i) => ({ agent: "claude" as const, sessionId: "s1", ts: T0 + i, text: "secret plan" })),
  });
  expect(analyze(ds, { redact: true, timeZone: "UTC" }).topPrompt).toEqual({ text: "[hidden]", count: 2 });
});

test("scrubPrompt hides keys, emails, urls and home paths", () => {
  const s = scrubPrompt(`use ${FAKE_KEY} and mail a@b.co see https://x.dev/y in /Users/someone/code`, 200);
  expect(s).not.toMatch(/sk-ant|a@b\.co|https|someone/);
  expect(scrubPrompt("word ".repeat(40), 20).length).toBe(20);
});

test("cleanPrompt keeps what a human typed", () => {
  expect(cleanPrompt("<command-name>/clear</command-name>")).toBe("/clear");
  expect(cleanPrompt("Caveat: messages below")).toBeNull();
  expect(cleanPrompt("fix it<system-reminder>noise</system-reminder>")).toBe("fix it");
  expect(cleanPrompt("<environment_context>x</environment_context>")).toBeNull();
});

// Release fields: bots, humans-only, plans, per-harness range, months, repos, first session, partial cost.
// Every value here is synthetic.
import { expect, test } from "bun:test";
import {
  analyze,
  type Dataset,
  demoReport,
  emptyDataset,
  PLAN_ALIASES,
  PLANS,
  resolvePlan,
  type SessionMeta,
  type Turn,
  turnCostOrRecorded,
  validateReport,
} from "../src/index";

const H = 3_600_000;
const D = 24 * H;
const MIN = 60_000;
const T0 = Date.parse("2026-03-02T09:00:00Z"); // Monday

const turn = (o: Partial<Turn>): Turn => ({
  agent: "claude",
  sessionId: "s1",
  thread: "main",
  ts: T0,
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

/** Builds sessions from the turns; extra session fields by "agent:id". */
function dataset(turns: Turn[], meta: Record<string, Partial<SessionMeta>> = {}, extra: Partial<Dataset> = {}): Dataset {
  const ds = emptyDataset();
  ds.turns = turns;
  ds.sources = [
    { agent: "claude", found: true, files: 1 },
    { agent: "codex", found: true, files: 1 },
  ];
  const by = new Map<string, Turn[]>();
  for (const t of turns) by.set(`${t.agent}:${t.sessionId}`, [...(by.get(`${t.agent}:${t.sessionId}`) ?? []), t]);
  ds.sessions = [...by].map(([k, ts]) => ({
    agent: ts[0].agent,
    id: ts[0].sessionId,
    subagent: false,
    times: ts.map((t) => t.ts),
    ...meta[k],
  }));
  return Object.assign(ds, extra);
}

/** A human session: 2 turns a day on Mon and Tue at 9:00, 3 hours long on Monday. */
function humanTurns(): Turn[] {
  return [
    turn({ sessionId: "h1", ts: T0 }),
    turn({ sessionId: "h1", ts: T0 + 20 * MIN }),
    turn({ sessionId: "h1", ts: T0 + 40 * MIN }),
    turn({ sessionId: "h2", ts: T0 + D }),
    turn({ sessionId: "h2", ts: T0 + D + 10 * MIN }),
  ];
}

/** A bot: 3 AM every day for 5 days, long sessions, on Codex. */
function botTurns(): Turn[] {
  const out: Turn[] = [];
  for (let d = 0; d < 5; d++)
    for (let i = 0; i < 40; i++)
      out.push(turn({ agent: "codex", sessionId: `bot${d}`, model: "gpt-5-mini", ts: T0 - 6 * H + d * D + i * 15 * MIN }));
  return out;
}

const botMeta = Object.fromEntries([0, 1, 2, 3, 4].map((d) => [`codex:bot${d}`, { automated: true }]));
const OPTS = { year: 2026, timeZone: "UTC", now: new Date("2026-12-08T00:00:00Z") } as const;

test("automated turns count in totals and the cut list, not in hours, streak or longest session", () => {
  const ds = dataset([...humanTurns(), ...botTurns()], botMeta, {
    prompts: [
      { agent: "claude", sessionId: "h1", ts: T0, text: "fix the flaky test" },
      ...[0, 1, 2].map((d) => ({ agent: "codex" as const, sessionId: `bot${d}`, ts: T0 - 6 * H + d * D, text: "nightly triage" })),
    ],
  });
  const r = analyze(ds, OPTS);
  expect(r.totals.turns).toBe(205);
  expect(r.totals.sessions).toBe(7);
  expect(r.automated).toMatchObject({ turns: 200, sessions: 5 });
  expect(r.automated!.cost).toBeGreaterThan(0);
  expect(r.agents.find((a) => a.agent === "codex")!.automatedTurns).toBe(200);
  expect(r.agents.find((a) => a.agent === "claude")!.automatedTurns).toBeUndefined();
  // Personal stats: only the 5 human turns at 9-10 AM on Mon/Tue.
  expect(r.hours.reduce((a, b) => a + b, 0)).toBe(5);
  expect(r.hours[3]).toBe(0);
  expect(r.busiest.hour).toBe(9);
  expect(r.streak.days).toBe(2);
  expect(r.totals.activeDays).toBe(2);
  expect(r.longestSession!.agent).toBe("claude");
  expect(r.topPrompt).toBeNull(); // "nightly triage" repeats, but only bots typed it
  expect(r.firstSession).toMatchObject({ date: "2026-03-02", time: "9:00 AM", agent: "claude", prompt: "fix the flaky test" });
  // The bot's turns are still measured by the cut list.
  expect(r.cutListAll.find((c) => c.id === "priciest-model")!.measurable).toBe(true);
  expect(r.notes.some((n) => n.includes("scripts, SDKs or bots"))).toBe(true);
  expect(r.humansOnly).toBeUndefined();
});

test("humansOnly drops automated sessions, their turns and prompts from everything", () => {
  const ds = dataset([...humanTurns(), ...botTurns()], botMeta, {
    prompts: [{ agent: "codex", sessionId: "bot0", ts: T0 - 6 * H, text: "nightly triage" }],
  });
  const r = analyze(ds, { ...OPTS, humansOnly: true });
  expect(r.humansOnly).toBe(true);
  expect(r.totals.turns).toBe(5);
  expect(r.totals.prompts).toBe(0);
  expect(r.totals.sessions).toBe(2);
  expect(r.automated).toBeNull();
  expect(r.agents.find((a) => a.agent === "codex")!.turns).toBe(0);
  expect(r.agents.find((a) => a.agent === "codex")!.range).toEqual({ from: null, to: null });
  expect(r.notes.some((n) => n.startsWith("Left out 5 sessions"))).toBe(true);
});

test("without the automated flag every session counts as human", () => {
  const r = analyze(dataset([...humanTurns(), ...botTurns()]), OPTS);
  expect(r.automated).toBeNull();
  expect(r.hours.reduce((a, b) => a + b, 0)).toBe(205);
});

test("per-harness date range", () => {
  const ds = dataset([
    turn({ ts: Date.parse("2026-09-22T10:00:00Z") }),
    turn({ ts: Date.parse("2026-11-30T23:30:00Z") }),
    turn({ agent: "codex", sessionId: "c1", model: "gpt-5-mini", ts: Date.parse("2026-01-03T12:00:00Z") }),
  ]);
  ds.prompts = [{ agent: "codex", sessionId: "c1", ts: Date.parse("2026-02-10T12:00:00Z"), text: "hi there" }];
  const r = analyze(ds, { year: 2026, timeZone: "America/Mexico_City" });
  const by = Object.fromEntries(r.agents.map((a) => [a.agent, a.range]));
  expect(by.claude).toEqual({ from: "2026-09-22", to: "2026-11-30" });
  expect(by.codex).toEqual({ from: "2026-01-03", to: "2026-02-10" });
  expect(by.gemini).toEqual({ from: null, to: null });
  expect(r.range).toEqual({ from: "2026-01-03", to: "2026-11-30" });
});

test("months: human turns per month and the longest session of the busiest month", () => {
  const ds = dataset([
    turn({ sessionId: "a", ts: Date.parse("2026-01-10T10:00:00Z") }),
    turn({ sessionId: "b", ts: Date.parse("2026-04-01T10:00:00Z") }),
    turn({ sessionId: "b", ts: Date.parse("2026-04-01T10:20:00Z") }),
    turn({ sessionId: "c", ts: Date.parse("2026-04-15T10:00:00Z") }),
    turn({ sessionId: "c", ts: Date.parse("2026-04-15T10:25:00Z") }),
    turn({ sessionId: "c", ts: Date.parse("2026-04-15T10:50:00Z") }),
  ]);
  const r = analyze(ds, OPTS);
  expect(r.months!.turns).toEqual([1, 0, 0, 5, 0, 0, 0, 0, 0, 0, 0, 0]);
  expect(r.months!.biggest!.month).toBe(3);
  expect(r.months!.biggest!.date).toBe("2026-04-15");
  expect(r.months!.biggest!.hours).toBeCloseTo(50 / 60, 6);
});

test("months and repos are null when there is nothing to compute them from", () => {
  const ds = dataset(humanTurns());
  expect(analyze(ds, { ...OPTS, year: null }).months).toBeNull(); // only for a single year
  const r = analyze(ds, OPTS);
  expect(r.months).not.toBeNull();
  expect(r.repos).toBeNull(); // no cwd logged
  const empty = analyze(emptyDataset(), OPTS);
  expect(empty.months).toBeNull();
  expect(empty.repos).toBeNull();
  expect(empty.firstSession).toBeNull();
  expect(empty.automated).toBeNull();
  expect(empty.plan).toBeNull();
  expect(empty.unpricedTurns).toBe(0);
});

test("repos: distinct human working directories, top share by turns, no paths in the report", () => {
  const ds = dataset([...humanTurns(), turn({ sessionId: "h3", ts: T0 + 2 * D }), ...botTurns()], {
    ...botMeta,
    "codex:bot0": { automated: true, cwd: "/synthetic/bot-repo" },
    "claude:h1": { cwd: "/synthetic/alpha/" },
    "claude:h2": { cwd: "/synthetic/beta" },
    "claude:h3": { cwd: "/synthetic/alpha" },
  });
  const r = analyze(ds, OPTS);
  // active counts directories with 20+ turns and 1%+ of turns; this fixture has 6 turns in all.
  expect(r.repos).toEqual({ count: 2, active: 0, topShare: 4 / 6 });
  expect(JSON.stringify(r)).not.toContain("/synthetic");
});

test("redact hides the first session's prompt; it is scrubbed and truncated otherwise", () => {
  const long = `please refactor the payment module and mail ops@example.com ${"with more words ".repeat(10)}`;
  const ds = dataset(humanTurns(), {}, { prompts: [{ agent: "claude", sessionId: "h1", ts: T0 + MIN, text: long }] });
  const shown = analyze(ds, OPTS).firstSession!;
  expect(shown.prompt!.length).toBeLessThanOrEqual(80);
  expect(shown.prompt).not.toContain("example.com");
  expect(analyze(ds, { ...OPTS, redact: true }).firstSession).toMatchObject({ date: "2026-03-02", prompt: null });
  // No prompt logged for that session.
  expect(analyze(dataset(humanTurns()), OPTS).firstSession!.prompt).toBeNull();
});

test("first session time is local to the time zone", () => {
  const r = analyze(dataset([turn({ ts: Date.parse("2026-03-02T15:12:00Z") })]), { ...OPTS, timeZone: "America/Mexico_City" });
  expect(r.firstSession).toMatchObject({ date: "2026-03-02", time: "9:12 AM" });
});

test("partial cost: list price, then the harness's recorded cost, then unpriced", () => {
  const listed = turn({ sessionId: "p" });
  const recorded = turn({ sessionId: "p", model: "made-up-model-x", recordedCost: 0.25 });
  const bare = turn({ sessionId: "p", model: "made-up-model-y" });
  expect(turnCostOrRecorded(listed)).toBeGreaterThan(0);
  expect(turnCostOrRecorded(recorded)).toBe(0.25);
  expect(turnCostOrRecorded(bare)).toBeNull();
  // A list price wins over a recorded cost.
  expect(turnCostOrRecorded({ ...listed, recordedCost: 99 })).toBe(turnCostOrRecorded(listed));

  const r = analyze(dataset([listed, recorded, bare]), OPTS);
  expect(r.totals.cost).toBeCloseTo(turnCostOrRecorded(listed)! + 0.25, 9);
  expect(r.unpricedTurns).toBe(1);
  expect(r.agents.find((a) => a.agent === "claude")!.unpricedTurns).toBe(1);
  expect(r.unknownModels).toEqual(["made-up-model-y"]);
  expect(r.notes.some((n) => n.includes("No list price for made-up-model-x; used the cost the harness recorded"))).toBe(true);
  expect(r.notes.some((n) => n.includes("made-up-model-y") && n.includes("dollars are a floor"))).toBe(true);
});

test("cut lines and roast never state $0 for dollars we could not measure", () => {
  const turns: Turn[] = [];
  for (let i = 0; i < 30; i++)
    turns.push(turn({ model: "made-up-model-y", ts: T0 + i * 2 * MIN, cacheRead: 150_000 + i * 1_000, toolCalls: 1 }));
  const ds = dataset(turns, {}, { polls: [{ agent: "claude", sessionId: "s1", ts: T0 }] });
  ds.env.skills = [{ name: "never-used", agent: "claude", descriptionChars: 400 }];
  const r = analyze(ds, OPTS);
  for (const c of r.cutListAll) {
    if (c.dollars === 0) throw new Error(`${c.id} claims $0: ${c.headline}`);
    expect(c.headline).not.toContain("$0");
  }
  for (const line of r.roast) expect(line).not.toMatch(/\$0\b/);
  const by = Object.fromEntries(r.cutListAll.map((c) => [c.id, c]));
  expect(by["stale-sessions"].count).toBe(1);
  expect(by["stale-sessions"].dollars).toBeNull();
  expect(by["finished-subagents"].count).toBe(1);
  expect(by["cache-cliff"].measurable).toBe(false);
});

test("cut lines with no turns say they can't measure", () => {
  const r = analyze(emptyDataset(), OPTS);
  for (const id of ["stale-sessions", "unused-skills", "cache-cliff", "priciest-model", "setup-overhead"])
    expect(r.cutListAll.find((c) => c.id === id)!.measurable).toBe(false);
});

test("resolvePlan: ids, aliases, comma lists and custom figures", () => {
  expect(resolvePlan("claude-max-200")).toEqual([{ id: "claude-max-200", label: "Claude Max 20x", monthly: 200 }]);
  expect(resolvePlan("max200, Plus")!.map((p) => p.id)).toEqual(["claude-max-200", "chatgpt-plus"]);
  for (const [alias, id] of Object.entries(PLAN_ALIASES)) expect(resolvePlan(alias)![0].id).toBe(id);
  expect(resolvePlan("pro")![0].monthly).toBe(20);
  expect(resolvePlan("max100")![0].monthly).toBe(100);
  expect(resolvePlan("chatgpt-pro200")![0]).toMatchObject({ id: "chatgpt-pro", monthly: 200 });
  expect(resolvePlan("cursor-pro")![0].monthly).toBe(20);
  expect(resolvePlan("$150")).toEqual([{ id: "custom", label: "$150/month plan", monthly: 150 }]);
  expect(resolvePlan("150")![0].monthly).toBe(150);
  expect(resolvePlan("max200,$30")!.reduce((s, p) => s + p.monthly, 0)).toBe(230);
  expect(resolvePlan("nope")).toBeNull();
  expect(resolvePlan("max200,nope")).toBeNull();
  expect(resolvePlan("")).toBeNull();
  expect(resolvePlan("$0")).toBeNull();
  for (const p of Object.values(PLANS)) expect(p.monthly).toBeGreaterThan(0);
});

test("plan: paid = monthly x active months, ratio = cost / paid", () => {
  const ds = dataset([
    turn({ sessionId: "a", model: "claude-opus-4-5", output: 100_000, ts: Date.parse("2026-01-10T10:00:00Z") }),
    turn({ sessionId: "b", model: "claude-opus-4-5", output: 100_000, ts: Date.parse("2026-03-10T10:00:00Z") }),
    turn({ sessionId: "b", model: "claude-opus-4-5", output: 100_000, ts: Date.parse("2026-03-11T10:00:00Z") }),
  ]);
  const r = analyze(ds, { ...OPTS, plan: "max200,plus" });
  expect(r.plan).toMatchObject({
    id: "claude-max-200,chatgpt-plus",
    label: "Claude Max 20x + ChatGPT Plus",
    monthly: 220,
    months: 2,
    paid: 440,
  });
  expect(r.plan!.ratio).toBeCloseTo(r.totals.cost / 440, 9);
  expect(r.notes.some((n) => n.includes("check yours"))).toBe(true);
  expect(analyze(ds, OPTS).plan).toBeNull();
  const bad = analyze(ds, { ...OPTS, plan: "platinum" });
  expect(bad.plan).toBeNull();
  expect(bad.notes.some((n) => n.startsWith('Unknown plan "platinum"'))).toBe(true);
});

test("demo report has synthetic values for the release fields", () => {
  const r = demoReport(2026);
  expect(r.firstSession?.prompt).toBeTruthy();
  expect(r.months?.turns).toHaveLength(12);
  expect(r.months?.biggest).not.toBeNull();
  expect(r.repos?.count).toBeGreaterThan(1);
  expect(r.automated?.turns).toBeGreaterThan(0);
  expect(r.plan).toBeNull();
  expect(r.agents.find((a) => a.agent === "claude")?.range?.from).toBeTruthy();
  expect(JSON.stringify(r)).not.toContain("/demo/");
});

test("validateReport keeps old reports valid and drops malformed new fields", () => {
  const full = JSON.parse(JSON.stringify(demoReport(2026)));
  const v = validateReport(full);
  expect(v.ok).toBe(true);
  if (v.ok) expect(v.report.repos).toEqual(full.repos);

  const old = JSON.parse(JSON.stringify(full));
  for (const k of ["unpricedTurns", "firstSession", "months", "repos", "automated", "humansOnly", "plan"]) delete old[k];
  for (const a of old.agents) {
    delete a.range;
    delete a.automatedTurns;
    delete a.unpricedTurns;
  }
  expect(validateReport(old).ok).toBe(true);

  const broken = { ...full, months: { turns: [1, 2] }, plan: { id: 3 }, agents: full.agents.map((a: object) => ({ ...a, range: "x" })) };
  const b = validateReport(broken);
  expect(b.ok).toBe(true);
  if (b.ok) {
    expect(b.report.months).toBeUndefined();
    expect(b.report.plan).toBeUndefined();
    expect(b.report.agents[0].range).toBeUndefined();
    expect(b.report.repos).toEqual(full.repos);
  }
});

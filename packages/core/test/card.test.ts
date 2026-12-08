import { expect, test } from "bun:test";
import { join } from "node:path";
import { cacheStatus, demoReport, latestClaudeSession, readSessionState, renderCardSvg, validateReport, wrap } from "../src/index";
import { claudeAssistant, jsonl, tempHome, write } from "./helpers";

const report = demoReport();

test("demo report is deterministic and synthetic", () => {
  expect(demoReport().totals).toEqual(report.totals);
  expect(report.totals.turns).toBeGreaterThan(1000);
  expect(report.roast.length).toBe(3);
});

test("card renders both sizes as escaped, self-contained SVG", () => {
  for (const [size, w, h] of [
    ["portrait", 1080, 1350],
    ["landscape", 1200, 630],
  ] as const) {
    const svg = renderCardSvg(report, { size });
    expect(svg.startsWith(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"`)).toBe(true);
    expect(svg).not.toMatch(/https?:\/\/(?!www\.w3\.org)/);
  }
  const evil = { ...report, roast: ['<script>alert("x")</script> & more'] };
  const svg = renderCardSvg(evil);
  expect(svg).not.toContain("<script>");
  expect(svg).toContain("&lt;script&gt;");
});

test("wrap respects the line limit", () => {
  const lines = wrap("one two three four five six seven eight nine ten eleven twelve", 20, 100, 2);
  expect(lines).toHaveLength(2);
  expect(lines[1].endsWith("…")).toBe(true);
});

test("validateReport accepts our JSON and rejects anything else", () => {
  expect(validateReport(JSON.parse(JSON.stringify(report))).ok).toBe(true);
  expect(validateReport({ hello: 1 }).ok).toBe(false);
  expect(validateReport(null).ok).toBe(false);
  const broken = { ...JSON.parse(JSON.stringify(report)), hours: [1, 2] };
  const v = validateReport(broken);
  expect(v.ok).toBe(false);
});

test("watch: finds the newest main session and prices the next message", () => {
  const home = tempHome();
  const dir = join(home, ".claude", "projects", "-tmp-demo");
  const s = "22222222-aaaa-bbbb-cccc-000000000002";
  write(
    join(dir, `${s}.jsonl`),
    jsonl([claudeAssistant({ session: s, ts: "2026-03-02T09:00:00Z", id: "m1", req: "r1", input: 10, output: 990, read: 99_000 })]),
  );
  const file = latestClaudeSession({ home })!;
  expect(file.endsWith(`${s}.jsonl`)).toBe(true);
  const st = readSessionState(file)!;
  expect(st).toMatchObject({ model: "claude-sonnet-4-5", context: 100_000, ttl: "5m" });
  const warm = cacheStatus(st, Date.parse("2026-03-02T09:03:00Z"));
  expect(warm.warm).toBe(true);
  expect(warm.remainingMs).toBe(2 * 60_000);
  expect(warm.nextCost).toBeCloseTo(100_000 * 3e-7, 6);
  const cold = cacheStatus(st, Date.parse("2026-03-02T09:06:00Z"));
  expect(cold.warm).toBe(false);
  expect(cold.nextCost).toBeCloseTo(100_000 * 3.75e-6, 6);
});

test("validateReport rejects malformed cut lines and roast", () => {
  const base = JSON.parse(JSON.stringify(demoReport(2026)));
  expect(validateReport({ ...base, cutList: [{ id: "x" }] }).ok).toBe(false);
  expect(validateReport({ ...base, roast: [{}] }).ok).toBe(false);
  expect(validateReport({ ...base, topPrompt: { text: 1, count: 2 } }).ok).toBe(false);
  expect(validateReport(base).ok).toBe(true);
});

test("the npm name lives in one place: core's PACKAGE_NAME matches the CLI package", async () => {
  const { PACKAGE_NAME, COMMAND, RUN } = await import("../src/name");
  const pkg = await Bun.file(new URL("../../cli/package.json", import.meta.url)).json();
  expect(pkg.name).toBe(PACKAGE_NAME);
  expect(pkg.private).not.toBe(true);
  expect(Object.keys(pkg.bin).sort()).toEqual([PACKAGE_NAME, COMMAND].sort());
  expect(RUN).toBe(`npx ${PACKAGE_NAME}`);
});

test("validateReport rejects partial reports that would draw NaN or undefined", () => {
  const base = JSON.parse(JSON.stringify(demoReport(2026)));
  // The partial payload QA pasted: schema and a few totals, nothing else.
  const partial = {
    schema: base.schema,
    totals: { cost: 1, turns: 2, tokens: { total: 3 } },
    hours: Array(24).fill(0),
    weekdays: Array(7).fill(0),
    cutList: [],
    models: [],
    roast: [],
    agents: [],
    busiest: {},
    streak: {},
  };
  expect(validateReport(partial).ok).toBe(false);
  expect(validateReport({ ...base, totals: { ...base.totals, sessions: "2" } }).ok).toBe(false);
  expect(validateReport({ ...base, busiest: { ...base.busiest, hour: "9" } }).ok).toBe(false);
  expect(validateReport({ ...base, streak: { days: undefined } }).ok).toBe(false);
  expect(validateReport({ ...base, weekdays: [1, 2, 3, 4, 5, 6, "7"] }).ok).toBe(false);
  expect(validateReport({ ...base, models: [{ model: "x" }] }).ok).toBe(false);
  expect(validateReport({ ...base, longestSession: { agent: "codex" } }).ok).toBe(false);
});

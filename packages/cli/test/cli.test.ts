import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tempHome } from "../../core/test/helpers";
import { syntheticHome } from "./fixture";

const CLI = join(import.meta.dir, "..", "src", "cli.ts");
const run = (args: string[], home: string, cwd = home) => {
  const p = Bun.spawnSync([process.execPath, CLI, ...args], {
    cwd,
    env: { ...process.env, AGENTWRAPPED_HOME: home, NO_COLOR: "1", FORCE_COLOR: "" },
  });
  return { code: p.exitCode, out: p.stdout.toString(), err: p.stderr.toString() };
};

test("first line is the privacy promise", () => {
  const r = run(["--tz", "UTC"], syntheticHome());
  expect(r.code).toBe(0);
  expect(r.out.split("\n")[0]).toContain("Nothing leaves it");
  expect(r.out).toContain("THE CUT LIST");
  expect(r.out).toContain("AGENT WRAPPED 2026");
});

test("--json prints a valid report on stdout and the promise on stderr", () => {
  const r = run(["--json", "--year", "2026", "--tz", "UTC"], syntheticHome());
  expect(r.code).toBe(0);
  expect(r.err.split("\n")[0]).toContain("Nothing leaves it");
  const j = JSON.parse(r.out);
  expect(j.schema).toBe("agentwrapped/v1");
  expect(j.totals.turns).toBe(42);
  expect(j.cutList).toHaveLength(5);
});

test("--agent filters and --year all works", () => {
  const home = syntheticHome();
  const j = JSON.parse(run(["--json", "--agent", "codex", "--year", "all"], home).out);
  expect(j.agents.map((a: { agent: string }) => a.agent)).toEqual(["codex"]);
  expect(j.totals.turns).toBe(2);
});

test("--redact hides prompt text", () => {
  const j = JSON.parse(run(["--json", "--redact"], syntheticHome()).out);
  expect(j.topPrompt.text).toBe("[hidden]");
  expect(JSON.stringify(j)).not.toContain("run the tests");
});

test("--open writes a self-contained HTML card", () => {
  const home = syntheticHome();
  const out = join(home, "card.html");
  const r = Bun.spawnSync([process.execPath, CLI, "--open", "--out", out], {
    cwd: home,
    // PATH without `open` so the test doesn't pop a browser.
    env: { ...process.env, AGENTWRAPPED_HOME: home, NO_COLOR: "1", PATH: "/nonexistent" },
  });
  expect(existsSync(out)).toBe(true);
  const html = readFileSync(out, "utf8");
  expect(html).toContain("<svg");
  expect(html).toContain("default-src 'none'");
  expect(html).not.toMatch(/(src|href)="https?:/);
  expect(r.exitCode).toBe(0);
});

test("empty home: friendly message, exit 0", () => {
  const r = run([], tempHome());
  expect(r.code).toBe(0);
  expect(r.out).toContain("No agent logs found");
});

test("bad flags exit 2 with a short message", () => {
  const home = tempHome();
  expect(run(["--agent", "copilot"], home).code).toBe(2);
  expect(run(["--year", "soon"], home).code).toBe(2);
  expect(run(["--bogus"], home).code).toBe(2);
});

test("watch --once on a synthetic session", () => {
  const r = run(["watch", "--once"], syntheticHome());
  expect(r.code).toBe(0);
  expect(r.out).toMatch(/COLD|WARM/);
  expect(r.out).toContain("claude-opus-4-5");
});

test("--demo uses synthetic data and ignores the home folder", () => {
  const r = run(["--demo", "--json"], tempHome());
  expect(r.code).toBe(0);
  const j = JSON.parse(r.out);
  expect(j.totals.turns).toBeGreaterThan(10_000);
});

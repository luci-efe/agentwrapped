import { expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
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

test("--plan and --humans-only reach the report", () => {
  const home = tempHome();
  const j = JSON.parse(run(["--demo", "--json", "--plan", "pro"], home).out);
  expect(j.plan.id).toBe("claude-pro");
  expect(j.plan.paid).toBe(240);
  const k = JSON.parse(run(["--demo", "--json", "--plan", "$150", "--humans-only"], home).out);
  expect(k.plan.monthly).toBe(150);
  expect(k.humansOnly).toBe(true);
  const bad = run(["--demo", "--plan", "platinum"], home);
  expect(bad.code).toBe(2);
  expect(bad.err).toContain('Unknown plan "platinum"');
});

test("the static summary has the plan, automated and range lines", () => {
  const r = run(["--demo", "--plain", "--plan", "pro"], tempHome());
  expect(r.code).toBe(0);
  expect(r.out.split("\n")[0]).toContain("Nothing leaves it");
  expect(r.out).toContain("You paid $240 flat (Claude Pro)");
  expect(r.out).toContain("Your agents: 1,334 turns");
  expect(r.out).toMatch(/Jan \d+ to Dec \d+/);
  expect(r.out).not.toMatch(/NaN|undefined/);
});

test("help names npx ai-agent-wrapped and the new flags", () => {
  const r = run(["--help"], tempHome());
  expect(r.code).toBe(0);
  for (const s of ["npx ai-agent-wrapped", "--plan", "--humans-only", "--share", "--no-share", "--no-motion", "--plain"])
    expect(r.out).toContain(s);
});

test("default run saves the full card deck; --no-share skips it; --share <dir> overrides the folder", () => {
  const home = tempHome();
  const def = Bun.spawnSync([process.execPath, CLI, "--demo"], {
    cwd: home,
    env: { ...process.env, AGENTWRAPPED_HOME: home, NO_COLOR: "1", PATH: "/nonexistent" },
  });
  expect(def.exitCode).toBe(0);
  const defDir = join(home, "agent-wrapped-2026");
  expect(existsSync(defDir)).toBe(true);
  expect(readdirSync(defDir).filter((f) => f.endsWith(".png")).length).toBe(15);

  const homeNoShare = tempHome();
  const ns = Bun.spawnSync([process.execPath, CLI, "--demo", "--no-share"], {
    cwd: homeNoShare,
    env: { ...process.env, AGENTWRAPPED_HOME: homeNoShare, NO_COLOR: "1", PATH: "/nonexistent" },
  });
  expect(ns.exitCode).toBe(0);
  expect(existsSync(join(homeNoShare, "agent-wrapped-2026"))).toBe(false);

  const dir = join(home, "cards");
  const p = Bun.spawnSync([process.execPath, CLI, "--demo", "--share", dir], {
    cwd: home,
    // PATH without osascript or open, so nothing touches the clipboard or a browser.
    env: { ...process.env, AGENTWRAPPED_HOME: home, NO_COLOR: "1", PATH: "/nonexistent" },
  });
  const out = p.stdout.toString();
  expect(p.exitCode).toBe(0);
  const pngs = readdirSync(dir).filter((f) => f.endsWith(".png"));
  expect(pngs.length).toBe(15);
  expect(out).toContain("AGENT WRAPPED 2026");
});

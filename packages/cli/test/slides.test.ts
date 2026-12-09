import { describe, expect, test } from "bun:test";
import { analyze, demoDataset, type WrappedReport } from "@agentwrapped/core";
import { renderToString } from "ink";
import { createElement as h } from "react";
import { splitShareArg } from "../src/args";
import { Frame } from "../src/story/app";
import { digitRows, digitWidth } from "../src/story/digits";
import { buildSlides, heroText, type Slide } from "../src/story/slides";
import { colorLevel, palette } from "../src/story/theme";
import { styles } from "../src/style";
import { automatedLine, planLine, renderTerminal } from "../src/terminal";

const NOW = new Date(Date.UTC(2026, 11, 8));
const demo = (opts: { plan?: string; humansOnly?: boolean; redact?: boolean } = {}) =>
  analyze(demoDataset(2026), { year: 2026, timeZone: "UTC", now: NOW, ...opts });

const ids = (slides: Slide[]) => slides.map((s) => s.id);
const text = (slides: Slide[]) => JSON.stringify(slides);

/** Every slide rendered to plain text at a few sizes. */
function renderAll(
  slides: Slide[],
  sizes: [number, number][] = [
    [100, 32],
    [80, 24],
    [60, 20],
    [40, 14],
  ],
): string {
  const out: string[] = [];
  for (const [columns, rows] of sizes)
    slides.forEach((slide, index) =>
      out.push(
        renderToString(h(Frame, { slide, index, total: slides.length, columns, rows, level: 3, elapsed: Number.POSITIVE_INFINITY }), {
          columns,
        }),
      ),
    );
  return out.join("\n");
}

const BAD = /NaN|undefined|Infinity|null|\$0(?![.,\d])|\b0 (turns|sessions|days|projects|times)\b|n\/a/;

/** A report from someone who only uses Cursor: conversations and models, no tokens, no dollars, no hours. */
function cursorOnly(): WrappedReport {
  const r = structuredClone(demo());
  for (const a of r.agents) {
    Object.assign(a, {
      turns: 0,
      tokens: 0,
      cost: 0,
      sessions: 0,
      prompts: 0,
      found: a.agent === "cursor",
      range: { from: null, to: null },
    });
    delete a.automatedTurns;
    a.unpricedTurns = 0;
  }
  r.totals = {
    turns: 0,
    prompts: 0,
    sessions: 0,
    activeDays: 0,
    cost: 0,
    tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
  };
  r.models = [];
  r.hours = Array(24).fill(0);
  r.weekdays = Array(7).fill(0);
  r.busiest = { hour: null, weekday: null, day: null };
  r.longestSession = null;
  r.streak = { days: 0, from: null, to: null } as unknown as WrappedReport["streak"];
  r.topPrompt = null;
  r.cutList = [];
  r.cutListAll = [];
  r.roast = [];
  r.cursor = { conversations: 412, models: { "claude-sonnet-4-5": 300, "gpt-5": 112 } };
  r.firstSession = null;
  r.months = null;
  r.repos = null;
  r.automated = null;
  r.plan = null;
  r.unpricedTurns = 0;
  return r;
}

describe("buildSlides", () => {
  test("the demo report gets the full story in chapter order", () => {
    const slides = buildSlides(demo({ plan: "pro" }));
    expect(ids(slides)).toEqual([
      "intro",
      "first",
      "volume-tease",
      "volume",
      "sessions",
      "days",
      "agents-tease",
      "agents",
      "models",
      "automated",
      "pack",
      "hours",
      "busiest",
      "months",
      "longest",
      "prompt-tease",
      "prompt",
      "repos",
      "money-tease",
      "spend",
      "plan",
      "cuts",
      "cut-top",
      "roast-1",
      "roast-2",
      "roast-3",
      "signoff",
      "card",
    ]);
    expect(renderAll(slides)).not.toMatch(BAD);
  });

  test("no plan, no automated slice, no months, repos or first session: those slides are left out", () => {
    const r = structuredClone(demo());
    delete r.plan;
    delete r.automated;
    delete r.months;
    delete r.repos;
    delete r.firstSession;
    const got = ids(buildSlides(r));
    for (const id of ["plan", "automated", "months", "repos", "first"]) expect(got).not.toContain(id);
    expect(got).toContain("spend");
    expect(renderAll(buildSlides(r))).not.toMatch(BAD);
  });

  test("Cursor only: no tokens or dollars, still a working story", () => {
    const slides = buildSlides(cursorOnly());
    expect(ids(slides)).toEqual(["intro", "volume-tease", "volume", "agents-tease", "agents", "models", "signoff", "card"]);
    const all = renderAll(slides);
    expect(all).toContain("412");
    expect(all).toContain("Cursor");
    expect(all).not.toContain("$");
    expect(all).not.toMatch(BAD);
  });

  test("--humans-only drops the automated slide", () => {
    expect(ids(buildSlides(demo()))).toContain("automated");
    expect(ids(buildSlides(demo({ humansOnly: true })))).not.toContain("automated");
  });

  test("redact keeps every prompt off the slides", () => {
    const slides = buildSlides(demo({ redact: true }), { redact: true });
    const t = text(slides);
    expect(t).not.toContain("run the tests");
    expect(t).not.toContain("signup test");
    expect(t).toContain("Text hidden");
  });

  test("unpriced turns make the dollars a floor", () => {
    const r = structuredClone(demo());
    r.unpricedTurns = 12;
    const spend = buildSlides(r).find((s) => s.id === "spend");
    expect(JSON.stringify(spend)).toContain("at least");
  });

  test("a harness that started late reads 'since'", () => {
    const r = structuredClone(demo());
    const codex = r.agents.find((a) => a.agent === "codex");
    if (codex) codex.range = { from: "2026-09-22", to: "2026-12-01" };
    expect(text(buildSlides(r))).toContain("since Sep 22");
  });

  test("a plan you underused shows the share, not a ratio", () => {
    const plan = buildSlides(demo({ plan: "max200" })).find((s) => s.id === "plan");
    const hero = plan?.blocks.find((b) => b.t === "hero");
    expect(hero && hero.t === "hero" && hero.kind).toBe("pct");
  });

  test("an empty report still has an intro and a card, and nothing else that needs data", () => {
    const r = cursorOnly();
    r.cursor = null;
    expect(ids(buildSlides(r))).toEqual(["intro", "signoff", "card"]);
  });
});

describe("pieces", () => {
  test("hero numbers keep their shape while counting", () => {
    expect(heroText(1709.3, "dollars")).toEqual({ digits: "1,709", word: null });
    expect(heroText(7.4, "dollars")).toEqual({ digits: "7.40", word: null });
    expect(heroText(2_648_269_537, "count")).toEqual({ digits: "2.6", word: "billion" });
    expect(heroText(0, "count", 2_648_269_537)).toEqual({ digits: "0.0", word: "billion" });
    expect(heroText(7.12, "ratio")).toEqual({ digits: "7", word: null });
    expect(heroText(1.47, "ratio")).toEqual({ digits: "1.4", word: null });
  });

  test("block digits: 3x5 bitmaps, 8 cells per digit in small mode", () => {
    expect(digitRows("1", "small")).toEqual(["  ██  ", "████  ", "  ██  ", "  ██  ", "██████"]);
    expect(digitWidth("12", "small")).toBe(14);
    expect(digitRows("0", "large")).toHaveLength(10);
  });

  test("palettes follow the colour level", () => {
    expect(palette("agents", 3).bg).toBe("#2d134c");
    expect(palette("agents", 2).bg).toBe("ansi256(54)");
    expect(palette("agents", 1).bg).toBeUndefined();
    expect(colorLevel({ isTTY: true }, { COLORTERM: "truecolor" })).toBe(3);
    expect(colorLevel({ isTTY: true }, { TERM: "xterm-256color" })).toBe(2);
    expect(colorLevel({ isTTY: true }, { NO_COLOR: "1", COLORTERM: "truecolor" })).toBe(0);
    expect(colorLevel({ isTTY: false }, {})).toBe(0);
    expect(colorLevel({ isTTY: false }, { FORCE_COLOR: "3" })).toBe(3);
  });

  test("--share takes an optional folder", () => {
    expect(splitShareArg(["--share"])).toEqual(["--share"]);
    expect(splitShareArg(["--share", "out"])).toEqual(["--share", "--share-dir", "out"]);
    expect(splitShareArg(["--share=out", "--demo"])).toEqual(["--share", "--share-dir", "out", "--demo"]);
    expect(splitShareArg(["--share", "--demo"])).toEqual(["--share", "--demo"]);
    expect(splitShareArg(["--share", "watch"])).toEqual(["--share", "watch"]);
  });
});

describe("static summary", () => {
  const s = styles(false);
  test("plan, automated slice and per-harness range lines", () => {
    const r = demo({ plan: "pro" });
    const out = renderTerminal(r, s, 100);
    expect(out).toContain("You paid $240 flat (Claude Pro) for 12 months. 7x back at API prices.");
    expect(out).toContain("Your agents: 1,334 turns in 132 sessions");
    expect(out).toContain("Jan 7 to Dec 1");
    expect(planLine(demo())).toBeNull();
    expect(automatedLine(demo({ humansOnly: true }))).toContain("--humans-only");
  });

  test("'at least' dollars and 'since' ranges", () => {
    const r = structuredClone(demo());
    r.unpricedTurns = 3;
    const codex = r.agents.find((a) => a.agent === "codex");
    if (codex) codex.range = { from: "2026-09-22", to: "2026-12-01" };
    const out = renderTerminal(r, s, 100);
    expect(out).toContain("at least $1,709");
    expect(out).toContain("since Sep 22");
  });

  test("Cursor only: no zeros, no n/a", () => {
    const out = renderTerminal(cursorOnly(), s, 100);
    expect(out).toContain("412");
    expect(out).not.toMatch(/\$0(?![.\d])|n\/a|NaN|undefined|\b0 days\b/);
  });
});

describe("singular counts", () => {
  test("one turn, one session, one day read singular in the terminal and the caption", async () => {
    const { buildCaption } = await import("../src/share/caption");
    const base = demo();
    const r: WrappedReport = {
      ...base,
      totals: { ...base.totals, turns: 1, sessions: 1, activeDays: 1 },
      agents: base.agents.map((a, i) => ({ ...a, turns: i === 0 ? 1 : 0, sessions: i === 0 ? 1 : 0 })),
    };
    const out = renderTerminal(r, styles(false), 100);
    expect(out).toContain("1 turn");
    expect(out).toContain("1 session");
    expect(out).toContain("1 day");
    expect(out).not.toMatch(/\b1 (turns|sessions|days)\b/);
    expect(buildCaption({ ...r, totals: { ...r.totals, cost: 0, tokens: { ...r.totals.tokens, total: 5 } } })).toMatch(/\b1 turn\b/);
  });
});

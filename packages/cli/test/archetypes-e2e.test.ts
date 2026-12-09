// End-to-end verification that every archetype, stamp, and combo side label can pop up from raw logs
// through analyze() and render cleanly across terminal, slides, HTML, SVG, and real PNG output.
import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type Agent,
  type AnalyzeOptions,
  ARCHETYPE_ORDER,
  type ArchetypeId,
  analyze,
  type Dataset,
  emptyDataset,
  pickPersona,
  renderShareSvg,
  type SessionMeta,
  SHARE_FORMATS,
  type StampId,
  type Turn,
} from "@agentwrapped/core";
import { renderHtml } from "../src/html";
import { writeShareImages } from "../src/share";
import { buildSlides } from "../src/story/slides";
import { styles } from "../src/style";
import { renderTerminal } from "../src/terminal";

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const NO_BAD = /NaN|undefined|Infinity/;

/** Helper to create a raw Dataset of realistic turns and sessions. */
function makeDataset(opts: {
  count?: number;
  agents?: Agent[];
  automatedRatio?: number;
  hourFn?: (i: number) => number;
  dayFn?: (i: number) => Date;
  modelFn?: (i: number) => string;
  sessionFn?: (i: number) => string;
  cwdFn?: (i: number) => string;
  tokens?: Partial<Pick<Turn, "input" | "output" | "cacheRead" | "cacheWrite5m" | "cacheWrite1h">>;
  prompts?: { text: string; count: number };
  extraSession?: { id: string; agent: Agent; times: number[]; model?: string; cwd?: string };
}): Dataset {
  const ds = emptyDataset();
  const count = opts.count ?? 240;
  // Default 65/35 split across claude + codex keeps both Polyglot (<2.5 effective) and Loyalist (<90%) inactive.
  const agents = opts.agents ?? ["claude", "codex"];
  const sessions = new Map<string, SessionMeta>();

  const defaultDay = (i: number) => {
    // Spread across weekdays (Mon-Fri) in March-April 2026 so streak < 30, weekend = 0, activeMonths = 2 (< 5).
    const week = Math.floor(i / 40);
    const dow = i % 5; // Mon..Fri
    const base = Date.UTC(2026, 2, 2, 13, 0, 0); // Mon 2026-03-02 13:00 UTC
    return new Date(base + (week * 7 + dow) * 86_400_000 + (i % 8) * 60_000);
  };

  for (let i = 0; i < count; i++) {
    const agent = opts.agents ? agents[i % agents.length] : i < Math.round(count * 0.65) ? "claude" : "codex";
    const d = opts.dayFn ? opts.dayFn(i) : defaultDay(i);
    if (opts.hourFn) {
      d.setUTCHours(opts.hourFn(i), i % 60, 0, 0);
    }
    const ts = d.getTime();
    const automated = opts.automatedRatio ? i < Math.round(count * opts.automatedRatio) : false;
    const sessionId = opts.sessionFn ? opts.sessionFn(i) : `${automated ? "auto" : "s"}-${agent}-${Math.floor(i / 20)}`;
    const model = opts.modelFn ? opts.modelFn(i) : i % 2 === 0 ? "claude-sonnet-4-5" : "gpt-5";
    const cwd = opts.cwdFn ? opts.cwdFn(i) : `/work/repo-${i % 3}`;

    ds.turns.push({
      agent,
      sessionId,
      thread: sessionId,
      ts,
      model,
      input: opts.tokens?.input ?? 1_000,
      output: opts.tokens?.output ?? 300,
      cacheRead: opts.tokens?.cacheRead ?? 4_000,
      cacheWrite5m: opts.tokens?.cacheWrite5m ?? 500,
      cacheWrite1h: opts.tokens?.cacheWrite1h ?? 0,
      sidechain: false,
      toolCalls: 1,
    });

    const key = `${agent}:${sessionId}`;
    let meta = sessions.get(key);
    if (!meta) {
      meta = { agent, id: sessionId, subagent: false, times: [], automated, cwd };
      sessions.set(key, meta);
    }
    meta.times.push(ts);
  }

  if (opts.extraSession) {
    const ex = opts.extraSession;
    const meta: SessionMeta = { agent: ex.agent, id: ex.id, subagent: false, times: [...ex.times], cwd: ex.cwd ?? "/work/repo-0" };
    sessions.set(`${ex.agent}:${ex.id}`, meta);
    for (const ts of ex.times) {
      ds.turns.push({
        agent: ex.agent,
        sessionId: ex.id,
        thread: ex.id,
        ts,
        model: ex.model ?? "claude-sonnet-4-5",
        input: 800,
        output: 200,
        cacheRead: 2_000,
        cacheWrite5m: 200,
        cacheWrite1h: 0,
        sidechain: false,
        toolCalls: 1,
      });
    }
  }

  if (opts.prompts) {
    const firstTurn = ds.turns[0];
    for (let i = 0; i < opts.prompts.count; i++) {
      ds.prompts.push({
        agent: firstTurn.agent,
        sessionId: firstTurn.sessionId,
        ts: firstTurn.ts + i * 1_000,
        text: opts.prompts.text,
      });
    }
  }

  ds.sessions = [...sessions.values()];
  ds.sources = [...new Set(ds.turns.map((t) => t.agent))].map((agent) => ({ agent, found: true, files: 1 }));
  return ds;
}

const BASE_OPTS: AnalyzeOptions = { year: 2026, timeZone: "UTC", now: new Date(Date.UTC(2026, 11, 8)) };

/** One realistic raw Dataset + AnalyzeOptions per archetype. */
function buildArchetypeCase(id: ArchetypeId): { ds: Dataset; opts: AnalyzeOptions } {
  switch (id) {
    case "conductor":
      return { ds: makeDataset({ count: 300, automatedRatio: 0.6 }), opts: BASE_OPTS };

    case "arbitrageur":
      return {
        ds: makeDataset({
          count: 300,
          modelFn: () => "claude-opus-4-5",
          tokens: { input: 200_000, output: 20_000, cacheRead: 100_000, cacheWrite5m: 50_000 },
        }),
        opts: { ...BASE_OPTS, plan: "pro" },
      };

    case "night-shift":
      return {
        ds: makeDataset({ count: 240, hourFn: (i) => [22, 23, 0, 1, 2, 3][i % 6] }),
        opts: BASE_OPTS,
      };

    case "early-commit":
      return {
        ds: makeDataset({ count: 240, hourFn: (i) => [5, 6, 7, 8][i % 4] }),
        opts: BASE_OPTS,
      };

    case "polyglot":
      return {
        ds: makeDataset({ count: 240, agents: ["claude", "codex", "gemini", "opencode"] }),
        opts: BASE_OPTS,
      };

    case "marathoner": {
      // One 9-hour continuous human session (turns every 10 minutes inside a 24-hour window).
      const start = Date.UTC(2026, 4, 12, 9, 0, 0);
      const times = Array.from({ length: 55 }, (_, i) => start + i * 10 * 60_000);
      return {
        ds: makeDataset({
          count: 240,
          extraSession: { id: "marathon-1", agent: "claude", times },
        }),
        opts: BASE_OPTS,
      };
    }

    case "weekend":
      return {
        ds: makeDataset({
          count: 240,
          dayFn: (i) => {
            // Put 80% of turns on Saturday/Sunday (2026-03-07 is Saturday).
            const week = Math.floor(i / 40);
            const isWeekend = i % 5 !== 0;
            const offset = isWeekend ? (i % 2 === 0 ? 5 : 6) : 1; // Sat/Sun vs Tue
            return new Date(Date.UTC(2026, 2, 2 + week * 7 + offset, 14, i % 60, 0));
          },
        }),
        opts: BASE_OPTS,
      };

    case "regular":
      return {
        ds: makeDataset({
          count: 240,
          dayFn: (i) => {
            // 48 consecutive active days starting 2026-03-01 (5 turns/day).
            const day = Math.floor(i / 5);
            return new Date(Date.UTC(2026, 2, 1 + day, 14, i % 60, 0));
          },
        }),
        opts: BASE_OPTS,
      };

    case "sprinter":
      return {
        ds: makeDataset({
          count: 260,
          dayFn: (i) => {
            // 6 active months (Jan..Jun), with 65% of turns concentrated in May (month index 4).
            if (i < 170) return new Date(Date.UTC(2026, 4, 1 + (i % 15), 14, i % 60, 0));
            const month = i % 6; // Jan..Jun
            return new Date(Date.UTC(2026, month, 10 + (i % 5), 14, i % 60, 0));
          },
        }),
        opts: BASE_OPTS,
      };

    case "juggler":
      return {
        ds: makeDataset({
          count: 360,
          // 12 distinct projects, each with its own session and 30 turns (>= 1% and >= 20 turns).
          sessionFn: (i) => `proj-session-${i % 12}`,
          cwdFn: (i) => `/work/project-${i % 12}`,
        }),
        opts: BASE_OPTS,
      };

    case "loyalist":
      return {
        ds: makeDataset({ count: 240, agents: ["claude"] }),
        opts: BASE_OPTS,
      };

    case "steady":
      return {
        ds: makeDataset({ count: 240 }),
        opts: BASE_OPTS,
      };
  }
}

describe("end-to-end: every archetype pops up from raw logs and renders cleanly", () => {
  for (const id of ARCHETYPE_ORDER) {
    test(`${id} -> analyze -> terminal, slides, HTML, SVG, and PNGs`, async () => {
      const { ds, opts } = buildArchetypeCase(id);
      const report = analyze(ds, opts);
      const persona = pickPersona(report);
      expect(persona.id).toBe(id);

      // Static terminal output
      const term = renderTerminal(report, styles(false), 100);
      expect(term).not.toMatch(NO_BAD);
      expect(term).toContain(persona.name);

      // Interactive story slides
      const slides = buildSlides(report);
      expect(slides.length).toBeGreaterThanOrEqual(2);
      expect(JSON.stringify(slides)).not.toMatch(NO_BAD);

      // Self-contained HTML card (--open)
      const html = renderHtml(report);
      expect(html).not.toMatch(NO_BAD);
      expect(html).toContain("<svg");

      // All 3 archetype SVG formats
      for (const fmt of Object.keys(SHARE_FORMATS) as (keyof typeof SHARE_FORMATS)[]) {
        const svg = renderShareSvg(report, fmt);
        expect(svg).not.toMatch(NO_BAD);
        expect(svg).toContain(persona.name.replace(/^The /, ""));
      }

      // Real PNG rasterization via @napi-rs/canvas (no clipboard touch)
      const dir = mkdtempSync(join(tmpdir(), `aw-e2e-${id}-`));
      try {
        const res = await writeShareImages(report, { dir, clipboard: false });
        expect(res.files.length).toBeGreaterThanOrEqual(3);
        expect(res.caption).not.toMatch(NO_BAD);
        for (const f of res.files) {
          const buf = readFileSync(f);
          expect(buf.subarray(0, 8).equals(PNG_MAGIC)).toBe(true);
          expect(buf.length).toBeGreaterThan(2_000);
        }
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  }
});

describe("end-to-end: all 5 stamps and all 4 combo side labels pop up from raw logs", () => {
  test("all 5 stamps fire through analyze()", () => {
    const cases: [StampId, Dataset][] = [
      [
        "big-day",
        makeDataset({
          count: 240,
          modelFn: () => "claude-opus-4-5",
          // Put 120 heavy turns on one single day so busiest day cost >= $50 and >= 8% of year.
          dayFn: (i) =>
            i < 120 ? new Date(Date.UTC(2026, 4, 15, 13, i % 60, 0)) : new Date(Date.UTC(2026, 2, 2 + (i % 10), 13, i % 60, 0)),
          tokens: { input: 100_000, output: 10_000, cacheRead: 20_000, cacheWrite5m: 20_000 },
        }),
      ],
      [
        "broken-record",
        makeDataset({
          count: 240,
          prompts: { text: "continue", count: 160 },
        }),
      ],
      [
        "day-one",
        makeDataset({
          count: 240,
          dayFn: (i) => (i === 0 ? new Date(Date.UTC(2026, 0, 1, 10, 0, 0)) : new Date(Date.UTC(2026, 2, 2 + (i % 5), 14, i % 60, 0))),
        }),
      ],
      [
        "one-model",
        makeDataset({
          count: 240,
          modelFn: () => "claude-sonnet-4-5",
        }),
      ],
      [
        "cache-burner",
        makeDataset({
          count: 240,
          tokens: { input: 100, output: 100, cacheRead: 99_800, cacheWrite5m: 0 },
        }),
      ],
    ];

    for (const [expected, ds] of cases) {
      const report = analyze(ds, BASE_OPTS);
      const persona = pickPersona(report);
      expect(persona.stamp?.id).toBe(expected);
      for (const fmt of Object.keys(SHARE_FORMATS) as (keyof typeof SHARE_FORMATS)[]) {
        const svg = renderShareSvg(report, fmt);
        expect(svg).toContain(persona.stamp!.text);
      }
    }
  });

  test("all 4 named combo side labels fire through analyze()", () => {
    // 1. Never Logged Off (night-shift + early-commit)
    const neverLoggedOff = analyze(
      makeDataset({
        count: 240,
        hourFn: (i) => (i < 120 ? [22, 23, 0, 1][i % 4] : [5, 6, 7, 8][i % 4]),
      }),
      BASE_OPTS,
    );
    expect(pickPersona(neverLoggedOff).side?.label).toBe("Never Logged Off");

    // 2. 3 am Epic (marathoner + night-shift)
    const start = Date.UTC(2026, 4, 12, 22, 0, 0);
    const threeAmEpic = analyze(
      makeDataset({
        count: 240,
        hourFn: (i) => [22, 23, 0, 1, 2, 3][i % 6],
        extraSession: {
          id: "late-marathon",
          agent: "claude",
          times: Array.from({ length: 55 }, (_, i) => start + i * 10 * 60_000),
        },
      }),
      BASE_OPTS,
    );
    expect(pickPersona(threeAmEpic).side?.label).toBe("3 am Epic");

    // 3. No Days Off (regular + weekend)
    const noDaysOff = analyze(
      makeDataset({
        count: 350,
        dayFn: (i) => {
          // 40 consecutive days starting 2026-03-01, with extra turns on Sat/Sun so weekend >= 36%.
          if (i < 40) return new Date(Date.UTC(2026, 2, 1 + i, 14, 0, 0));
          const sat = Date.UTC(2026, 2, 7, 14, i % 60, 0); // Saturday
          const sun = Date.UTC(2026, 2, 8, 14, i % 60, 0); // Sunday
          const week = Math.floor((i - 40) / 80);
          return new Date((i % 2 === 0 ? sat : sun) + week * 7 * 86_400_000);
        },
      }),
      BASE_OPTS,
    );
    expect(pickPersona(noDaysOff).side?.label).toBe("No Days Off");

    // 4. Agent Orchestra (conductor + polyglot)
    const agentOrchestra = analyze(
      makeDataset({
        count: 300,
        agents: ["claude", "codex", "gemini", "opencode"],
        automatedRatio: 0.5,
      }),
      BASE_OPTS,
    );
    expect(pickPersona(agentOrchestra).side?.label).toBe("Agent Orchestra");
  });
});

// Share cards (--share): pure SVG checks. Every report here is demoReport or a synthetic variant of it.
import { describe, expect, test } from "bun:test";
import {
  ARCHETYPE_ORDER,
  ARCHETYPE_THEME,
  type ArchetypeId,
  activeMs,
  analyze,
  countScore,
  demoReport,
  emptyDataset,
  longestActiveMs,
  personaScores,
  personaSignals,
  pickPersona,
  rankPersonas,
  renderShareSvg,
  SCORE_EPSILON,
  SHARE_FORMATS,
  SHARE_RUN,
  SHARE_THEMES,
  SHARE_URL,
  type ShareFormat,
  shareFacts,
  shareModelName,
  shareTextWidth,
  type WrappedReport,
} from "../src/index";
import { type PersonaSpec, personaReport, seeded } from "./persona-fixtures";
import { drawProfile } from "./persona-profiles";

const FORMATS = Object.keys(SHARE_FORMATS) as ShareFormat[];

/** Text content of every <text> element, entities decoded. */
const texts = (svg: string) =>
  [...svg.matchAll(/<text\b[^>]*>([^<]*)<\/text>/g)].map((m) =>
    m[1]
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, "&"),
  );

/** A report with no optional release fields at all. */
function bare(r: WrappedReport): WrappedReport {
  const out = { ...r };
  for (const k of ["plan", "automated", "firstSession", "months", "repos", "unpricedTurns", "humansOnly"] as const) delete out[k];
  out.agents = r.agents.map(({ range: _range, unpricedTurns: _u, ...a }) => a as WrappedReport["agents"][number]);
  return out;
}

/** Cursor only: conversations, no turns, tokens, dollars or hours. */
function cursorOnly(): WrappedReport {
  const r = bare(demoReport());
  return {
    ...r,
    agents: r.agents.map((a) => ({
      ...a,
      turns: 0,
      prompts: 0,
      sessions: 0,
      cost: 0,
      tokens: 0,
      found: a.agent === "cursor",
    })),
    totals: {
      ...r.totals,
      turns: 0,
      prompts: 0,
      sessions: 0,
      activeDays: 0,
      cost: 0,
      tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
    },
    models: [],
    hours: new Array(24).fill(0),
    weekdays: new Array(7).fill(0),
    busiest: { hour: null, weekday: null, day: null },
    longestSession: null,
    streak: { days: 0, from: null, to: null },
    roast: [],
    topPrompt: null,
    cursor: { conversations: 412, models: { "claude-sonnet-4-5": 300, "gpt-5": 112 } },
  };
}

function withPlan(): WrappedReport {
  const r = demoReport();
  const paid = 200 * 11;
  return {
    ...r,
    plan: { id: "max-20x", label: "Max 20x", monthly: 200, months: 11, paid, ratio: r.totals.cost / paid },
    totals: { ...r.totals, cost: paid * 6.4 },
    automated: { turns: Math.round(r.totals.turns * 0.2), sessions: 30, tokens: 1e7, cost: 50 },
  };
}

describe("renderShareSvg", () => {
  test("every format has its own size", () => {
    const r = demoReport();
    for (const f of FORMATS) {
      const svg = renderShareSvg(r, f);
      const { width, height } = SHARE_FORMATS[f];
      expect(svg.startsWith("<svg")).toBe(true);
      expect(svg).toContain(`width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"`);
    }
    expect(SHARE_FORMATS.story).toEqual({ width: 1080, height: 1920 });
    expect(SHARE_FORMATS.wide).toEqual({ width: 1200, height: 675 });
    expect(SHARE_FORMATS.square).toEqual({ width: 1080, height: 1080 });
  });

  test("names fonts, embeds none, and has the command on every card and the URL on story and square", () => {
    for (const f of FORMATS) {
      const svg = renderShareSvg(demoReport(), f);
      expect(svg).toContain("Bricolage Grotesque");
      expect(svg).toContain("Geist Mono");
      expect(svg).not.toContain("base64");
      expect(texts(svg)).toContain(SHARE_RUN);
      expect(texts(svg).includes(SHARE_URL)).toBe(f !== "wide");
    }
  });

  test("never prints NaN, undefined, null or Infinity, whatever is missing", () => {
    const empty = analyze(emptyDataset());
    for (const r of [demoReport(), bare(demoReport()), cursorOnly(), withPlan(), empty])
      for (const f of FORMATS)
        for (const opts of [{}, { redact: true }]) {
          const all = texts(renderShareSvg(r, f, opts)).join(" | ");
          expect(all).not.toMatch(/NaN|undefined|null|Infinity|\[object/);
        }
  });

  test("demo report leads with dollars and shows the dial", () => {
    const r = demoReport();
    const f = shareFacts(r);
    expect(f.hero?.kind).toBe("dollars");
    const svg = renderShareSvg(r, "story");
    expect(texts(svg)).toContain(f.hero!.value);
    expect(texts(svg)).toContain("peak hour");
    expect(texts(svg)).toEqual(expect.arrayContaining(["12a", "6a", "12p", "6p"]));
    expect((svg.match(/<line /g) ?? []).length).toBe(24);
  });

  test("Cursor only: conversations lead, no dollars, no dial, no zero stats", () => {
    const r = cursorOnly();
    const f = shareFacts(r);
    expect(f.hero).toEqual({ value: "412", label: "conversations with Cursor", kind: "conversations" });
    expect(f.stats.map((s) => s.id)).not.toContain("harness");
    for (const fmt of FORMATS) {
      const t = texts(renderShareSvg(r, fmt));
      expect(t.join(" ")).not.toContain("$");
      expect(t).not.toContain("peak hour");
      expect(t).not.toContain("0");
      expect(t).toContain("412");
    }
    expect(pickPersona(r).id).not.toBe("conductor");
  });

  test("no plan and no automated slice: no badge and no automated stat", () => {
    const r = bare(demoReport());
    const f = shareFacts(r);
    expect(f.badge).toBeNull();
    expect(f.planShort).toBeNull();
    expect(f.stats.map((s) => s.id)).not.toContain("automated");
    expect(f.stats.map((s) => s.id)).not.toContain("projects");
    expect(f.stats.map((s) => s.id)).not.toContain("first");
    const svg = renderShareSvg(r, "story");
    expect(svg).not.toContain("<rect x=");
    expect(texts(svg).join(" ")).not.toContain("back");
  });

  test("with a plan: badge on story and wide, plan in the square's label, automated stat shown", () => {
    const r = withPlan();
    const f = shareFacts(r);
    expect(f.badge?.[0]).toBe("Paid $2,200 flat. Got 6.4× back.");
    expect(f.planShort).toBe("6.4× your plan");
    expect(f.stats.map((s) => s.id)).toContain("automated");
    expect(texts(renderShareSvg(r, "story"))).toContain("Paid $2,200 flat. Got 6.4× back.");
    expect(renderShareSvg(r, "wide")).toContain("<rect x=");
    expect(texts(renderShareSvg(r, "square")).join(" ")).toContain("at API prices, 6.4× your plan");
    // --humans-only drops the automated stat and the Conductor.
    expect(shareFacts({ ...r, humansOnly: true }).stats.map((s) => s.id)).not.toContain("automated");
  });

  test("unpriced turns make the dollars a floor", () => {
    const r = { ...demoReport(), unpricedTurns: 12 };
    expect(shareFacts(r).hero?.label).toBe("at least, at API prices");
  });

  test("an empty report has no hero (the CLI makes no card)", () => {
    expect(shareFacts(analyze(emptyDataset())).hero).toBeNull();
  });

  test("the top prompt never reaches a card, even inside a roast line", () => {
    const r = demoReport();
    const prompt = "make the tests pass please";
    const quoted: WrappedReport = {
      ...r,
      topPrompt: { text: prompt, count: 99 },
      roast: [`You typed ${prompt} 99 times.`, `You said “${prompt}” a lot.`, ...r.roast],
    };
    for (const f of FORMATS) {
      const svg = renderShareSvg(quoted, f, { redact: true });
      expect(svg.toLowerCase()).not.toContain(prompt);
      expect(svg).not.toMatch(/[“”]/);
      expect(texts(svg).join(" ").toLowerCase()).not.toContain("prompt");
    }
  });

  test("escapes markup in anything that came from the data", () => {
    const r = { ...bare(demoReport()), roast: ["Fixed <script> & friends at 3 am."] };
    const svg = renderShareSvg(r, "story");
    expect(svg).not.toContain("<script>");
    expect(svg).toContain("&lt;script&gt; &amp; friends");
  });

  test("text stays on the card: every line fits the width, measured", () => {
    const base = demoReport();
    const weekend: WrappedReport = {
      ...base,
      hours: new Array(24).fill(10).map((v, h) => (h === 14 ? 90 : v)),
      weekdays: [10, 10, 10, 10, 10, 80, 80],
      busiest: { ...base.busiest, hour: 14, weekday: 5 },
      longestSession: null,
      agents: [base.agents[0]],
      totals: { ...base.totals, cost: 148500 },
      plan: { id: "max-20x", label: "Max 20x", monthly: 200, months: 11, paid: 2200, ratio: 67.5 },
    };
    const steadyAllTime: WrappedReport = {
      ...bare(base),
      year: null,
      hours: new Array(24).fill(10).map((v, h) => (h === 14 ? 50 : v)),
      weekdays: [20, 20, 20, 20, 20, 5, 5],
      busiest: { hour: 14, weekday: 0, day: null },
      longestSession: null,
      agents: [base.agents[0]],
    };
    for (const r of [base, withPlan(), cursorOnly(), { ...base, year: null }, weekend, steadyAllTime])
      for (const f of FORMATS) {
        const svg = renderShareSvg(r, f);
        const W = SHARE_FORMATS[f].width;
        for (const m of svg.matchAll(
          /<text x="([\d.-]+)"[^>]*font-size="([\d.]+)" font-weight="(\d+)"[^>]*?(?: text-anchor="(\w+)")?(?: letter-spacing="[^"]*")?>([^<]*)<\/text>/g,
        )) {
          const [, x, size, weight, anchor, s] = m;
          if (/Geist/.test(m[0])) continue;
          const w = shareTextWidth(s.replace(/&amp;/g, "&"), Number(size), Number(weight) as 500 | 600 | 700 | 800);
          const left = anchor === "middle" ? Number(x) - w / 2 : anchor === "end" ? Number(x) - w : Number(x);
          expect(left).toBeGreaterThanOrEqual(-Number(size) * 0.1);
          expect(left + w).toBeLessThanOrEqual(W);
        }
      }
  });

  test("shareModelName formats dated, legacy Claude, o-series, Gemini and empty IDs cleanly", () => {
    expect(shareModelName("claude-3-5-sonnet-20241022")).toBe("Sonnet 3.5");
    expect(shareModelName("claude-opus-4-5-20251101")).toBe("Opus 4.5");
    expect(shareModelName("o3-2025-04-16")).toBe("o3");
    expect(shareModelName("o4-mini")).toBe("o4-mini");
    expect(shareModelName("o3-mini-2025-01-31")).toBe("o3-mini");
    expect(shareModelName("gpt-5.4-2026-03-05")).toBe("GPT-5.4");
    expect(shareModelName("gpt-5-codex")).toBe("GPT-5 Codex");
    expect(shareModelName("gemini-2.5-pro")).toBe("Gemini 2.5 Pro");
    expect(shareModelName("anthropic/claude-sonnet-4-5")).toBe("Sonnet 4.5");
    expect(shareModelName("grok-4.20-beta-0309-reasoning")).toBe("Grok 4.20 Reasoning");
    expect(shareModelName("deep-research-preview-04-2026")).toBe("Deep Research Preview");
    expect(shareModelName("grok-code-fast-1-0825")).toBe("Grok Code Fast 1");
    expect(shareModelName("")).toBe("");
  });

  test("all-time (year: null) copy drops 'this year' and 'all year'", () => {
    const base = bare(demoReport());
    const conductor = pickPersona({
      ...base,
      year: null,
      automated: { turns: base.totals.turns, sessions: 10, tokens: 1000, cost: 10 },
    });
    expect(conductor.id).toBe("conductor");
    expect(conductor.line).not.toContain("year");

    const steady = pickPersona({
      ...base,
      year: null,
      hours: new Array(24).fill(10).map((v, h) => (h === 14 ? 50 : v)),
      weekdays: [20, 20, 20, 20, 20, 5, 5],
      busiest: { hour: 14, weekday: 0, day: null },
      longestSession: null,
      // Two harnesses, even split: neither Loyalist (one agent) nor Polyglot (three or more).
      agents: [
        { ...base.agents[0], turns: 145 },
        { ...base.agents[1], turns: 145 },
      ],
      repos: null,
      months: null,
      streak: { days: 3, from: null, to: null },
    });
    expect(steady.id).toBe("steady");
    expect(steady.line).not.toContain("year");
  });
});

// ---------------------------------------------------------------------------------------------------------
// Archetypes: signal-strength scoring (persona.ts). Every report is synthetic (persona-fixtures.ts).

const ALL_ARCHETYPES: ArchetypeId[] = [...ARCHETYPE_ORDER];

/** One fixture per archetype that clearly qualifies for it and nothing stronger. */
const ARCHETYPE_FIXTURES: Record<ArchetypeId, PersonaSpec> = {
  conductor: { automated: 6_000 },
  arbitrageur: { cost: 2_400, paid: 200 },
  "night-shift": { night: 0.55 },
  "early-commit": { morning: 0.4 },
  polyglot: { agentTurns: [3_400, 3_300, 3_300] },
  marathoner: { longest: 14 },
  weekend: { weekend: 0.6 },
  regular: { streak: 75 },
  sprinter: { months: [0, 0, 400, 150, 150, 150, 150, 0, 0, 0, 0, 0] },
  juggler: { projects: 20 },
  loyalist: { agentTurns: [9_800, 200] },
  steady: {},
};

const clean = (s: string) => {
  expect(s.trim().length).toBeGreaterThan(0);
  expect(s).not.toMatch(/NaN|undefined|null|Infinity/);
};

describe("pickPersona: one fixture per archetype", () => {
  for (const id of ALL_ARCHETYPES)
    test(id, () => {
      const r = personaReport(ARCHETYPE_FIXTURES[id]);
      const p = pickPersona(r);
      expect(p.id).toBe(id);
      clean(p.name);
      clean(p.line);
      expect(p.name.startsWith("The ")).toBe(true);
      expect(SHARE_THEMES[p.theme]).toBeDefined();
      for (const t of p.traits) {
        clean(t.label);
        expect(t.id).not.toBe(p.id);
      }
      for (const f of FORMATS) {
        const svg = renderShareSvg(r, f);
        expect(svg).not.toMatch(/NaN|undefined|Infinity/);
        expect(texts(svg).join(" ")).toContain(p.name.replace(/^The /, ""));
      }
    });

  test("every archetype has its own theme, and every theme passes the contrast floors", () => {
    const themes = ALL_ARCHETYPES.map((id) => ARCHETYPE_THEME[id]);
    expect(new Set(themes).size).toBe(ALL_ARCHETYPES.length);
    const lum = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => {
        const c = parseInt(hex.slice(i, i + 2), 16) / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const ratio = (a: string, b: string) => {
      const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
      return (x + 0.05) / (y + 0.05);
    };
    for (const id of themes) {
      const t = SHARE_THEMES[id];
      expect({ id, ink: ratio(t.ink, t.bg) >= 7 }).toEqual({ id, ink: true });
      expect({ id, muted: ratio(t.muted, t.bg) >= 4.5 }).toEqual({ id, muted: true });
      expect({ id, pop: ratio(t.pop, t.bg) >= 3 }).toEqual({ id, pop: true });
      expect({ id, onPop: ratio(t.onPop, t.pop) >= 4.5 }).toEqual({ id, onPop: true });
    }
  });
});

describe("pickPersona: each threshold, just below and at", () => {
  const pairs: [ArchetypeId, PersonaSpec, PersonaSpec][] = [
    ["conductor", { automated: 3_499, agentTurns: [5_000, 5_000] }, { automated: 3_500, agentTurns: [5_000, 5_000] }],
    ["arbitrageur", { cost: 999, paid: 200 }, { cost: 1_000, paid: 200 }],
    ["night-shift", { night: 0.2999 }, { night: 0.3 }],
    ["early-commit", { morning: 0.2199 }, { morning: 0.22 }],
    // Effective agents 2.469 vs 2.632 (2.5 has no round split).
    ["polyglot", { agentTurns: [5_500, 2_500, 2_000] }, { agentTurns: [5_000, 3_000, 2_000] }],
    ["marathoner", { longest: 5.99 }, { longest: 6 }],
    ["weekend", { weekend: 0.3599 }, { weekend: 0.36 }],
    ["regular", { streak: 29 }, { streak: 30 }],
    [
      "sprinter",
      { months: [0, 0, 249, 151, 150, 150, 150, 150, 0, 0, 0, 0] },
      { months: [0, 0, 250, 150, 150, 150, 150, 150, 0, 0, 0, 0] },
    ],
    ["juggler", { projects: 7 }, { projects: 8 }],
    ["loyalist", { agentTurns: [8_999, 1_001] }, { agentTurns: [9_000, 1_000] }],
  ];
  for (const [id, below, at] of pairs)
    test(id, () => {
      expect(pickPersona(personaReport(below)).id).toBe("steady");
      const p = pickPersona(personaReport(at));
      expect(p.id).toBe(id);
      expect(p.score).toBeGreaterThanOrEqual(1);
    });

  test("the qualifying score is exactly 1 at each threshold", () => {
    const s = personaScores(personaReport({ night: 0.3, longest: 6, streak: 30, projects: 8 }));
    expect(s["night-shift"]).toBe(1);
    expect(s.marathoner).toBe(1);
    expect(s.regular).toBe(1);
    expect(s.juggler).toBe(1);
  });

  test("open-ended counts gain +1 per doubling, shares stay linear", () => {
    expect(countScore(6, 6)).toBe(1);
    expect(countScore(12, 6)).toBe(2);
    expect(countScore(24, 6)).toBe(3);
    expect(countScore(3, 6)).toBe(0.5);
    // 200 folders would have scored 25 linearly; now 25 projects score about 2.6.
    expect(personaScores(personaReport({ projects: 25 })).juggler).toBeCloseTo(1 + Math.log2(25 / 8), 9);
  });
});

describe("pickPersona: guards and edge cases", () => {
  test("three agents where two have one turn each are not a Polyglot", () => {
    const p = pickPersona(personaReport({ agentTurns: [10_000, 1, 1] }));
    expect(p.id).not.toBe("polyglot");
    expect(p.traits.map((t) => t.id)).not.toContain("polyglot");
  });

  test("34/33/33 is a Polyglot, and the copy counts three agents", () => {
    const p = pickPersona(personaReport({ agentTurns: [3_400, 3_300, 3_300] }));
    expect(p.id).toBe("polyglot");
    expect(p.line).toStartWith("3 agents");
  });

  test("Polyglot copy ignores a stray harness with under 5% of turns", () => {
    expect(pickPersona(personaReport({ agentTurns: [3_400, 3_300, 3_290, 0, 0, 10] })).line).toStartWith("3 agents");
  });

  test("no --plan: never the Arbitrageur, however much was spent", () => {
    const r = personaReport({ cost: 1_000_000 });
    expect(r.plan).toBeNull();
    expect(personaScores(r).arbitrageur).toBe(0);
    expect(pickPersona(r).id).not.toBe("arbitrageur");
  });

  test("--humans-only turns the Conductor off", () => {
    expect(pickPersona(personaReport({ automated: 9_000 })).id).toBe("conductor");
    const p = pickPersona(personaReport({ automated: 9_000, humansOnly: true }));
    expect(p.id).not.toBe("conductor");
    expect(p.traits.map((t) => t.id)).not.toContain("conductor");
  });

  test("time of day, weekend, Sprinter and Loyalist need 200 human turns", () => {
    const thin = { humanTurns: 199, agentTurns: [199], night: 0.9, weekend: 0.9 };
    const s = personaScores(personaReport({ ...thin, months: [0, 0, 150, 10, 10, 10, 19, 0, 0, 0, 0, 0] }));
    expect([s["night-shift"], s.weekend, s.sprinter, s.loyalist]).toEqual([0, 0, 0, 0]);
    expect(pickPersona(personaReport(thin)).id).toBe("steady");
    expect(pickPersona(personaReport({ ...thin, humanTurns: 200, agentTurns: [100, 100] })).id).toBe("night-shift");
  });

  test("Sprinter needs five active months: four even months are not a sprint", () => {
    expect(pickPersona(personaReport({ months: [0, 0, 250, 250, 250, 250, 0, 0, 0, 0, 0, 0] })).id).toBe("steady");
  });

  test("peak hour alone no longer makes a Night Shift", () => {
    const r = personaReport({ night: 0.2 });
    r.busiest = { ...r.busiest, hour: 23 };
    expect(pickPersona(r).id).not.toBe("night-shift");
  });

  test("zero turns: Steady Hand, no traits, nothing undefined", () => {
    const r = personaReport({ humanTurns: 0, agentTurns: [0, 0], cost: 0, longest: null, streak: 0, projects: null, months: null });
    const p = pickPersona(r);
    expect(p.id).toBe("steady");
    expect(p.traits).toEqual([]);
    clean(p.line);
    const s = personaSignals(r);
    for (const v of Object.values(s)) if (typeof v === "number") expect(Number.isFinite(v)).toBe(true);
  });

  test("all-time reports: no Sprinter (no months), and no 'this year' or 'all year' in any line", () => {
    for (const id of ALL_ARCHETYPES) {
      const r = personaReport({ ...ARCHETYPE_FIXTURES[id], year: null });
      const p = pickPersona(r);
      if (id === "sprinter") expect(p.id).toBe("steady");
      else expect(p.id).toBe(id);
      expect(p.line).not.toMatch(/this year|all year/);
    }
  });

  test("tie-break: scores within 1e-9 go to the earlier archetype", () => {
    // Night 0.45 / 0.30 and weekend 0.54 / 0.36 are both 1.5 (floating point may differ in the last bit).
    const r = personaReport({ night: 0.45, weekend: 0.54 });
    const s = personaScores(r);
    expect(Math.abs(s["night-shift"] - s.weekend)).toBeLessThanOrEqual(SCORE_EPSILON);
    expect(pickPersona(r).id).toBe("night-shift");
    // The other order of the same tie still lands on the earlier one.
    expect(rankPersonas(r).map((x) => x.id)).toEqual(["night-shift", "weekend"]);
  });

  test("the strongest signal wins over an earlier but weaker one", () => {
    // Conductor 0.40 / 0.35 = 1.14 vs Night Shift 0.6 / 0.3 = 2.
    expect(pickPersona(personaReport({ automated: 4_000, agentTurns: [5_000, 5_000], night: 0.6 })).id).toBe("night-shift");
  });
});

describe("pickPersona: traits", () => {
  test("up to two traits, strongest first, never the archetype itself", () => {
    const p = pickPersona(personaReport({ night: 0.6, weekend: 0.5, streak: 45, projects: 9 }));
    expect(p.id).toBe("night-shift");
    expect(p.traits.map((t) => t.label)).toEqual(["Streak Keeper", "Weekend Warrior"]);
    expect(p.traits[0].score).toBeGreaterThanOrEqual(p.traits[1].score);
  });

  test("a trait needs 0.75 of its threshold; below that, no badge", () => {
    expect(pickPersona(personaReport({ night: 0.6, weekend: 0.27 })).traits.map((t) => t.id)).toEqual(["weekend"]);
    expect(pickPersona(personaReport({ night: 0.6, weekend: 0.26 })).traits).toEqual([]);
  });

  test("Cliff Diver: cache-cliff dollars at 5% of spend or more", () => {
    expect(pickPersona(personaReport({ night: 0.6, cost: 1_000, cliff: 60 })).traits.map((t) => t.label)).toEqual(["Cliff Diver"]);
    expect(pickPersona(personaReport({ night: 0.6, cost: 1_000, cliff: 10 })).traits).toEqual([]);
  });

  test("Steady Hand can still carry traits", () => {
    const p = pickPersona(personaReport({ night: 0.25 }));
    expect(p.id).toBe("steady");
    expect(p.traits.map((t) => t.label)).toEqual(["Night Owl"]);
  });

  test("traits reach the card facts and the kicker line, and fall back when they do not fit", () => {
    const r = personaReport({ night: 0.6, weekend: 0.5, streak: 45 });
    const f = shareFacts(r);
    expect(f.traits).toEqual(["Streak Keeper", "Weekend Warrior"]);
    for (const fmt of FORMATS) {
      const svg = renderShareSvg(r, fmt);
      expect(svg).toContain("Streak Keeper");
      expect(svg).not.toMatch(/NaN|undefined/);
    }
    // The kicker line never runs past the name column.
    const svg = renderShareSvg(r, "wide");
    const kicker = /<text[^>]*>(Agent Wrapped 2026)<tspan[^>]*>([^<]*)<\/tspan>/.exec(svg);
    expect(kicker).not.toBeNull();
    expect(shareTextWidth(kicker![1] + kicker![2], 28, 700)).toBeLessThanOrEqual(604);
  });
});

describe("pickPersona: regressions", () => {
  test("a heavy multi-harness year like the one that read Polyglot is no longer Polyglot or Marathoner", () => {
    // Synthetic numbers with the same shape: six harnesses at 59/30/5/3/2.5/0.04% of turns, mostly daytime,
    // a few bot turns, no plan, and an ordinary longest session once resumed sessions are capped at 24 hours.
    const r = personaReport({
      humanTurns: 18_000,
      agentTurns: [11_200, 5_640, 1_010, 610, 470, 0, 7, 0],
      automated: 680,
      night: 0.195,
      morning: 0.092,
      weekend: 0.111,
      longest: 4.5,
      streak: 22,
      projects: 5,
    });
    const s = personaSignals(r);
    expect(s.agents).toBe(6);
    expect(s.effectiveAgents).toBeLessThan(2.5);
    const p = pickPersona(r);
    expect(p.id).not.toBe("polyglot");
    expect(p.id).not.toBe("marathoner");
  });

  test("a session left open for a week counts at most 24 active hours", () => {
    const start = Date.parse("2026-06-01T08:00:00Z");
    const times = Array.from({ length: 171 * 6 }, (_, i) => start + i * 10 * 60_000);
    expect(activeMs(times) / 3.6e6).toBeGreaterThan(100);
    expect(longestActiveMs(times) / 3.6e6).toBeLessThanOrEqual(24);
    expect(longestActiveMs(times) / 3.6e6).toBeGreaterThan(23.5);
  });

  test("longestActiveMs skips idle gaps and matches activeMs inside one day", () => {
    const t0 = Date.parse("2026-06-01T08:00:00Z");
    const h = 3.6e6;
    // Two hours of work, a 5-hour break, one more hour: 3 active hours.
    const times = [
      ...Array.from({ length: 13 }, (_, i) => t0 + i * 10 * 60_000),
      ...Array.from({ length: 7 }, (_, i) => t0 + 7 * h + i * 10 * 60_000),
    ];
    expect(longestActiveMs(times)).toBe(activeMs(times));
    expect(longestActiveMs(times) / h).toBeCloseTo(3, 9);
    expect(longestActiveMs([])).toBe(0);
    expect(longestActiveMs([t0])).toBe(0);
  });

  test("analyze: a resumed week-long session reports at most 24 hours as the longest session", () => {
    const ds = emptyDataset();
    const start = Date.parse("2026-06-01T08:00:00Z");
    const times = Array.from({ length: 171 * 6 }, (_, i) => start + i * 10 * 60_000);
    ds.sessions.push({ agent: "codex", id: "s1", subagent: false, times });
    for (const ts of times)
      ds.turns.push({
        agent: "codex",
        sessionId: "s1",
        thread: "s1",
        ts,
        model: "gpt-5",
        input: 10,
        output: 10,
        cacheRead: 0,
        cacheWrite5m: 0,
        cacheWrite1h: 0,
        sidechain: false,
        toolCalls: 0,
      });
    ds.sources.push({ agent: "codex", found: true, files: 1 });
    const r = analyze(ds, { year: 2026, timeZone: "UTC" });
    expect(r.longestSession?.activeHours).toBeLessThanOrEqual(24);
    expect(r.longestSession?.activeHours).toBeGreaterThan(23.5);
  });
});

describe("pickPersona: distribution over 2,000 synthetic developers", () => {
  test("every archetype at least 2%, none above 35%, Steady Hand between 10% and 35%", () => {
    const rand = seeded(20261208);
    const counts = new Map<ArchetypeId, number>(ALL_ARCHETYPES.map((id) => [id, 0]));
    let withTraits = 0;
    const N = 2_000;
    for (let i = 0; i < N; i++) {
      const { spec } = drawProfile(rand);
      const p = pickPersona(personaReport(spec));
      counts.set(p.id, (counts.get(p.id) ?? 0) + 1);
      if (p.traits.length) withTraits++;
    }
    const share = Object.fromEntries([...counts].map(([id, n]) => [id, n / N]));
    for (const id of ALL_ARCHETYPES) {
      expect({ id, atLeast2: share[id] >= 0.02 }).toEqual({ id, atLeast2: true });
      expect({ id, atMost35: share[id] <= 0.35 }).toEqual({ id, atMost35: true });
    }
    expect(share.steady).toBeGreaterThanOrEqual(0.1);
    expect(share.steady).toBeLessThanOrEqual(0.35);
    // Most cards carry at least one trait, so two people with the same archetype rarely get the same card.
    expect(withTraits / N).toBeGreaterThan(0.5);
  });
});

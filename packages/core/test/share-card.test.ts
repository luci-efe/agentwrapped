// Share cards (--share): pure SVG checks. Every report here is demoReport or a synthetic variant of it.
import { describe, expect, test } from "bun:test";
import {
  ARCHETYPE_ORDER,
  ARCHETYPE_THEME,
  type ArchetypeId,
  activeMs,
  analyze,
  circleGap,
  countScore,
  demoReport,
  emptyDataset,
  esc,
  longestActiveMs,
  PERSONA_LINE_MAX,
  personaLines,
  personaScores,
  personaSignals,
  pickPersona,
  pickStamp,
  polyGap,
  rankPersonas,
  renderShareSvg,
  rotatedRect,
  SCORE_EPSILON,
  SHARE_FORMATS,
  SHARE_MONO,
  SHARE_RUN,
  SHARE_THEMES,
  SHARE_URL,
  type ShareFormat,
  type ShareWeight,
  STAMP_RULES,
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
    // The plan badge is the only pill (rx = half its 68px height); the stamp is a square-cornered ink tag.
    expect(svg).not.toMatch(/<rect [^>]*rx="34"/);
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
    // Roast lines are the card's fallback sentence (the copy line comes first), so test the shared sentence path
    // through the first preference: a plan label quoted by the Arbitrageur's copy, and a model name in the stats.
    const r = personaReport({ cost: 4_000, paid: 200, longest: null, streak: 0 });
    r.plan = { ...r.plan!, label: "<script>&" };
    r.models = [{ model: "x<b>&y", turns: 10, tokens: 10, cost: 1, turnShare: 0.5 }];
    r.totals = { ...r.totals, activeDays: 0 };
    const lines = pickPersona(r).lines.filter((l) => l.includes("<script>"));
    expect(lines.length).toBe(1);
    for (const fmt of FORMATS) {
      const svg = renderShareSvg(r, fmt);
      expect(svg).not.toContain("<script>");
      expect(svg).not.toContain("<b>");
    }
    const story = renderShareSvg(r, "story");
    expect(story).toContain("X&lt;b&gt;&amp;y");
  });

  test("a roast line is still escaped when it is the sentence used", () => {
    const r = { ...bare(demoReport()), roast: ["Fixed <script> & friends at 3 am."] };
    const f = shareFacts(r);
    expect(f.sentences).toContain("Fixed <script> & friends at 3 am.");
    expect(esc("Fixed <script> & friends")).toBe("Fixed &lt;script&gt; &amp; friends");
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
      expect(p.lines[0]).toBe(p.line);
      for (const l of p.lines) {
        clean(l);
        expect(l.length).toBeLessThanOrEqual(PERSONA_LINE_MAX);
      }
      if (p.side) {
        clean(p.side.label);
        expect(p.side.id).not.toBe(p.id);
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
      // Ink floor 6.5 (design doc section 2: sprint is the lowest, and every ink string is 28px or larger).
      expect({ id, ink: ratio(t.ink, t.bg) >= 6.5 }).toEqual({ id, ink: true });
      expect({ id, muted: ratio(t.muted, t.bg) >= 4.5 }).toEqual({ id, muted: true });
      expect({ id, pop: ratio(t.pop, t.bg) >= 3 }).toEqual({ id, pop: true });
      expect({ id, onPop: ratio(t.onPop, t.pop) >= 4.5 }).toEqual({ id, onPop: true });
      for (const tone of t.ring ?? []) expect({ id, tone, ring: ratio(tone, t.bg) >= 3 }).toEqual({ id, tone, ring: true });
    }
    // Ring tones exist on the Polyglot theme only.
    expect(
      Object.entries(SHARE_THEMES)
        .filter(([, t]) => t.ring)
        .map(([id]) => id),
    ).toEqual(["prism"]);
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
    expect(p.side?.id).not.toBe("polyglot");
  });

  test("34/33/33 is a Polyglot, and the copy names three agents", () => {
    const p = pickPersona(personaReport({ agentTurns: [3_400, 3_300, 3_300] }));
    expect(p.id).toBe("polyglot");
    expect(p.lines).toContain("Claude Code 34%, Codex 33%, Cursor 33%. No favourites, officially.");
    expect(p.lines).toContain("3 agents, one keyboard. None of them know about the others.");
  });

  test("Polyglot copy ignores a stray harness with under 5% of turns", () => {
    const lines = pickPersona(personaReport({ agentTurns: [3_400, 3_300, 3_290, 0, 0, 10] })).lines.join(" ");
    expect(lines).toContain("3 agents");
    expect(lines).not.toContain("4 agents");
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
    expect(p.side?.id).not.toBe("conductor");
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

  test("zero turns: Steady Hand, no side, nothing undefined", () => {
    const r = personaReport({ humanTurns: 0, agentTurns: [0, 0], cost: 0, longest: null, streak: 0, projects: null, months: null });
    const p = pickPersona(r);
    expect(p.id).toBe("steady");
    expect(p.side).toBeNull();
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
      for (const l of p.lines) expect(l).not.toMatch(/this year|all year|of your year|of the year/);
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

describe("pickPersona: copy lines", () => {
  test("the same report always gets the same line; reports that differ can get different ones", () => {
    const spec = { night: 0.6 };
    expect(pickPersona(personaReport(spec)).line).toBe(pickPersona(personaReport(spec)).line);
    const seen = new Set<string>();
    for (let n = 9_000; n < 9_060; n++) seen.add(pickPersona(personaReport({ ...spec, humanTurns: n, agentTurns: [n] })).line);
    expect(seen.size).toBeGreaterThanOrEqual(2);
  });

  test("lines quote real numbers and drop variants whose numbers are missing", () => {
    const night = personaLines("night-shift", personaReport({ night: 0.6 }));
    expect(night).toContain("60% of your turns came after 10 pm. The agents don't sleep either.");
    // The peak-hour variant needs a night peak hour.
    const day = personaReport({ night: 0.2 });
    expect(personaLines("night-shift", day).join(" ")).not.toContain("Peak hour");
    // The Juggler's top-project variant needs the top project under half of the work.
    const j = personaReport({ projects: 12 });
    j.repos = { count: 12, active: 12, topShare: 0.3 };
    expect(personaLines("juggler", j)).toContain("12 projects, and the busiest one got only 30% of you.");
    j.repos = { count: 12, active: 12, topShare: 0.6 };
    expect(personaLines("juggler", j).join(" ")).not.toContain("busiest one");
  });

  test("Sprinter lines name the month; Loyalist lines name the agent", () => {
    const sp = pickPersona(personaReport({ months: [0, 0, 400, 150, 150, 150, 150, 0, 0, 0, 0, 0] }));
    expect(sp.id).toBe("sprinter");
    for (const l of sp.lines) expect(l).toContain("March");
    const lo = pickPersona(personaReport({ agentTurns: [9_800, 200] }));
    expect(lo.lines).toContain("98% Claude Code. You found the one.");
  });

  test("the card puts the copy line first, ahead of the roast", () => {
    const r = personaReport({ night: 0.6 });
    r.roast = ["A roast line that fits."];
    const f = shareFacts(r);
    expect(f.sentences[0]).toBe(f.persona.line);
    expect(f.sentences.at(-1)).toBe("A roast line that fits.");
  });
});

describe("pickPersona: side", () => {
  test("the runner-up at score 1 or more becomes the side", () => {
    // Night 2, streak 45 days (1.58), weekend 1.39.
    const p = pickPersona(personaReport({ night: 0.6, weekend: 0.5, streak: 45 }));
    expect(p.id).toBe("night-shift");
    expect(p.side?.label).toBe("Streak Keeper");
  });

  test("the side needs 0.8 of its threshold; below that there is none", () => {
    // Weekend 0.29 / 0.36 = 0.81 and 0.28 / 0.36 = 0.78.
    expect(pickPersona(personaReport({ night: 0.6, weekend: 0.29 })).side?.label).toBe("Weekend Crew");
    expect(pickPersona(personaReport({ night: 0.6, weekend: 0.28 })).side).toBeNull();
  });

  test("a Steady Hand can carry a side that nearly qualified", () => {
    const p = pickPersona(personaReport({ night: 0.25 }));
    expect(p.id).toBe("steady");
    expect(p.side?.label).toBe("After Hours");
  });

  test("Loyalist, Arbitrageur and Steady Hand are never a side", () => {
    expect(pickPersona(personaReport({ night: 0.6, agentTurns: [9_800, 200] })).side).toBeNull();
    expect(pickPersona(personaReport({ night: 0.9, cost: 2_000, paid: 200 })).side).toBeNull();
  });

  test("named combos replace the label, in either order", () => {
    expect(pickPersona(personaReport({ night: 0.6, morning: 0.3 })).side?.label).toBe("Never Logged Off");
    expect(pickPersona(personaReport({ night: 0.35, morning: 0.4 })).side?.label).toBe("Never Logged Off");
    expect(pickPersona(personaReport({ night: 0.4, longest: 30 })).side?.label).toBe("3 am Epic");
    expect(pickPersona(personaReport({ streak: 60, weekend: 0.45 })).side?.label).toBe("No Days Off");
    expect(pickPersona(personaReport({ automated: 6_000, agentTurns: [3_400, 3_300, 3_300] })).side?.label).toBe("Agent Orchestra");
  });

  test("the side reaches every card size and the caption facts", () => {
    const r = personaReport({ night: 0.6, weekend: 0.5, streak: 45 });
    expect(shareFacts(r).side).toBe("Streak Keeper");
    for (const fmt of FORMATS) {
      const svg = renderShareSvg(r, fmt);
      expect(texts(svg)).toContain("+ Streak Keeper");
      expect(svg).toContain("plus Streak Keeper");
    }
  });

  test("on wide and square the side sits on its own row under the archetype name, inside the name column", () => {
    const r = personaReport({ night: 0.6, morning: 0.3 });
    for (const [fmt, size, width, x0] of [
      ["wide", 28, 604, 64],
      ["square", 36, 904, 88],
    ] as const) {
      const svg = renderShareSvg(r, fmt);
      const m = new RegExp(`<text x="([\\d.]+)" y="([\\d.]+)"[^>]*font-size="${size}"[^>]*>\\+ Never Logged Off</text>`).exec(svg);
      expect(m).not.toBeNull();
      expect(Number(m![1])).toBe(x0);
      expect(Number(m![1]) + shareTextWidth("+ Never Logged Off", size, 700)).toBeLessThanOrEqual(x0 + width);
    }
  });
});

describe("pickStamp", () => {
  const base = { night: 0.6 };
  test("each stamp fires on its own signal, and the rarest wins", () => {
    expect(pickStamp(personaReport(base))).toBeNull();
    expect(pickStamp(personaReport({ ...base, cost: 1_000, bigDay: 412 }))?.text).toBe("$412 IN A DAY");
    expect(pickStamp(personaReport({ ...base, promptCount: 312 }))?.text).toBe("SAID IT 312×");
    expect(pickStamp(personaReport({ ...base, firstDate: "2026-01-02" }))?.text).toBe("DAY ONE");
    expect(pickStamp(personaReport({ ...base, modelShare: 0.9 }))?.text).toBe("ONE-MODEL");
    expect(pickStamp(personaReport({ ...base, cacheShare: 0.98 }))?.text).toBe("CACHE BURNER");
    const all = { ...base, cost: 1_000, bigDay: 412, promptCount: 312, firstDate: "2026-01-02", modelShare: 0.9, cacheShare: 0.98 };
    expect(pickStamp(personaReport(all))?.id).toBe("big-day");
  });

  test("thresholds: just below never stamps", () => {
    expect(pickStamp(personaReport({ ...base, cost: 1_000, bigDay: 79 }))).toBeNull(); // 7.9% of the year
    expect(pickStamp(personaReport({ ...base, cost: 400, bigDay: 49 }))).toBeNull(); // under $50
    expect(pickStamp(personaReport({ ...base, promptCount: 149 }))).toBeNull();
    expect(pickStamp(personaReport({ ...base, firstDate: "2026-01-04" }))).toBeNull();
    expect(pickStamp(personaReport({ ...base, modelShare: 0.849 }))).toBeNull();
    expect(pickStamp(personaReport({ ...base, cacheShare: 0.969 }))).toBeNull();
  });

  test("Broken Record never shows with --redact, and Day One needs the report's own year", () => {
    expect(pickStamp(personaReport({ ...base, promptCount: 312 }), { redact: true })).toBeNull();
    const hidden = personaReport({ ...base, promptCount: 312 });
    hidden.topPrompt = { text: "[hidden]", count: 312 };
    expect(pickStamp(hidden)).toBeNull();
    expect(pickStamp(personaReport({ ...base, firstDate: "2025-01-02" }))).toBeNull();
    expect(pickStamp(personaReport({ ...base, firstDate: "2026-01-02", year: null }))).toBeNull();
  });

  test("the stamp renders on every size, never with prompt text, and is in the aria-label", () => {
    const r = personaReport({ ...base, promptCount: 312 });
    for (const fmt of FORMATS) {
      const svg = renderShareSvg(r, fmt);
      expect(texts(svg)).toContain("SAID IT 312×");
      expect(svg).toContain("stamped SAID IT 312×");
      expect(svg).toContain('transform="rotate(-8');
      expect(svg).not.toContain("synthetic prompt");
    }
    expect(renderShareSvg(r, "story", { redact: true })).not.toContain("SAID IT");
  });

  test("the longest stamp texts (16 chars) still fit on every size, with and without the Polyglot ring", () => {
    const cases = [
      personaReport({ ...base, bigDay: 12_000, cost: 20_000 }),
      personaReport({ ...base, promptCount: 99_999 }),
      personaReport({ agentTurns: [4_000, 3_000, 2_000, 1_000], cacheShare: 0.98 }),
    ];
    for (const r of cases) {
      const stamp = pickStamp(r)?.text ?? "";
      expect(stamp.length).toBeGreaterThan(11);
      for (const fmt of FORMATS) expect(renderShareSvg(r, fmt)).toContain(`stamped ${esc(stamp)}`);
    }
  });
});

describe("share ring (Polyglot)", () => {
  test("three arcs plus the rest, only on the Polyglot card, agents in the aria-label", () => {
    const r = personaReport({ agentTurns: [4_000, 3_000, 2_000, 1_000] });
    expect(pickPersona(r).id).toBe("polyglot");
    for (const fmt of FORMATS) {
      const svg = renderShareSvg(r, fmt);
      for (const tone of SHARE_THEMES.prism.ring ?? []) expect(svg).toContain(`stroke="${tone}"`);
      expect((svg.match(/<path d="M [^"]* A /g) ?? []).length).toBe(4);
      expect(svg).toContain("Claude Code 40%, Codex 30%, Cursor 20%");
    }
    expect(renderShareSvg(personaReport({ night: 0.6 }), "story")).not.toContain("<path");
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
    let withExtra = 0;
    const stamps = new Map<string, number>();
    const N = 2_000;
    for (let i = 0; i < N; i++) {
      const { spec } = drawProfile(rand);
      const p = pickPersona(personaReport(spec));
      counts.set(p.id, (counts.get(p.id) ?? 0) + 1);
      if (p.side || p.stamp) withExtra++;
      if (p.stamp) stamps.set(p.stamp.id, (stamps.get(p.stamp.id) ?? 0) + 1);
    }
    const share = Object.fromEntries([...counts].map(([id, n]) => [id, n / N]));
    for (const id of ALL_ARCHETYPES) {
      expect({ id, atLeast2: share[id] >= 0.02 }).toEqual({ id, atLeast2: true });
      expect({ id, atMost35: share[id] <= 0.35 }).toEqual({ id, atMost35: true });
    }
    expect(share.steady).toBeGreaterThanOrEqual(0.1);
    expect(share.steady).toBeLessThanOrEqual(0.35);
    // Most cards carry a side or a stamp, so two people with the same archetype rarely get the same card.
    expect(withExtra / N).toBeGreaterThan(0.5);
    // Every stamp stays rare (design: 15% of cards or fewer).
    for (const [id, n] of stamps) expect({ id, rare: n / N <= 0.15 }).toEqual({ id, rare: true });
  });
});

describe("v2 rework: thresholds, guards and grammar", () => {
  test("Cache Burner needs 97% cache reads", () => {
    expect(STAMP_RULES.cacheBurner).toBe(0.97);
    expect(pickStamp(personaReport({ night: 0.6, cacheShare: 0.97 }))?.id).toBe("cache-burner");
    expect(pickStamp(personaReport({ night: 0.6, cacheShare: 0.96 }))).toBeNull();
  });

  test("ONE-MODEL needs at least 10 turns: a 1-turn log is always one model", () => {
    const r = personaReport({ night: 0.6, modelShare: 1 });
    expect(pickStamp(r)?.id).toBe("one-model");
    for (const turns of [1, 9]) expect(pickStamp({ ...r, totals: { ...r.totals, turns } })).toBeNull();
    expect(pickStamp({ ...r, totals: { ...r.totals, turns: 10 } })?.id).toBe("one-model");
  });

  test("one day, one session: singular labels on the card", () => {
    const r = personaReport();
    const one = shareFacts({ ...r, totals: { ...r.totals, activeDays: 1, sessions: 1 } }).stats;
    expect(one.find((s) => s.id === "days")?.label).toBe("day active");
    expect(one.find((s) => s.id === "sessions")?.label).toBe("session");
    const many = shareFacts({ ...r, totals: { ...r.totals, activeDays: 2, sessions: 3 } }).stats;
    expect(many.find((s) => s.id === "days")?.label).toBe("days active");
    expect(many.find((s) => s.id === "sessions")?.label).toBe("sessions");
  });
});

// Geometry read back from the SVG: every text's box from its attributes (cap 0.74em up, descenders 0.22em down).
interface Txt {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  s: string;
  y: number;
}
const unesc = (s: string) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
function textBoxes(svg: string): Txt[] {
  const out: Txt[] = [];
  for (const m of svg.matchAll(/<text ([^>]*)>([^<]*)<\/text>/g)) {
    const a = (k: string) => new RegExp(`${k}="([^"]*)"`).exec(m[1])?.[1];
    const x = Number(a("x"));
    const y = Number(a("y"));
    const size = Number(a("font-size"));
    const s = unesc(m[2]);
    const w = shareTextWidth(s, size, Number(a("font-weight")) as ShareWeight, {
      mono: a("font-family") === SHARE_MONO,
      spacing: Number(a("letter-spacing") ?? 0),
    });
    const anchor = a("text-anchor");
    const x0 = anchor === "middle" ? x - w / 2 : anchor === "end" ? x - w : x;
    out.push({ x0, y0: y - size * 0.74, x1: x0 + w, y1: y + size * 0.22, s, y });
  }
  return out;
}
function stampOf(svg: string) {
  const m =
    /<g transform="rotate\((-?[\d.]+) ([\d.]+) ([\d.]+)\)"><rect x="([\d.]+)" y="([\d.]+)" width="(\d+)" height="(\d+)"[^>]*\/><text[^>]*>([^<]*)<\/text><\/g>/.exec(
      svg,
    );
  if (!m) return null;
  const [deg, cx, cy, , , w, h] = m.slice(1, 8).map(Number);
  return { poly: rotatedRect(cx, cy, w, h, deg), text: unesc(m[8]) };
}
const boxPoly = (b: Txt): [number, number][] => [
  [b.x0, b.y0],
  [b.x1, b.y0],
  [b.x1, b.y1],
  [b.x0, b.y1],
];

describe("v2 rework: story spacing with a side and the Polyglot ring", () => {
  const last = (svg: string, above: number) =>
    textBoxes(svg)
      .filter((t) => t.y < above)
      .sort((a, b) => b.y1 - a.y1)[0];
  const find = (svg: string, s: string) => textBoxes(svg).find((t) => t.s === s)!;
  const heroOf = (svg: string) => textBoxes(svg).find((t) => /^\$[\d,]+$/.test(t.s))!;

  const cases: [string, PersonaSpec][] = [
    ["side", { night: 0.6, streak: 28, cost: 2_000, paid: 800 }],
    ["side, no badge", { night: 0.6, streak: 28, cost: 2_000 }],
    ["polyglot", { agentTurns: [4_000, 3_000, 2_000, 1_000], cost: 2_000, paid: 800 }],
    ["polyglot + side + stamp", { agentTurns: [4_000, 3_000, 2_000, 1_000], night: 0.27, cacheShare: 0.98, cost: 2_000, paid: 800 }],
    ["polyglot + side, no badge", { agentTurns: [4_000, 3_000, 2_000, 1_000], night: 0.27, cost: 2_000 }],
  ];
  for (const [name, spec] of cases)
    test(`${name}: 32px under the sentence, over the hero, and the footer in the safe zone`, () => {
      const r = personaReport(spec);
      const svg = renderShareSvg(r, "story");
      const a12 = find(svg, "12a");
      const p12 = find(svg, "12p");
      expect(a12.y0 - last(svg, a12.y).y1).toBeGreaterThanOrEqual(32);
      expect(heroOf(svg).y0 - p12.y1).toBeGreaterThanOrEqual(32);
      const foot = find(svg, SHARE_RUN);
      expect(foot.y).toBeLessThanOrEqual(1660);
      const above = textBoxes(svg).filter((t) => t.y < foot.y - 1 && t.s !== SHARE_URL && t.y > 1200);
      for (const t of above) expect(foot.y0 - t.y1).toBeGreaterThanOrEqual(24);
    });

  test("a side moves the dial, hero and stats down 32px; the ring adds 20 to the dial and 32 to the hero", () => {
    const base = renderShareSvg(personaReport({ night: 0.6, streak: 5, cost: 2_000 }), "story");
    const side = renderShareSvg(personaReport({ night: 0.6, streak: 28, cost: 2_000 }), "story");
    expect(shareFacts(personaReport({ night: 0.6, streak: 28 })).side).toBe("Streak Keeper");
    expect(find(side, "12a").y - find(base, "12a").y).toBe(32);
    expect(heroOf(side).y - heroOf(base).y).toBe(32);
    const poly = renderShareSvg(personaReport({ agentTurns: [4_000, 3_000, 2_000, 1_000], cost: 2_000 }), "story");
    expect(heroOf(poly).y - heroOf(base).y).toBe(32);
  });
});

describe("v2 rework: stamp clearance on every size", () => {
  const POLY = [4_000, 3_000, 2_000, 1_000];
  const specs: PersonaSpec[] = [
    { night: 0.6, modelShare: 0.9 },
    { night: 0.6, streak: 28, modelShare: 0.9, cost: 2_000, paid: 800 },
    { night: 0.6, cacheShare: 0.98 },
    { night: 0.6, promptCount: 99_999 },
    { night: 0.6, bigDay: 12_000, cost: 20_000 },
    { night: 0.6, morning: 0.3, firstDate: "2026-01-02" },
    { agentTurns: POLY, cacheShare: 0.98 },
    { agentTurns: POLY, modelShare: 0.9 },
    { agentTurns: POLY, promptCount: 99_999, cost: 2_000, paid: 800 },
    { agentTurns: POLY, night: 0.27, cacheShare: 0.98, cost: 2_000, paid: 800 },
  ];
  for (const fmt of ["story", "wide", "square"] as const)
    test(`${fmt}: every stamp shows, 24px from the edges, clear of every text and the dial`, () => {
      const { width: W, height: H } = SHARE_FORMATS[fmt];
      const clear = fmt === "story" ? 32 : 16;
      for (const spec of specs) {
        const r = personaReport(spec);
        const svg = renderShareSvg(r, fmt);
        const st = stampOf(svg);
        expect({ spec, stamp: st?.text ?? null }).toEqual({ spec, stamp: pickStamp(r)?.text ?? null });
        if (!st) continue;
        for (const [x, y] of st.poly) {
          expect(Math.min(x, y, W - x, H - y)).toBeGreaterThanOrEqual(24);
        }
        const others = textBoxes(svg).filter((t) => t.s !== st.text);
        for (const t of others) expect({ s: t.s, gap: polyGap(st.poly, boxPoly(t)) >= clear }).toEqual({ s: t.s, gap: true });
        const disc = /<circle cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)"/.exec(svg);
        if (disc) {
          const [cx, cy, rr] = disc.slice(1).map(Number);
          const ring = svg.includes('<path d="M ') ? 16 + (fmt === "story" ? 5 : 4) : 0;
          expect(circleGap(st.poly, cx, cy, rr + ring)).toBeGreaterThanOrEqual(clear);
        }
        const stampFont = Number(/<g transform="rotate[\s\S]*?<text[^>]*font-size="(\d+)"/.exec(svg)![1]);
        expect(stampFont).toBeGreaterThanOrEqual(fmt === "wide" ? 22 : 24);
      }
    });
});

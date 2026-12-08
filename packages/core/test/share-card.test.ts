// Share cards (--share): pure SVG checks. Every report here is demoReport or a synthetic variant of it.
import { describe, expect, test } from "bun:test";
import {
  analyze,
  demoReport,
  emptyDataset,
  pickPersona,
  renderShareSvg,
  SHARE_FORMATS,
  SHARE_RUN,
  SHARE_URL,
  type ShareFormat,
  shareFacts,
  shareModelName,
  shareTextWidth,
  type WrappedReport,
} from "../src/index";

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
      agents: [base.agents[0]],
    });
    expect(steady.id).toBe("steady");
    expect(steady.line).not.toContain("year");
  });
});

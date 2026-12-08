// Dev helper: renders the share cards from synthetic data only (demoReport plus made-up variants) to docs/share/.
// Run: bun packages/cli/src/share/samples.ts [outDir]
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { demoReport, renderShareSvg, SHARE_FORMATS, type WrappedReport } from "@agentwrapped/core";
import { writeShareImages } from "../share";
import { svgToPng } from "./render";

const out = process.argv[2] ?? join(import.meta.dir, "..", "..", "..", "..", "docs", "share");
mkdirSync(out, { recursive: true });

// 1. The real path: demoReport through writeShareImages.
const demo = demoReport();
const res = await writeShareImages(demo, { dir: out, clipboard: false });
console.log(res.files.join("\n"));
console.log(res.caption);

// 2. Synthetic variants that exercise the optional fields and other archetypes.
const base = demoReport();
const variants: Record<string, WrappedReport> = {
  // A flat plan that paid for itself many times over, with an automated slice and a late-starting harness.
  arbitrageur: {
    ...base,
    plan: { id: "max-20x", label: "Max 20x", monthly: 200, months: 11, paid: 200 * 11, ratio: (base.totals.cost * 9) / (200 * 11) },
    totals: { ...base.totals, cost: base.totals.cost * 9 },
    automated: { turns: Math.round(base.totals.turns * 0.18), sessions: 40, tokens: 1e8, cost: 120 },
    repos: { count: 23, topShare: 0.4 },
    firstSession: { date: "2026-01-06", time: "09:12", agent: "claude", prompt: null },
  },
  // Cursor only: no dollars, no tokens, no hours.
  cursor: {
    ...base,
    agents: base.agents.map((a) => ({ ...a, turns: 0, tokens: 0, cost: 0, sessions: 0, prompts: 0, found: a.agent === "cursor" })),
    totals: {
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
    cursor: { conversations: 412, models: { "claude-sonnet-4-5": 300, "gpt-5": 112 } },
    cutList: [],
  },
  // Night owl with a weekend habit and a 3-line roast.
  night: {
    ...base,
    hours: base.hours.map((v, h) => (h >= 22 || h <= 2 ? v * 4 : v)),
    busiest: { ...base.busiest, hour: 23 },
    roast: ["Your busiest hour was 11 PM. Nothing good has ever been merged at 11 PM.", ...base.roast],
  },
};
for (const [name, r] of Object.entries(variants)) {
  for (const format of ["story", "wide", "square"] as const) {
    const { width, height } = SHARE_FORMATS[format];
    const file = join(out, `sample-${name}-${format}.png`);
    writeFileSync(file, await svgToPng(renderShareSvg(r, format), width, height));
    console.log(file);
  }
}

/**
 * Renders the sample cards to design/cards/samples/*.svg and *.png.
 * Every number is synthetic (core's demo year, reshaped per archetype). No real logs, no project names.
 *
 *   bun design/cards/render.ts
 *
 * PNGs come from a local headless Chromium (CHROME env var, or Playwright's cached headless shell).
 * The CLI can ship the same SVG and rasterise it however it likes (canvas in the --open page, resvg, etc.).
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { demoReport } from "../../packages/core/src/demo";
import type { WrappedReport } from "../../packages/core/src/report";
import { cardFontCss } from "./fonts";
import { pickPersona } from "./personas";
import { renderShareCard, SHARE_SIZES, type ShareSize } from "./share-card";

const base = demoReport(2026);
const clone = (): WrappedReport => structuredClone(base);
const rotate = (hours: number[], by: number) => hours.map((_, i) => hours[(i - by + 24) % 24]);
const plan = (label: string, monthly: number, months = 11) => ({
  id: label.toLowerCase().replace(/\W+/g, "-"),
  label,
  monthly,
  months,
  paid: monthly * months,
  ratio: 0,
});
const withCost = (r: WrappedReport, k: number) => {
  r.totals.cost *= k;
  for (const m of r.models) m.cost *= k;
  return r;
};

const samples: Record<string, WrappedReport> = {
  // The demo year as it is: a 7.5h longest session makes it The Marathoner.
  marathoner: (() => {
    const r = clone();
    r.plan = plan("Claude Max", 100);
    return r;
  })(),
  "night-shift": (() => {
    const r = withCost(clone(), 2.3);
    r.hours = rotate(r.hours, 7);
    r.busiest.hour = 23;
    r.plan = plan("Claude Max", 100);
    return r;
  })(),
  arbitrageur: (() => {
    const r = withCost(clone(), 4);
    r.plan = plan("Claude Pro", 20);
    return r;
  })(),
  conductor: (() => {
    const r = withCost(clone(), 3.1);
    r.automated = { turns: Math.round(r.totals.turns * 0.48), sessions: 210, tokens: 1e9, cost: r.totals.cost * 0.5 };
    r.agents.find((a) => a.agent === "gemini")!.turns = 900;
    r.agents.find((a) => a.agent === "opencode")!.turns = 400;
    r.plan = plan("Claude Max", 200);
    return r;
  })(),
  "early-commit": (() => {
    const r = clone();
    r.hours = rotate(r.hours, -9);
    r.busiest.hour = 7;
    r.longestSession = { ...r.longestSession!, activeHours: 3.2 };
    r.plan = plan("ChatGPT Plus", 20);
    r.totals.cost = 196;
    return r;
  })(),
  weekend: (() => {
    const r = clone();
    r.longestSession = { ...r.longestSession!, activeHours: 4.1 };
    r.weekdays = [900, 800, 850, 700, 1200, 6900, 6600];
    r.plan = null;
    return r;
  })(),
  steady: (() => {
    const r = clone();
    r.longestSession = { ...r.longestSession!, activeHours: 2.4 };
    r.plan = plan("Claude Max", 100);
    return r;
  })(),
};

const jobs: [string, ShareSize][] = [
  ...Object.keys(samples).map((k) => [k, "story"] as [string, ShareSize]),
  ["marathoner", "wide"],
  ["night-shift", "wide"],
  ["arbitrageur", "wide"],
  ["marathoner", "square"],
  ["conductor", "square"],
  ["early-commit", "square"],
];

function chrome(): string {
  if (process.env.CHROME) return process.env.CHROME;
  const dir = join(homedir(), "Library", "Caches", "ms-playwright");
  for (const d of existsSync(dir) ? readdirSync(dir).sort().reverse() : []) {
    if (!d.startsWith("chromium_headless_shell")) continue;
    const p = join(dir, d, "chrome-headless-shell-mac-arm64", "chrome-headless-shell");
    if (existsSync(p)) return p;
  }
  throw new Error("No headless Chromium found. Set CHROME=/path/to/chrome.");
}

const outDir = join(import.meta.dir, "samples");
mkdirSync(outDir, { recursive: true });
const fontCss = cardFontCss();
const bin = chrome();
for (const [name, size] of jobs) {
  const r = samples[name];
  const p = pickPersona(r);
  if (p.id !== name) console.warn(`! ${name} picked ${p.id}`);
  // Launch command per the release plan (npm). Core's RUN still says bunx; see SPEC.md.
  const svg = renderShareCard(r, { size, fontCss, run: "npx agent-wrapped" });
  const { width, height } = SHARE_SIZES[size];
  const file = join(outDir, `${size}-${name}`);
  writeFileSync(`${file}.svg`, svg);
  // A bare HTML shell: zero margin, the SVG at 1:1.
  writeFileSync(`${file}.html`, `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:#000}</style>${svg}`);
  execFileSync(
    bin,
    [
      "--headless",
      "--disable-gpu",
      "--hide-scrollbars",
      "--force-device-scale-factor=1",
      `--window-size=${width},${height}`,
      "--virtual-time-budget=3000",
      `--screenshot=${file}.png`,
      `file://${file}.html`,
    ],
    { stdio: "ignore" },
  );
  unlinkSync(`${file}.html`);
  console.log(`${size.padEnd(6)} ${name.padEnd(13)} ${p.name}`);
}

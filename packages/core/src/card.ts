import { compact, hourLabel, usd, WEEKDAYS } from "./format";
import type { WrappedReport } from "./report";

export type CardSize = "portrait" | "landscape";
export const CARD_SIZES: Record<CardSize, { width: number; height: number }> = {
  portrait: { width: 1080, height: 1350 },
  landscape: { width: 1200, height: 630 },
};

/** Biggest font size at which a short numeric string fits maxWidth (Bricolage 800 digits run about 0.58em). */
const fit = (s: string, maxWidth: number, max: number) => Math.min(max, Math.floor(maxWidth / (s.length * 0.58)));

export const CARD_THEME = {
  // design/DESIGN.md agentwrapped preset: dark-first, hot raspberry, Bricolage Grotesque + Geist Mono.
  // OKLCH roles converted to hex for SVG/canvas: bg 0.2/0.01/10, ink 0.96/0.008/10, muted 0.74/0.014/10, accent 0.7/0.2/10.
  bg: "#1a1415",
  panel: "#221b1c",
  ink: "#f7f0f0",
  muted: "#b3a7a9",
  hair: "#393031",
  accent: "#ff5c82",
  sans: "'Bricolage Grotesque Variable', 'Bricolage Grotesque', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif",
  mono: "'Geist Mono Variable', 'Geist Mono', ui-monospace, 'SF Mono', Menlo, monospace",
};

const AGENT_NAMES: Record<string, string> = { claude: "Claude Code", codex: "Codex", cursor: "Cursor" };

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Greedy word wrap by an estimated average glyph width. */
export function wrap(text: string, fontSize: number, maxWidth: number, maxLines: number, glyph = 0.5): string[] {
  const perLine = Math.max(8, Math.floor(maxWidth / (fontSize * glyph)));
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (next.length > perLine && cur) {
      lines.push(cur);
      cur = w;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = `${kept[maxLines - 1].replace(/[\s.,;:]+$/, "").slice(0, perLine - 1)}…`;
    return kept;
  }
  return lines;
}

/** The facts a card shows, in display form. Shared by the SVG, the terminal and the web page. */
export function cardFacts(r: WrappedReport) {
  const agents = r.agents
    .filter((a) => a.turns > 0 || (a.agent === "cursor" && (r.cursor?.conversations ?? 0) > 0))
    .map((a) => AGENT_NAMES[a.agent] ?? a.agent);
  const top = r.models[0];
  const ls = r.longestSession;
  const h = r.busiest.hour;
  return {
    title: `Agent Wrapped${r.year ? ` ${r.year}` : ""}`,
    agents: agents.length ? agents.join(" + ") : "No agents found",
    cost: usd(r.totals.cost),
    subline: [
      `${compact(r.totals.tokens.total)} tokens`,
      `${compact(r.totals.turns)} turns`,
      `${compact(r.totals.sessions)} sessions`,
      `${r.totals.activeDays} days`,
    ].join("  ·  "),
    roast: r.roast[0] ?? "",
    stats: [
      {
        label: "Busiest hour",
        value: h === null ? "n/a" : hourLabel(h),
        sub: r.busiest.weekday === null ? "" : `${WEEKDAYS[r.busiest.weekday]}s are busiest`,
      },
      {
        label: "Longest session",
        value: ls ? `${ls.activeHours >= 10 ? Math.round(ls.activeHours) : ls.activeHours.toFixed(1)}h` : "n/a",
        sub: ls ? `${AGENT_NAMES[ls.agent]}, ${compact(ls.turns)} turns` : "",
      },
      {
        label: "Streak",
        value: `${r.streak.days} ${r.streak.days === 1 ? "day" : "days"}`,
        sub: r.streak.from ? `${shortDate(r.streak.from)} to ${shortDate(r.streak.to!)}` : "",
      },
      {
        label: "Top model",
        value: top ? top.model.replace(/^claude-/, "") : "n/a",
        sub: top ? `${usd(top.cost)}, ${Math.round(top.turnShare * 100)}% of turns` : "",
      },
    ],
    cuts: r.cutList.filter((c) => c.measurable && (c.dollars ?? 0) > 0).map((c) => ({ title: c.title, dollars: usd(c.dollars!) })),
    hours: r.hours,
  };
}

function shortDate(d: string): string {
  const [, m, day] = d.split("-").map(Number);
  return `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m - 1]} ${day}`;
}

export interface CardOptions {
  size?: CardSize;
  /** Extra CSS inside the SVG, e.g. @font-face rules with data URLs so a PNG export keeps the fonts. */
  fontCss?: string;
}

/** A self-contained SVG share card. Pure string work: runs in Node, Bun and the browser. */
export function renderCardSvg(r: WrappedReport, opts: CardOptions = {}): string {
  const size = opts.size ?? "portrait";
  const { width: W, height: H } = CARD_SIZES[size];
  const f = cardFacts(r);
  const t = CARD_THEME;
  const out: string[] = [];
  const text = (
    x: number,
    y: number,
    s: string,
    a: {
      size: number;
      font?: "sans" | "mono";
      weight?: number;
      fill?: string;
      anchor?: "start" | "end" | "middle";
      spacing?: number;
      upper?: boolean;
    },
  ) =>
    out.push(
      `<text x="${x}" y="${y}" font-family="${a.font === "mono" ? t.mono : t.sans}" font-size="${a.size}" font-weight="${a.weight ?? 400}" fill="${a.fill ?? t.ink}"${a.anchor ? ` text-anchor="${a.anchor}"` : ""}${a.spacing ? ` letter-spacing="${a.spacing}"` : ""}>${esc(a.upper ? s.toUpperCase() : s)}</text>`,
    );
  const line = (x1: number, y1: number, x2: number, y2: number) =>
    out.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${t.hair}" stroke-width="2"/>`);
  const label = (x: number, y: number, s: string, sz: number, anchor?: "end") =>
    text(x, y, s, { size: sz, font: "mono", fill: t.muted, upper: true, spacing: 1.5, anchor });
  const hourBars = (x: number, y: number, w: number, h: number) => {
    const max = Math.max(1, ...f.hours);
    const gap = 6,
      bw = (w - gap * 23) / 24;
    const busiest = f.hours.indexOf(Math.max(...f.hours));
    f.hours.forEach((v, i) => {
      const bh = Math.max(4, (v / max) * h);
      out.push(
        `<rect x="${(x + i * (bw + gap)).toFixed(1)}" y="${(y + h - bh).toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="3" fill="${i === busiest && v > 0 ? t.accent : t.hair}"/>`,
      );
    });
  };

  if (size === "portrait") {
    const P = 80;
    text(P, 118, f.title, { size: 28, font: "mono", weight: 600, upper: true, spacing: 2 });
    label(W - P, 118, f.agents, 22, "end");
    line(P, 150, W - P, 150);
    label(P, 200, "Estimated spend at API prices", 22);
    text(P - 8, 420, f.cost, { size: fit(f.cost, W - 2 * P, 260), weight: 800, spacing: -8 });
    text(P, 474, f.subline, { size: 28, fill: t.muted });
    const roast = wrap(f.roast, 44, W - 2 * P - 44, 3, 0.5);
    text(P - 4, 590, "\u201c", { size: 96, weight: 800, fill: t.accent });
    roast.forEach((l, i) => text(P + 44, 572 + i * 56, l, { size: 44, weight: 600, fill: t.ink }));
    const gy = 744,
      colW = (W - 2 * P) / 2;
    f.stats.forEach((s, i) => {
      const x = P + (i % 2) * colW,
        y = gy + Math.floor(i / 2) * 128;
      label(x, y, s.label, 20);
      text(x, y + 52, s.value.length > 16 ? `${s.value.slice(0, 15)}…` : s.value, { size: s.value.length > 11 ? 38 : 46, weight: 700 });
      text(x, y + 86, s.sub, { size: 24, fill: t.muted });
    });
    label(P, 1008, "When you work", 20);
    label(W - P, 1008, "midnight to 11 PM", 20, "end");
    hourBars(P, 1024, W - 2 * P, 60);
    line(P, 1112, W - P, 1112);
    label(P, 1156, "The cut list", 20);
    const cuts = f.cuts.slice(0, 3);
    if (!cuts.length) text(P, 1206, "Nothing worth cutting. Suspicious.", { size: 30, fill: t.muted });
    cuts.forEach((c, i) => {
      const y = 1156;
      const x = P + i * ((W - 2 * P) / 3);
      text(x, y + 50, c.dollars, { size: 38, font: "mono", weight: 700, fill: t.accent });
      text(x, y + 86, c.title, { size: 24, fill: t.muted });
    });
    label(P, H - 52, "bunx agentwrapped", 20);
    label(W - P, H - 52, "made offline. nothing left this machine", 20, "end");
  } else {
    const P = 60;
    text(P, 84, f.title, { size: 24, font: "mono", weight: 600, upper: true, spacing: 2 });
    label(W - P, 84, f.agents, 18, "end");
    line(P, 110, W - P, 110);
    label(P, 160, "Estimated spend at API prices", 18);
    text(P - 5, 290, f.cost, { size: fit(f.cost, 600, 156), weight: 800, spacing: -5 });
    text(P, 330, f.subline, { size: 21, fill: t.muted });
    const roast = wrap(f.roast, 30, 560, 4, 0.5);
    text(P - 3, 418, "\u201c", { size: 64, weight: 800, fill: t.accent });
    roast.forEach((l, i) => text(P + 30, 400 + i * 40, l, { size: 30, weight: 600 }));
    const rx = 720;
    label(rx, 166, "The cut list", 18);
    const cuts = f.cuts.slice(0, 4);
    if (!cuts.length) text(rx, 210, "Nothing worth cutting.", { size: 24, fill: t.muted });
    cuts.forEach((c, i) => {
      const y = 214 + i * 62;
      text(rx, y, c.title, { size: 24, fill: t.ink });
      text(W - P, y, c.dollars, { size: 26, font: "mono", weight: 700, fill: t.accent, anchor: "end" });
      if (i < cuts.length - 1) line(rx, y + 24, W - P, y + 24);
    });
    label(rx, 488, "When you work", 16);
    hourBars(rx, 502, W - P - rx, 44);
    label(P, H - 36, "bunx agentwrapped", 16);
    label(W - P, H - 36, "nothing left this machine", 16, "end");
  }

  const style = opts.fontCss ? `<style>${opts.fontCss}</style>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(`${f.title}: ${f.cost} estimated. ${f.roast}`)}">${style}<rect width="${W}" height="${H}" fill="${t.bg}"/>${out.join("")}</svg>`;
}

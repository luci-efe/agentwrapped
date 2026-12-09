import { compact, hourLabel, plural, usd, WEEKDAYS } from "./format";
import { RUN } from "./name";
import type { WrappedReport } from "./report";
import type { Agent } from "./types";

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

export const AGENT_LABEL: Record<Agent, string> = {
  claude: "Claude Code",
  codex: "Codex",
  cursor: "Cursor",
  gemini: "Gemini CLI",
  opencode: "OpenCode",
  grok: "Grok CLI",
  pi: "pi",
  omp: "oh-my-pi",
};

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Greedy word wrap by an estimated average glyph width. */
export function wrap(text: string, fontSize: number, maxWidth: number, maxLines: number, glyph = 0.5): string[] {
  const perLine = Math.max(8, Math.floor(maxWidth / (fontSize * glyph)));
  const words = text.split(/[ \t\n]+/).filter(Boolean);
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
    .map((a) => AGENT_LABEL[a.agent] ?? a.agent);
  const top = r.models[0];
  const ls = r.longestSession;
  const h = r.busiest.hour;
  return {
    title: `Agent Wrapped${r.year ? ` ${r.year}` : ""}`,
    agents: agents.length ? agents.join(" + ") : "No agents found",
    cost: usd(r.totals.cost),
    subline: [
      `${compact(r.totals.tokens.total)} tokens`,
      `${compact(r.totals.turns)} ${plural(r.totals.turns, "turn")}`,
      `${compact(r.totals.sessions)} ${plural(r.totals.sessions, "session")}`,
      `${r.totals.activeDays} ${plural(r.totals.activeDays, "day")}`,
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
        sub: ls ? `${AGENT_LABEL[ls.agent]}, ${compact(ls.turns)} ${plural(ls.turns, "turn")}` : "",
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
      tabular?: boolean;
    },
  ) =>
    out.push(
      `<text x="${x}" y="${y}" font-family="${a.font === "mono" ? t.mono : t.sans}" font-size="${a.size}" font-weight="${a.weight ?? 400}" fill="${a.fill ?? t.ink}"${a.anchor ? ` text-anchor="${a.anchor}"` : ""}${a.spacing ? ` letter-spacing="${a.spacing}"` : ""}${a.tabular ? ` style="font-variant-numeric:tabular-nums"` : ""}>${esc(a.upper ? s.toUpperCase() : s)}</text>`,
    );
  const line = (x1: number, y1: number, x2: number, y2: number) =>
    out.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${t.hair}" stroke-width="2"/>`);
  // design/DESIGN.md: labels are sans 600, sentence case, muted. Mono is for the command only.
  const label = (x: number, y: number, s: string, sz: number, anchor?: "end") =>
    text(x, y, s, { size: sz, weight: 600, fill: t.muted, anchor });
  // Shrink to fit a column, but never below the card's text floor; cut with an ellipsis past that.
  const fitText = (s: string, maxWidth: number, max: number, min: number, glyph = 0.52) => {
    const size = Math.max(min, Math.min(max, Math.floor(maxWidth / (s.length * glyph))));
    const chars = Math.floor(maxWidth / (size * glyph));
    return { size, s: s.length > chars ? `${s.slice(0, chars - 1).trimEnd()}…` : s };
  };
  // Flat accent disc at low opacity. Worst case, muted text over it stays near 6:1 (ink near 13:1).
  const disc = (cx: number, cy: number, r: number) =>
    out.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${t.accent}" fill-opacity="0.18"/>`);
  const roastText = f.roast.replace(/(\d) (?=\S)/g, "$1\u00a0");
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
    // Layout from the design review (QW Diseño, 2026-12-08): one number, one roast line, three facts.
    const P = 80;
    // Identity mark: one flat accent disc off the top-right corner, behind the number. No gradients.
    disc(W - 40, 40, 440);
    text(P, 120, f.title, { size: 30, weight: 700 });
    label(W - P, 120, f.agents, 26, "end");
    line(P, 156, W - P, 156);
    label(P, 236, "Estimated spend at API prices", 26);
    // Baseline 456 keeps the comma's descender (~0.2em) clear of the sub-line at 556.
    text(P - 8, 456, f.cost, { size: fit(f.cost, W - 2 * P, 260), weight: 800, spacing: -9, tabular: true });
    text(P, 556, f.subline, { size: 32, fill: t.muted });
    const roast = wrap(roastText, 52, W - 2 * P, 4, 0.54);
    // The quote mark hangs in the margin: its right edge stops short of the text column.
    text(P - 10, 686, "\u201c", { size: 96, weight: 800, fill: t.accent, anchor: "end" });
    roast.forEach((l, i) => text(P, 660 + i * 62, l, { size: 52, weight: 600 }));
    hourBars(P, 880, W - 2 * P, 64);
    const stats = ["Busiest hour", "Streak", "Top model"].map((n) => f.stats.find((x) => x.label === n)).filter((x) => x !== undefined);
    const colW = (W - 2 * P) / 3;
    stats.forEach((st, i) => {
      const x = P + i * colW;
      label(x, 996, st.label, 26);
      const v = fitText(st.value, colW - 24, 48, 32, 0.56);
      text(x, 1046, v.s, { size: v.size, weight: 700 });
    });
    line(P, 1086, W - P, 1086);
    // Only the biggest cut: one line a feed reader can take in.
    label(P, 1134, "Biggest cut", 26);
    const cut = f.cuts[0];
    if (!cut) text(P, 1194, "Nothing worth cutting. Suspicious.", { size: 32, fill: t.muted });
    else {
      text(P, 1196, cut.dollars, { size: 52, weight: 800, tabular: true });
      // Bricolage 800 digits run about 0.6em; leave a 28px gap before the title.
      const tx = P + Math.ceil(cut.dollars.length * 52 * 0.6) + 28;
      const ti = fitText(cut.title, W - P - tx, 28, 26);
      text(tx, 1196, ti.s, { size: ti.size, fill: t.muted });
    }
    // Footer baseline 1276 leaves 74px under the text.
    text(P, 1276, RUN, { size: 24, font: "mono", fill: t.muted });
    label(W - P, 1276, "Made offline. Nothing left this machine.", 24, "end");
  } else {
    const P = 60;
    disc(W - 20, 20, 300);
    text(P, 84, f.title, { size: 30, weight: 700 });
    label(W - P, 84, f.agents, 22, "end");
    line(P, 112, W - P, 112);
    label(P, 162, "Estimated spend at API prices", 22);
    text(P - 5, 284, f.cost, { size: fit(f.cost, 600, 156), weight: 800, spacing: -5, tabular: true });
    text(P, 342, f.subline, { size: 22, fill: t.muted });
    const roast = wrap(roastText, 30, 580, 4, 0.5);
    text(P - 6, 434, "\u201c", { size: 60, weight: 800, fill: t.accent, anchor: "end" });
    roast.forEach((l, i) => text(P, 414 + i * 40, l, { size: 30, weight: 600 }));
    const rx = 720;
    label(rx, 162, "The cut list", 22);
    const cuts = f.cuts.slice(0, 4);
    if (!cuts.length) text(rx, 210, "Nothing worth cutting.", { size: 24, fill: t.muted });
    cuts.forEach((c, i) => {
      const y = 214 + i * 62;
      const ti = fitText(c.title, W - P - rx - 130, 24, 22);
      text(rx, y, ti.s, { size: ti.size });
      text(W - P, y, c.dollars, { size: 28, weight: 800, anchor: "end", tabular: true });
      if (i < cuts.length - 1) line(rx, y + 24, W - P, y + 24);
    });
    label(rx, 486, "When you work", 22);
    hourBars(rx, 502, W - P - rx, 44);
    text(P, H - 36, RUN, { size: 22, font: "mono", fill: t.muted });
    label(W - P, H - 36, "Nothing left this machine.", 22, "end");
  }

  const style = opts.fontCss ? `<style>${opts.fontCss}</style>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(`${f.title}: ${f.cost} estimated. ${f.roast}`)}">${style}<rect width="${W}" height="${H}" fill="${t.bg}"/>${out.join("")}</svg>`;
}

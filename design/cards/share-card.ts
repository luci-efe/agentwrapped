/**
 * Share cards in three sizes: story 1080x1920, wide 1200x675, square 1080x1080.
 * Pure string work (runs in Node, Bun and the browser), self-contained SVG, no network.
 * Pass fontCss with the bundled @font-face rules so a PNG keeps the type (see fonts.ts).
 * Spec and rationale: design/cards/SPEC.md.
 */
import { compact, hourLabel, usd } from "../../packages/core/src/format";
import { RUN } from "../../packages/core/src/name";
import type { WrappedReport } from "../../packages/core/src/report";
import type { Agent } from "../../packages/core/src/types";
import { type CardTheme, type Persona, pickPersona, THEMES } from "./personas";

export type ShareSize = "story" | "wide" | "square";
export const SHARE_SIZES: Record<ShareSize, { width: number; height: number }> = {
  story: { width: 1080, height: 1920 },
  wide: { width: 1200, height: 675 },
  square: { width: 1080, height: 1080 },
};

export interface ShareOptions {
  size?: ShareSize;
  fontCss?: string;
  /** Override the picked archetype (tests, previews). */
  persona?: Persona;
  /** The run command printed in the footer. Defaults to core's RUN. */
  run?: string;
}

const SANS = "'Bricolage Grotesque', 'Bricolage Grotesque Variable', ui-sans-serif, system-ui, sans-serif";
const MONO = "'Geist Mono', 'Geist Mono Variable', ui-monospace, Menlo, monospace";

const AGENT_LABEL: Record<Agent, string> = {
  claude: "Claude Code",
  codex: "Codex",
  cursor: "Cursor",
  gemini: "Gemini CLI",
  opencode: "OpenCode",
  grok: "Grok CLI",
  pi: "pi",
  omp: "oh-my-pi",
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** claude-opus-4-5 -> Opus 4.5, gpt-5-codex -> GPT-5 Codex. Display only. */
export function modelName(m: string): string {
  const s = m.replace(/^claude-/, "").replace(/-\d{8}$/, "");
  const parts = s.split("-");
  if (parts[0] === "gpt")
    return `GPT-${parts
      .slice(1)
      .map((p, i) => (i === 0 ? p : p[0].toUpperCase() + p.slice(1)))
      .join(" ")}`;
  const name = parts[0][0].toUpperCase() + parts[0].slice(1);
  const ver = parts
    .slice(1)
    .filter((p) => /^\d+$/.test(p))
    .join(".");
  return ver ? `${name} ${ver}` : name;
}

/** Greedy wrap by an average glyph width (em). */
function wrap(text: string, size: number, maxWidth: number, maxLines: number, glyph = 0.5): string[] {
  const per = Math.max(8, Math.floor(maxWidth / (size * glyph)));
  const lines: string[] = [];
  let cur = "";
  for (const w of text.split(/\s+/).filter(Boolean)) {
    const next = cur ? `${cur} ${w}` : w;
    if (next.length > per && cur) {
      lines.push(cur);
      cur = w;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = `${kept[maxLines - 1].replace(/[\s.,;:]+$/, "")}…`;
    return kept;
  }
  return lines;
}

/** Everything a card shows, as display strings. Shared by all three sizes. */
export function shareFacts(r: WrappedReport, persona = pickPersona(r)) {
  const ratio = r.plan && r.plan.paid > 0 ? r.totals.cost / r.plan.paid : null;
  const agents = r.agents.filter((a) => a.turns > 0).map((a) => AGENT_LABEL[a.agent]);
  const top = r.models[0];
  const badge =
    r.plan && ratio !== null
      ? ratio >= 1.5
        ? `${ratio >= 10 ? Math.round(ratio) : ratio.toFixed(1)}× what you paid`
        : ratio >= 1
          ? "Plan paid for itself"
          : `Paid ${usd(r.plan.paid)} flat`
      : `${compact(r.totals.tokens.total)} tokens`;
  return {
    persona,
    year: r.year ? String(r.year) : "All time",
    agents: agents.length > 2 ? `${agents.length} agents` : agents.join(" + ") || "No agents found",
    cost: usd(r.totals.cost),
    costLabel: "Your tokens, at API prices",
    badge,
    peak: r.busiest.hour === null ? "n/a" : hourLabel(r.busiest.hour),
    hours: r.hours,
    stats: [
      { label: "Turns", value: compact(r.totals.turns) },
      { label: "Top model", value: top ? modelName(top.model) : "n/a" },
      { label: "Streak", value: `${r.streak.days} ${r.streak.days === 1 ? "day" : "days"}` },
    ],
  };
}

export function renderShareCard(r: WrappedReport, opts: ShareOptions = {}): string {
  const size = opts.size ?? "story";
  const { width: W, height: H } = SHARE_SIZES[size];
  const f = shareFacts(r, opts.persona);
  const t: CardTheme = THEMES[f.persona.theme];
  const run = opts.run ?? RUN;
  const out: string[] = [];

  type TextOpts = {
    size: number;
    weight?: number;
    fill?: string;
    anchor?: "start" | "middle" | "end";
    font?: "sans" | "mono";
    /** font-stretch percent: 75 is the condensed display cut, 100 the text cut. */
    stretch?: number;
    spacing?: number;
    tabular?: boolean;
  };
  const text = (x: number, y: number, s: string, a: TextOpts) => {
    const style = [`font-stretch:${a.stretch ?? 100}%`, a.tabular ? "font-variant-numeric:tabular-nums" : ""].filter(Boolean).join(";");
    out.push(
      `<text x="${x}" y="${y}" font-family="${a.font === "mono" ? MONO : SANS}" font-size="${a.size}" font-weight="${a.weight ?? 400}" fill="${a.fill ?? t.ink}"${a.anchor ? ` text-anchor="${a.anchor}"` : ""}${a.spacing ? ` letter-spacing="${a.spacing}"` : ""} style="${style}">${esc(s)}</text>`,
    );
  };

  // Condensed 800 runs about 0.43em a glyph; text cut 700 about 0.53em.
  const fitSize = (s: string, maxW: number, max: number, glyph = 0.43) => Math.min(max, Math.floor(maxW / (s.length * glyph)));

  /** The archetype: "The" as a kicker, then the name in the condensed cut, one word per line. */
  const archetype = (x: number, y: number, maxW: number, max: number) => {
    const words = f.persona.name.replace(/^The\s+/, "").split(" ");
    const kicker = Math.round(max * 0.34);
    text(x + 4, y, "The", { size: kicker, weight: 700, fill: t.pop, stretch: 100 });
    const s = Math.min(...words.map((w) => fitSize(w, maxW, max)));
    let yy = y + kicker * 0.2;
    for (const w of words) {
      yy += s * 0.86;
      text(x - s * 0.03, yy, w, { size: s, weight: 800, stretch: 75, spacing: -s * 0.01 });
    }
    return yy;
  };

  /** "Your clock": 24 spokes, midnight at the top, clockwise; the busiest hour in pop. */
  const clock = (cx: number, cy: number, rIn: number, rOut: number) => {
    const max = Math.max(1, ...f.hours);
    const busiest = f.hours.indexOf(max);
    const sw = Math.max(6, ((2 * Math.PI * rIn) / 24) * 0.62);
    out.push(`<circle cx="${cx}" cy="${cy}" r="${(rOut + sw * 1.4).toFixed(1)}" fill="none" stroke="${t.shape}" stroke-width="2"/>`);
    f.hours.forEach((v, i) => {
      const a = (i / 24) * Math.PI * 2 - Math.PI / 2;
      const len = rIn + (rOut - rIn) * Math.max(0.05, v / max);
      const p = (r: number) => [(cx + Math.cos(a) * r).toFixed(1), (cy + Math.sin(a) * r).toFixed(1)];
      const [x1, y1] = p(rIn);
      const [x2, y2] = p(len);
      out.push(
        `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${i === busiest && v > 0 ? t.pop : t.shape}" stroke-width="${sw.toFixed(1)}" stroke-linecap="round"/>`,
      );
    });
    // Quarter marks inside the ring.
    const q = Math.max(18, Math.round(rIn * 0.17));
    const mark = (s: string, dx: number, dy: number, anchor: "start" | "middle" | "end") =>
      text(cx + dx, cy + dy, s, { size: q, weight: 600, fill: t.muted, anchor });
    if (rIn >= 80) {
      mark("12a", 0, -rIn + q * 1.6, "middle");
      mark("12p", 0, rIn - q * 0.8, "middle");
    }
    // The peak hour, set in the middle.
    const big = Math.round(rIn * 0.46);
    text(cx, cy + big * 0.22, f.peak, { size: big, weight: 800, anchor: "middle", stretch: 75 });
    text(cx, cy + big * 0.22 + q * 1.5, "peak hour", { size: q, weight: 600, fill: t.muted, anchor: "middle" });
  };

  /** Tilted sticker. Width from the text; returns nothing, draws in place. */
  const badge = (x: number, y: number, s: string, sz: number, tilt = -4) => {
    const w = Math.round(s.length * sz * 0.5 + sz * 1.4);
    const h = Math.round(sz * 1.9);
    out.push(
      `<g transform="rotate(${tilt} ${x} ${y})"><rect x="${x}" y="${y - h / 2}" width="${w}" height="${h}" rx="${h / 2}" fill="${t.pop}"/>`,
    );
    text(x + w / 2, y + sz * 0.36, s, { size: sz, weight: 700, fill: t.onPop, anchor: "middle" });
    out.push("</g>");
  };

  const header = (P: number, y: number, sz: number) => {
    out.push(
      `<text x="${P}" y="${y}" font-family="${SANS}" font-size="${sz}" font-weight="700" fill="${t.ink}">Agent Wrapped <tspan fill="${t.pop}">${esc(f.year)}</tspan></text>`,
    );
    text(W - P, y, f.agents, { size: Math.round(sz * 0.82), weight: 600, fill: t.muted, anchor: "end" });
  };

  const footer = (P: number, y: number, sz: number, right = "Made offline. Nothing left this machine.") => {
    const w = Math.round(run.length * sz * 0.6 + sz * 1.6);
    const h = Math.round(sz * 2.1);
    out.push(
      `<rect x="${P}" y="${y - h * 0.68}" width="${w}" height="${h}" rx="${h / 2}" fill="none" stroke="${t.shape}" stroke-width="2"/>`,
    );
    text(P + sz * 0.8, y, run, { size: sz, font: "mono", fill: t.ink });
    if (right) text(W - P, y, right, { size: Math.round(sz * 0.92), weight: 600, fill: t.muted, anchor: "end" });
  };

  if (size === "story") {
    const P = 84;
    header(P, 128, 34);
    text(P, 252, `Your ${f.year} archetype`, { size: 34, weight: 600, fill: t.muted });
    const end = archetype(P, 344, W - 2 * P, 220);
    const tag = wrap(f.persona.line, 44, W - 2 * P, 2, 0.5);
    tag.forEach((l, i) => text(P, end + 84 + i * 56, l, { size: 44, weight: 500 }));
    const top = end + 60 + tag.length * 56;
    // Clock fills what is left above the number block.
    const numTop = 1410;
    const rOut = Math.min(300, (numTop - top - 24) / 2 - 22);
    clock(W / 2, top + (numTop - top) / 2 - 6, rOut * 0.44, rOut);
    text(P, numTop + 52, f.costLabel, { size: 34, weight: 600, fill: t.muted });
    const cs = fitSize(f.cost, 560, 190, 0.5);
    text(P - 6, numTop + 52 + cs * 0.92, f.cost, { size: cs, weight: 800, stretch: 75, tabular: true });
    badge(P + Math.round(f.cost.length * cs * 0.41) + 24, numTop + 52 + cs * 0.55, f.badge, 32, -5);
    const rowY = 1754;
    out.push(`<line x1="${P}" y1="${rowY - 64}" x2="${W - P}" y2="${rowY - 64}" stroke="${t.shape}" stroke-width="2"/>`);
    const col = (W - 2 * P) / 3;
    f.stats.forEach((st, i) => {
      text(P + i * col, rowY - 12, st.label, { size: 28, weight: 600, fill: t.muted });
      text(P + i * col, rowY + 44, st.value, { size: fitSize(st.value, col - 24, 52, 0.55), weight: 700 });
    });
    footer(P, 1872, 28, "Made offline");
  } else if (size === "square") {
    const P = 72;
    header(P, 104, 30);
    const end = archetype(P, 216, W - 2 * P, 170);
    const tag = wrap(f.persona.line, 34, W - 2 * P, 2, 0.5);
    tag.forEach((l, i) => text(P, end + 66 + i * 44, l, { size: 34, weight: 500 }));
    const top = end + 66 + tag.length * 44;
    const rOut = Math.max(170, Math.min(210, (980 - top) / 2 - 20));
    clock(W - P - rOut - 14, top + (980 - top) / 2 + 6, rOut * 0.44, rOut);
    text(P, 820, f.costLabel, { size: 26, weight: 600, fill: t.muted });
    const cs = fitSize(f.cost, 440, 140, 0.5);
    text(P - 4, 820 + cs * 0.9, f.cost, { size: cs, weight: 800, stretch: 75, tabular: true });
    badge(P + 4, 820 - 92, f.badge, 26, -4);
    footer(P, 1028, 24, "");
  } else {
    const P = 64;
    header(P, 80, 26);
    const end = archetype(P, 170, 600, 124);
    const tag = wrap(f.persona.line, 26, 600, 2, 0.5);
    tag.forEach((l, i) => text(P, end + 48 + i * 34, l, { size: 26, weight: 500 }));
    clock(930, 360, 98, 222);
    text(P, 548, f.costLabel, { size: 22, weight: 600, fill: t.muted });
    const cs = fitSize(f.cost, 330, 96, 0.5);
    text(P - 3, 548 + cs * 0.92, f.cost, { size: cs, weight: 800, stretch: 75, tabular: true });
    badge(P + Math.round(f.cost.length * cs * 0.41) + 20, 548 + cs * 0.52, f.badge, 22, -5);
    text(W - P, H - 34, run, { size: 22, font: "mono", fill: t.muted, anchor: "end" });
  }

  const style = opts.fontCss ? `<style>${opts.fontCss}</style>` : "";
  const label = `Agent Wrapped ${f.year}: ${f.persona.name}. ${f.persona.line} ${f.cost} at API prices, ${f.badge}. Peak hour ${f.peak}.`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${style}<rect width="${W}" height="${H}" fill="${t.bg}"/>${out.join("")}</svg>`;
}

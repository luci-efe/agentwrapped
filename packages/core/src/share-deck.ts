/**
 * Additional detail share cards in all three social aspect ratios (story 1080x1920, wide 1200x675, square 1080x1080):
 * - stack:      top agents and top models breakdown
 * - rhythm:     24-hour radial dial, weekday bar chart, streak & longest session
 * - cutlist:    total cuttable dollars and top concrete savings
 * - highlights: tokens, most-used prompt (unless redacted), and roast lines
 *
 * Pure string SVG work, sharing the exact themes, fonts, and measurement metrics as share-card.ts.
 */
import { AGENT_LABEL, esc } from "./card";
import { plural } from "./format";
import type { WrappedReport } from "./report";
import {
  fitSize,
  SHARE_FORMATS,
  SHARE_MONO,
  SHARE_RUN,
  SHARE_SANS,
  SHARE_THEMES,
  SHARE_URL,
  type ShareFormat,
  type ShareSvgOptions,
  type ShareTheme,
  type ShareWeight,
  shareCount,
  shareDate,
  shareDollars,
  shareHour,
  shareModelName,
  shareTextWidth,
  WEEKDAY_NAMES,
  wrapBalanced,
  wrapLines,
} from "./share-card";

export type DeckCardKind = "stack" | "rhythm" | "cutlist" | "highlights";

export const DECK_CARDS: readonly DeckCardKind[] = ["stack", "rhythm", "cutlist", "highlights"] as const;

export const DECK_SIZE = SHARE_FORMATS.story;

const SHORT_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const num = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
const ok = (n: number | null | undefined): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

function makeSvg(W: number, H: number, t: ShareTheme, aria: string, body: string[]): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(aria)}"><rect width="${W}" height="${H}" fill="${t.bg}"/>${body.join("")}</svg>`;
}

function makeText(out: string[]) {
  return (
    x: number,
    y: number,
    s: string,
    a: { size: number; weight: ShareWeight; fill: string; anchor?: "start" | "middle" | "end"; mono?: boolean; spacing?: number },
  ) =>
    out.push(
      `<text x="${num(x)}" y="${num(y)}" font-family="${a.mono ? SHARE_MONO : SHARE_SANS}" font-size="${a.size}" font-weight="${a.weight}" fill="${a.fill}"${a.anchor && a.anchor !== "start" ? ` text-anchor="${a.anchor}"` : ""}${a.spacing ? ` letter-spacing="${num(a.spacing)}"` : ""}>${esc(s)}</text>`,
    );
}

function drawFooter(out: string[], W: number, H: number, P: number, t: ShareTheme, compact = false) {
  const text = makeText(out);
  const lineY = compact ? H - 64 : H - 152;
  const textY = compact ? H - 28 : H - 92;
  out.push(`<line x1="${P}" y1="${lineY}" x2="${W - P}" y2="${lineY}" stroke="${t.muted}" stroke-opacity="0.25" stroke-width="2"/>`);
  text(P, textY, SHARE_RUN, { size: compact ? 22 : 28, weight: 500, fill: t.muted, mono: true });
  text(W - P, textY, SHARE_URL, { size: compact ? 20 : 26, weight: 600, fill: t.muted, anchor: "end" });
}

function drawKicker(out: string[], P: number, y: number, size: number, t: ShareTheme, r: WrappedReport, section: string) {
  const text = makeText(out);
  const prefix = r.year ? `Agent Wrapped ${r.year}` : "Agent Wrapped";
  text(P, y, `${prefix} · ${section}`, { size, weight: 700, fill: t.muted });
}

function truncateToWidth(s: string, size: number, weight: ShareWeight, maxWidth: number, mono = false): string {
  if (shareTextWidth(s, size, weight, { mono }) <= maxWidth) return s;
  const chars = [...s];
  while (chars.length > 1) {
    chars.pop();
    const cand = `${chars.join("").trimEnd()}…`;
    if (shareTextWidth(cand, size, weight, { mono }) <= maxWidth) return cand;
  }
  return "…";
}

function wrapWithEllipsis(text: string, size: number, weight: ShareWeight, maxWidth: number, maxLines: number): string[] {
  const exact = wrapLines(text, size, weight, maxWidth, maxLines);
  if (exact) return exact;
  const words = text.split(/[ \t\n]+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const next = cur ? `${cur} ${w}` : w;
    if (shareTextWidth(next, size, weight) <= maxWidth) {
      cur = next;
    } else if (lines.length + 1 < maxLines) {
      if (cur) lines.push(cur);
      cur = w;
    } else {
      cur = truncateToWidth(next, size, weight, maxWidth);
      break;
    }
  }
  if (cur) lines.push(cur);
  return lines.slice(0, maxLines);
}

function formatHours(h: number): string {
  return h >= 10 ? `${Math.round(h)} h` : `${(Math.round(h * 10) / 10).toString()} h`;
}

function drawDial(
  out: string[],
  t: ShareTheme,
  hours: number[],
  peakHour: number,
  d: {
    cx: number;
    cy: number;
    r: number;
    inner: number;
    min: number;
    max: number;
    stroke: number;
    hourSize: number;
    labelSize: number;
    markSize: number;
  },
) {
  const text = makeText(out);
  out.push(`<circle cx="${d.cx}" cy="${d.cy}" r="${d.r}" fill="${t.shape}"/>`);
  const busiest = Math.max(1, ...hours);
  const spokes: string[] = [];
  let peakSpoke = "";
  hours.forEach((v, h) => {
    const a = ((h * 15 - 90) * Math.PI) / 180;
    const len = v > 0 ? d.min + ((d.max - d.min) * v) / busiest : 0;
    const x1 = d.cx + Math.cos(a) * d.inner;
    const y1 = d.cy + Math.sin(a) * d.inner;
    const x2 = d.cx + Math.cos(a) * (d.inner + len);
    const y2 = d.cy + Math.sin(a) * (d.inner + len);
    const seg = `x1="${num(x1)}" y1="${num(y1)}" x2="${num(x2)}" y2="${num(y2)}"`;
    if (h === peakHour && v > 0) peakSpoke = `<line ${seg} stroke="${t.pop}" stroke-width="${d.stroke + 4}" stroke-linecap="round"/>`;
    else spokes.push(`<line ${seg}/>`);
  });
  out.push(`<g stroke="${t.muted}" stroke-opacity="0.55" stroke-width="${d.stroke}" stroke-linecap="round">${spokes.join("")}</g>`);
  if (peakSpoke) out.push(peakSpoke);
  text(d.cx, d.cy + d.hourSize * 0.16, shareHour(peakHour), { size: d.hourSize, weight: 800, fill: t.ink, anchor: "middle" });
  if (d.labelSize > 0)
    text(d.cx, d.cy + d.hourSize * 0.16 + d.labelSize + 10, "peak hour", {
      size: d.labelSize,
      weight: 600,
      fill: t.muted,
      anchor: "middle",
    });
  text(d.cx, d.cy - d.r - 12, "12a", { size: d.markSize, weight: 600, fill: t.muted, anchor: "middle" });
  text(d.cx + d.r + 12, d.cy + d.markSize * 0.35, "6a", { size: d.markSize, weight: 600, fill: t.muted, anchor: "start" });
  text(d.cx, d.cy + d.r + d.markSize + 8, "12p", { size: d.markSize, weight: 600, fill: t.muted, anchor: "middle" });
  text(d.cx - d.r - 12, d.cy + d.markSize * 0.35, "6p", { size: d.markSize, weight: 600, fill: t.muted, anchor: "end" });
}

// ---------------------------------------------------------------------------------------------------------
// 1. Stack card: Agents & Top Models

function renderStackCard(r: WrappedReport, format: ShareFormat): string | null {
  const activeAgents = r.agents.filter((a) => a.turns > 0).sort((a, b) => b.turns - a.turns);
  const topModels = r.models.filter((m) => m.turns > 0 && m.model !== "unknown" && m.model !== "default").slice(0, 4);
  if (!activeAgents.length && !topModels.length) return null;

  const { width: W, height: H } = SHARE_FORMATS[format];
  const t = SHARE_THEMES.fleet;
  const out: string[] = [];
  const text = makeText(out);
  const totalTurns = Math.max(1, r.totals.turns);
  const topAgent = activeAgents[0];
  const heroTitle = topAgent ? (AGENT_LABEL[topAgent.agent] ?? topAgent.agent) : shareModelName(topModels[0].model);
  const agentCount = activeAgents.length;
  const topShare = topAgent ? Math.round((topAgent.turns / totalTurns) * 100) : 100;
  const sub =
    agentCount > 1
      ? `${topShare}% of your ${shareCount(r.totals.turns)} turns across ${agentCount} agents.`
      : `${shareCount(r.totals.turns)} ${plural(r.totals.turns, "turn")} and ${shareCount(r.totals.tokens.total)} ${plural(r.totals.tokens.total, "token")}.`;

  if (format === "wide") {
    const P = 56;
    const leftW = 500;
    const rightX = 610;
    const rightW = W - P - rightX;
    drawKicker(out, P, 84, 24, t, r, "Your Stack");
    const heroSize = fitSize(heroTitle, leftW, 74, 48, 800) ?? 48;
    text(P - heroSize * 0.03, 168, heroTitle, { size: heroSize, weight: 800, fill: t.ink, spacing: -heroSize * 0.03 });
    const subLines = wrapWithEllipsis(sub, 24, 600, leftW, 2);
    subLines.forEach((l, i) => text(P, 214 + i * 32, l, { size: 24, weight: 600, fill: t.muted }));

    let y = 304;
    if (activeAgents.length) {
      text(P, y, "AGENTS BY TURNS", { size: 18, weight: 700, fill: t.muted, spacing: 2 });
      y += 28;
      const maxTurns = activeAgents[0].turns;
      for (const [idx, a] of activeAgents.slice(0, 3).entries()) {
        const pct = Math.max(1, Math.round((a.turns / totalTurns) * 100));
        const label = AGENT_LABEL[a.agent] ?? a.agent;
        text(P, y + 22, label, { size: 26, weight: 700, fill: t.ink });
        text(P + leftW, y + 22, `${pct}% · ${shareCount(a.turns)}`, {
          size: 22,
          weight: 600,
          fill: idx === 0 ? t.pop : t.muted,
          anchor: "end",
          mono: true,
        });
        const barY = y + 36;
        const fillW = Math.max(18, Math.round((a.turns / maxTurns) * leftW));
        out.push(`<rect x="${P}" y="${barY}" width="${leftW}" height="18" rx="9" fill="${t.shape}"/>`);
        out.push(`<rect x="${P}" y="${barY}" width="${fillW}" height="18" rx="9" fill="${idx === 0 ? t.pop : t.ink}"/>`);
        y += 84;
      }
    }

    if (topModels.length) {
      text(rightX, 84, "TOP MODELS", { size: 18, weight: 700, fill: t.muted, spacing: 2 });
      let my = 112;
      for (const [idx, m] of topModels.slice(0, 4).entries()) {
        out.push(`<rect x="${rightX}" y="${my}" width="${rightW}" height="102" rx="20" fill="${t.shape}"/>`);
        text(rightX + 24, my + 62, `0${idx + 1}`, { size: 28, weight: 700, fill: idx === 0 ? t.pop : t.muted, mono: true });
        const name = truncateToWidth(shareModelName(m.model), 28, 700, rightW - 210);
        text(rightX + 84, my + 48, name, { size: 28, weight: 700, fill: t.ink });
        const detail = `${shareCount(m.turns)} turns${ok(m.cost) ? ` · ${shareDollars(m.cost)}` : ""}`;
        text(rightX + 84, my + 80, detail, { size: 20, weight: 600, fill: t.muted });
        const pct = `${Math.max(1, Math.round(m.turnShare * 100))}%`;
        text(rightX + rightW - 24, my + 62, pct, { size: 30, weight: 800, fill: idx === 0 ? t.pop : t.ink, anchor: "end", mono: true });
        my += 118;
      }
    }

    drawFooter(out, W, H, P, t, true);
    return makeSvg(W, H, t, `Agent Wrapped stack: top agent ${heroTitle}.`, out);
  }

  if (format === "square") {
    const P = 72;
    const INNER = W - P * 2;
    drawKicker(out, P, 108, 28, t, r, "Your Stack");
    const heroSize = fitSize(heroTitle, INNER, 92, 56, 800) ?? 56;
    text(P - heroSize * 0.03, 210, heroTitle, { size: heroSize, weight: 800, fill: t.ink, spacing: -heroSize * 0.03 });
    text(P, 264, truncateToWidth(sub, 30, 600, INNER), { size: 30, weight: 600, fill: t.muted });

    let y = 334;
    if (activeAgents.length) {
      text(P, y, "AGENTS BY TURNS", { size: 22, weight: 700, fill: t.muted, spacing: 2 });
      y += 32;
      const maxTurns = activeAgents[0].turns;
      for (const [idx, a] of activeAgents.slice(0, 2).entries()) {
        const pct = Math.max(1, Math.round((a.turns / totalTurns) * 100));
        text(P, y + 26, AGENT_LABEL[a.agent] ?? a.agent, { size: 32, weight: 700, fill: t.ink });
        text(W - P, y + 26, `${pct}% · ${shareCount(a.turns)}`, {
          size: 26,
          weight: 600,
          fill: idx === 0 ? t.pop : t.muted,
          anchor: "end",
          mono: true,
        });
        const barY = y + 44;
        const fillW = Math.max(22, Math.round((a.turns / maxTurns) * INNER));
        out.push(`<rect x="${P}" y="${barY}" width="${INNER}" height="22" rx="11" fill="${t.shape}"/>`);
        out.push(`<rect x="${P}" y="${barY}" width="${fillW}" height="22" rx="11" fill="${idx === 0 ? t.pop : t.ink}"/>`);
        y += 96;
      }
    }

    if (topModels.length) {
      y = Math.max(y + 18, 578);
      text(P, y, "TOP MODELS", { size: 22, weight: 700, fill: t.muted, spacing: 2 });
      y += 28;
      for (const [idx, m] of topModels.slice(0, 3).entries()) {
        const cardY = y + idx * 114;
        out.push(`<rect x="${P}" y="${cardY}" width="${INNER}" height="98" rx="20" fill="${t.shape}"/>`);
        text(P + 26, cardY + 60, `0${idx + 1}`, { size: 32, weight: 700, fill: idx === 0 ? t.pop : t.muted, mono: true });
        const name = truncateToWidth(shareModelName(m.model), 34, 700, 560);
        text(P + 94, cardY + 46, name, { size: 34, weight: 700, fill: t.ink });
        const detail = `${shareCount(m.turns)} turns${ok(m.cost) ? ` · ${shareDollars(m.cost)}` : ""}`;
        text(P + 94, cardY + 78, detail, { size: 22, weight: 600, fill: t.muted });
        const pct = `${Math.max(1, Math.round(m.turnShare * 100))}%`;
        text(W - P - 26, cardY + 60, pct, { size: 36, weight: 800, fill: idx === 0 ? t.pop : t.ink, anchor: "end", mono: true });
      }
    }

    drawFooter(out, W, H, P, t, true);
    return makeSvg(W, H, t, `Agent Wrapped stack: top agent ${heroTitle}.`, out);
  }

  // Story (1080x1920)
  const P = 88;
  const INNER = W - P * 2;
  drawKicker(out, P, 152, 34, t, r, "Your Stack");
  const heroSize = fitSize(heroTitle, INNER, 124, 72, 800) ?? 72;
  text(P - heroSize * 0.03, 290, heroTitle, { size: heroSize, weight: 800, fill: t.ink, spacing: -heroSize * 0.03 });
  const subLines = wrapBalanced(sub, 38, 600, INNER, 2) ?? [sub];
  subLines.forEach((l, i) => text(P, 366 + i * 50, l, { size: 38, weight: 600, fill: t.muted }));

  let y = 520;
  if (activeAgents.length) {
    text(P, y, "AGENTS BY TURNS", { size: 26, weight: 700, fill: t.muted, spacing: 2 });
    y += 46;
    const maxTurns = activeAgents[0].turns;
    for (const [idx, a] of activeAgents.slice(0, 4).entries()) {
      const pct = Math.max(1, Math.round((a.turns / totalTurns) * 100));
      const label = AGENT_LABEL[a.agent] ?? a.agent;
      const right = `${pct}% · ${shareCount(a.turns)}`;
      text(P, y + 32, label, { size: 38, weight: 700, fill: t.ink });
      text(W - P, y + 32, right, { size: 32, weight: 600, fill: idx === 0 ? t.pop : t.muted, anchor: "end", mono: true });
      const barY = y + 54;
      const barH = 26;
      const fillW = Math.max(26, Math.round((a.turns / maxTurns) * INNER));
      out.push(`<rect x="${P}" y="${barY}" width="${INNER}" height="${barH}" rx="${barH / 2}" fill="${t.shape}"/>`);
      out.push(`<rect x="${P}" y="${barY}" width="${fillW}" height="${barH}" rx="${barH / 2}" fill="${idx === 0 ? t.pop : t.ink}"/>`);
      y += 126;
    }
  }

  if (topModels.length) {
    y = Math.max(y + 44, 1080);
    text(P, y, "TOP MODELS", { size: 26, weight: 700, fill: t.muted, spacing: 2 });
    y += 38;
    for (const [idx, m] of topModels.slice(0, 4).entries()) {
      const cardY = y + idx * 144;
      out.push(`<rect x="${P}" y="${cardY}" width="${INNER}" height="122" rx="24" fill="${t.shape}"/>`);
      text(P + 32, cardY + 74, `0${idx + 1}`, { size: 38, weight: 700, fill: idx === 0 ? t.pop : t.muted, mono: true });
      const name = truncateToWidth(shareModelName(m.model), 40, 700, 500);
      text(P + 112, cardY + 58, name, { size: 40, weight: 700, fill: t.ink });
      const detail = `${shareCount(m.turns)} turns${ok(m.cost) ? ` · ${shareDollars(m.cost)}` : ""}`;
      text(P + 112, cardY + 98, detail, { size: 26, weight: 600, fill: t.muted });
      const pct = `${Math.max(1, Math.round(m.turnShare * 100))}%`;
      text(W - P - 32, cardY + 74, pct, { size: 42, weight: 800, fill: idx === 0 ? t.pop : t.ink, anchor: "end", mono: true });
    }
  }

  drawFooter(out, W, H, P, t);
  return makeSvg(W, H, t, `Agent Wrapped stack: top agent ${heroTitle}, ${activeAgents.length} agents.`, out);
}

// ---------------------------------------------------------------------------------------------------------
// 2. Rhythm card: 24-hour dial + 7-day bars + streak/longest

function renderRhythmCard(r: WrappedReport, format: ShareFormat): string | null {
  const hourSum = sum(r.hours);
  const weekSum = sum(r.weekdays);
  if (hourSum <= 0 && weekSum <= 0) return null;

  const { width: W, height: H } = SHARE_FORMATS[format];
  const t = SHARE_THEMES.nocturne;
  const out: string[] = [];
  const text = makeText(out);

  const peakDay = r.busiest.weekday !== null && WEEKDAY_NAMES[r.busiest.weekday] ? `${WEEKDAY_NAMES[r.busiest.weekday]}s` : null;
  const peakHour = r.busiest.hour !== null && hourSum > 0 ? shareHour(r.busiest.hour) : null;
  const line1 = peakDay ?? (peakHour ? `Peak at ${peakHour}` : "Your Clock");
  const line2 = peakDay && peakHour ? `at ${peakHour}` : null;

  const stats: { value: string; label: string }[] = [];
  if (ok(r.totals.activeDays)) stats.push({ value: r.totals.activeDays.toLocaleString("en-US"), label: "active days" });
  if (r.streak.days >= 2) stats.push({ value: `${r.streak.days} d`, label: "best streak" });
  if (r.longestSession && r.longestSession.activeHours >= 0.5)
    stats.push({ value: formatHours(r.longestSession.activeHours), label: "longest run" });
  if (stats.length < 3 && r.busiest.day?.date) {
    const d = shareDate(r.busiest.day.date);
    if (d) stats.push({ value: d, label: "busiest date" });
  }

  if (format === "wide") {
    const P = 56;
    const leftW = 580;
    drawKicker(out, P, 84, 24, t, r, "Your Rhythm");
    const hSize = fitSize(line1, leftW, 74, 48, 800) ?? 48;
    text(P - hSize * 0.03, 166, line1, { size: hSize, weight: 800, fill: t.ink, spacing: -hSize * 0.03 });
    if (line2) text(P - hSize * 0.03, 238, line2, { size: Math.min(hSize, 66), weight: 800, fill: t.pop, spacing: -hSize * 0.03 });

    if (weekSum > 0) {
      const maxDay = Math.max(1, ...r.weekdays);
      const baseY = 442;
      const maxH = 148;
      const gap = 16;
      const colW = Math.floor((leftW - gap * 6) / 7);
      for (let i = 0; i < 7; i++) {
        const val = r.weekdays[i] ?? 0;
        const x = P + i * (colW + gap);
        const isPeak = i === r.busiest.weekday && val > 0;
        const barH = val > 0 ? Math.max(18, Math.round((val / maxDay) * maxH)) : 10;
        out.push(`<rect x="${x}" y="${baseY - maxH}" width="${colW}" height="${maxH}" rx="12" fill="${t.shape}" fill-opacity="0.55"/>`);
        out.push(
          `<rect x="${x}" y="${baseY - barH}" width="${colW}" height="${barH}" rx="12" fill="${isPeak ? t.pop : t.ink}" fill-opacity="${val > 0 ? "1" : "0.25"}"/>`,
        );
        text(x + colW / 2, baseY + 28, SHORT_DAYS[i], { size: 20, weight: 700, fill: isPeak ? t.pop : t.muted, anchor: "middle" });
      }
    }

    stats.slice(0, 3).forEach((st, i) => {
      const x = P + i * 196;
      text(x, 542, st.value, { size: 40, weight: 800, fill: t.ink });
      text(x, 572, st.label, { size: 20, weight: 600, fill: t.muted });
    });

    if (hourSum > 0 && r.busiest.hour !== null) {
      drawDial(out, t, r.hours, r.busiest.hour, {
        cx: 932,
        cy: 312,
        r: 178,
        inner: 96,
        min: 14,
        max: 58,
        stroke: 12,
        hourSize: 44,
        labelSize: 22,
        markSize: 22,
      });
    }

    drawFooter(out, W, H, P, t, true);
    return makeSvg(W, H, t, `Agent Wrapped rhythm: ${line1} ${line2 ?? ""}.`, out);
  }

  if (format === "square") {
    const P = 72;
    const INNER = W - P * 2;
    drawKicker(out, P, 108, 28, t, r, "Your Rhythm");
    const hSize = fitSize(line1, 520, 88, 56, 800) ?? 56;
    text(P - hSize * 0.03, 210, line1, { size: hSize, weight: 800, fill: t.ink, spacing: -hSize * 0.03 });
    if (line2) text(P - hSize * 0.03, 294, line2, { size: Math.min(hSize, 80), weight: 800, fill: t.pop, spacing: -hSize * 0.03 });

    stats.slice(0, 2).forEach((st, i) => {
      const x = P + i * 240;
      text(x, 420, st.value, { size: 52, weight: 800, fill: t.ink });
      text(x, 458, st.label, { size: 24, weight: 600, fill: t.muted });
    });

    if (hourSum > 0 && r.busiest.hour !== null) {
      drawDial(out, t, r.hours, r.busiest.hour, {
        cx: 814,
        cy: 314,
        r: 148,
        inner: 78,
        min: 12,
        max: 48,
        stroke: 10,
        hourSize: 38,
        labelSize: 20,
        markSize: 22,
      });
    }

    if (weekSum > 0) {
      text(P, 608, "BY DAY OF WEEK", { size: 22, weight: 700, fill: t.muted, spacing: 2 });
      const maxDay = Math.max(1, ...r.weekdays);
      const baseY = 890;
      const maxH = 228;
      const gap = 24;
      const colW = Math.floor((INNER - gap * 6) / 7);
      for (let i = 0; i < 7; i++) {
        const val = r.weekdays[i] ?? 0;
        const x = P + i * (colW + gap);
        const isPeak = i === r.busiest.weekday && val > 0;
        const barH = val > 0 ? Math.max(24, Math.round((val / maxDay) * maxH)) : 12;
        out.push(`<rect x="${x}" y="${baseY - maxH}" width="${colW}" height="${maxH}" rx="18" fill="${t.shape}" fill-opacity="0.55"/>`);
        out.push(
          `<rect x="${x}" y="${baseY - barH}" width="${colW}" height="${barH}" rx="18" fill="${isPeak ? t.pop : t.ink}" fill-opacity="${val > 0 ? "1" : "0.25"}"/>`,
        );
        text(x + colW / 2, baseY + 40, SHORT_DAYS[i], { size: 26, weight: 700, fill: isPeak ? t.pop : t.muted, anchor: "middle" });
      }
    }

    drawFooter(out, W, H, P, t, true);
    return makeSvg(W, H, t, `Agent Wrapped rhythm: ${line1} ${line2 ?? ""}.`, out);
  }

  // Story (1080x1920)
  const P = 88;
  const INNER = W - P * 2;
  drawKicker(out, P, 152, 34, t, r, "Your Rhythm");
  const hSize = fitSize(line1, INNER, 120, 72, 800) ?? 72;
  text(P - hSize * 0.03, 286, line1, { size: hSize, weight: 800, fill: t.ink, spacing: -hSize * 0.03 });
  if (line2) text(P - hSize * 0.03, 396, line2, { size: Math.min(hSize, 108), weight: 800, fill: t.pop, spacing: -hSize * 0.03 });

  if (hourSum > 0 && r.busiest.hour !== null) {
    drawDial(out, t, r.hours, r.busiest.hour, {
      cx: 540,
      cy: 738,
      r: 205,
      inner: 112,
      min: 16,
      max: 68,
      stroke: 14,
      hourSize: 54,
      labelSize: 28,
      markSize: 28,
    });
  }

  if (weekSum > 0) {
    text(P, 1086, "BY DAY OF WEEK", { size: 26, weight: 700, fill: t.muted, spacing: 2 });
    const maxDay = Math.max(1, ...r.weekdays);
    const baseY = 1368;
    const maxH = 220;
    const gap = 24;
    const colW = Math.floor((INNER - gap * 6) / 7);
    for (let i = 0; i < 7; i++) {
      const val = r.weekdays[i] ?? 0;
      const x = P + i * (colW + gap);
      const isPeak = i === r.busiest.weekday && val > 0;
      const barH = val > 0 ? Math.max(24, Math.round((val / maxDay) * maxH)) : 12;
      out.push(`<rect x="${x}" y="${baseY - maxH}" width="${colW}" height="${maxH}" rx="18" fill="${t.shape}" fill-opacity="0.55"/>`);
      out.push(
        `<rect x="${x}" y="${baseY - barH}" width="${colW}" height="${barH}" rx="18" fill="${isPeak ? t.pop : t.ink}" fill-opacity="${val > 0 ? "1" : "0.25"}"/>`,
      );
      text(x + colW / 2, baseY + 44, SHORT_DAYS[i], { size: 28, weight: 700, fill: isPeak ? t.pop : t.muted, anchor: "middle" });
    }
  }

  const xs = [P, P + 312, P + 624];
  stats.slice(0, 3).forEach((st, i) => {
    const vs = fitSize(st.value, 280, 62, 42, 800) ?? 42;
    text(xs[i], 1586, st.value, { size: vs, weight: 800, fill: t.ink });
    text(xs[i], 1632, st.label, { size: 28, weight: 600, fill: t.muted });
  });

  drawFooter(out, W, H, P, t);
  return makeSvg(W, H, t, `Agent Wrapped rhythm: ${line1} ${line2 ?? ""}.`, out);
}

// ---------------------------------------------------------------------------------------------------------
// 3. Cut List card: What to stop paying for

function renderCutListCard(r: WrappedReport, format: ShareFormat): string | null {
  const lines = r.cutList.filter((c) => ok(c.dollars) || c.measurable).slice(0, 4);
  const totalCut = lines.reduce((acc, c) => acc + (ok(c.dollars) ? c.dollars : 0), 0);
  if (!lines.length || totalCut <= 0) return null;

  const { width: W, height: H } = SHARE_FORMATS[format];
  const t = SHARE_THEMES.overclock;
  const out: string[] = [];
  const text = makeText(out);
  const hero = shareDollars(totalCut);

  if (format === "wide") {
    const P = 56;
    const leftW = 420;
    const rightX = 516;
    const rightW = W - P - rightX;
    drawKicker(out, P, 84, 24, t, r, "The Cut List");

    const heroSize = fitSize(hero, leftW, 128, 76, 800) ?? 76;
    const heroY = 266;
    text(P - heroSize * 0.03, heroY, hero, { size: heroSize, weight: 800, fill: t.ink, spacing: -heroSize * 0.03 });
    const heroW = Math.min(leftW, shareTextWidth(hero, heroSize, 800) * 0.96);
    out.push(
      `<line x1="${P - 6}" y1="${heroY - heroSize * 0.32}" x2="${num(P + heroW)}" y2="${heroY - heroSize * 0.36}" stroke="${t.pop}" stroke-width="11" stroke-linecap="round"/>`,
    );
    const subLines = wrapBalanced("you could stop paying for at API prices", 30, 700, leftW, 2) ?? ["you could stop paying for"];
    subLines.forEach((l, i) => text(P, 330 + i * 38, l, { size: 30, weight: 700, fill: t.muted }));

    let y = 72;
    for (const c of lines.slice(0, 3)) {
      const cardH = 162;
      out.push(`<rect x="${rightX}" y="${y}" width="${rightW}" height="${cardH}" rx="22" fill="${t.shape}"/>`);
      const amt = ok(c.dollars) ? shareDollars(c.dollars) : "Trim";
      const pillW = Math.ceil(shareTextWidth(amt, 26, 800, { mono: true }) + 36);
      const pillX = rightX + rightW - 22 - pillW;
      out.push(`<rect x="${pillX}" y="${y + 20}" width="${pillW}" height="46" rx="23" fill="${t.pop}"/>`);
      text(pillX + pillW / 2, y + 52, amt, { size: 26, weight: 800, fill: t.onPop, anchor: "middle", mono: true });

      const title = truncateToWidth(c.title, 30, 800, pillX - (rightX + 24) - 16);
      text(rightX + 24, y + 54, title, { size: 30, weight: 800, fill: t.ink });
      const actLines = wrapWithEllipsis(c.action, 22, 600, rightW - 48, 2);
      actLines.forEach((l, i) => text(rightX + 24, y + 100 + i * 30, l, { size: 22, weight: 600, fill: t.muted }));
      y += cardH + 18;
    }

    drawFooter(out, W, H, P, t, true);
    return makeSvg(W, H, t, `Agent Wrapped cut list: ${hero} you could stop paying for.`, out);
  }

  if (format === "square") {
    const P = 72;
    const INNER = W - P * 2;
    drawKicker(out, P, 108, 28, t, r, "The Cut List");

    const heroSize = fitSize(hero, INNER, 144, 88, 800) ?? 88;
    const heroY = 248;
    text(P - heroSize * 0.03, heroY, hero, { size: heroSize, weight: 800, fill: t.ink, spacing: -heroSize * 0.03 });
    const heroW = Math.min(INNER, shareTextWidth(hero, heroSize, 800) * 0.96);
    out.push(
      `<line x1="${P - 6}" y1="${heroY - heroSize * 0.32}" x2="${num(P + heroW)}" y2="${heroY - heroSize * 0.36}" stroke="${t.pop}" stroke-width="12" stroke-linecap="round"/>`,
    );
    text(P, 304, "you could stop paying for at API prices", { size: 30, weight: 700, fill: t.muted });

    let y = 356;
    for (const c of lines.slice(0, 3)) {
      const cardH = 192;
      out.push(`<rect x="${P}" y="${y}" width="${INNER}" height="${cardH}" rx="24" fill="${t.shape}"/>`);
      const amt = ok(c.dollars) ? shareDollars(c.dollars) : "Trim";
      const pillW = Math.ceil(shareTextWidth(amt, 30, 800, { mono: true }) + 42);
      const pillX = W - P - 24 - pillW;
      out.push(`<rect x="${pillX}" y="${y + 22}" width="${pillW}" height="52" rx="26" fill="${t.pop}"/>`);
      text(pillX + pillW / 2, y + 58, amt, { size: 30, weight: 800, fill: t.onPop, anchor: "middle", mono: true });

      const title = truncateToWidth(c.title, 36, 800, pillX - (P + 28) - 18);
      text(P + 28, y + 60, title, { size: 36, weight: 800, fill: t.ink });
      const headLines = wrapWithEllipsis(c.headline, 24, 600, INNER - 56, 2);
      headLines.forEach((l, i) => text(P + 28, y + 108 + i * 32, l, { size: 24, weight: 600, fill: t.ink }));
      const act = truncateToWidth(c.action, 22, 600, INNER - 56);
      text(P + 28, y + 172, act, { size: 22, weight: 600, fill: t.muted });
      y += cardH + 20;
    }

    drawFooter(out, W, H, P, t, true);
    return makeSvg(W, H, t, `Agent Wrapped cut list: ${hero} you could stop paying for.`, out);
  }

  // Story (1080x1920)
  const P = 88;
  const INNER = W - P * 2;
  drawKicker(out, P, 152, 34, t, r, "The Cut List");

  const heroSize = fitSize(hero, INNER, 176, 108, 800) ?? 108;
  const heroY = 330;
  text(P - heroSize * 0.03, heroY, hero, { size: heroSize, weight: 800, fill: t.ink, spacing: -heroSize * 0.03 });
  const heroW = Math.min(INNER, shareTextWidth(hero, heroSize, 800) * 0.96);
  out.push(
    `<line x1="${P - 8}" y1="${heroY - heroSize * 0.32}" x2="${num(P + heroW)}" y2="${heroY - heroSize * 0.36}" stroke="${t.pop}" stroke-width="14" stroke-linecap="round"/>`,
  );
  text(P, 396, "you could stop paying for at API prices", { size: 36, weight: 700, fill: t.muted });

  let y = 472;
  for (const c of lines) {
    const cardH = 278;
    out.push(`<rect x="${P}" y="${y}" width="${INNER}" height="${cardH}" rx="28" fill="${t.shape}"/>`);

    const amt = ok(c.dollars) ? shareDollars(c.dollars) : "Trim";
    const pillPad = 24;
    const pillTextW = shareTextWidth(amt, 36, 800, { mono: true });
    const pillW = Math.ceil(pillTextW + pillPad * 2);
    const pillX = W - P - 28 - pillW;
    out.push(`<rect x="${pillX}" y="${y + 28}" width="${pillW}" height="62" rx="31" fill="${t.pop}"/>`);
    text(pillX + pillW / 2, y + 71, amt, { size: 36, weight: 800, fill: t.onPop, anchor: "middle", mono: true });

    const titleMaxW = pillX - (P + 32) - 20;
    const title = truncateToWidth(c.title, 42, 800, titleMaxW);
    text(P + 32, y + 74, title, { size: 42, weight: 800, fill: t.ink });

    const headLines = wrapWithEllipsis(c.headline, 28, 600, INNER - 64, 2);
    headLines.forEach((l, i) => text(P + 32, y + 132 + i * 38, l, { size: 28, weight: 600, fill: t.ink }));

    const actLines = wrapWithEllipsis(c.action, 25, 600, INNER - 64, 2);
    const actY = y + (headLines.length > 1 ? 214 : 186);
    actLines.forEach((l, i) => text(P + 32, actY + i * 32, l, { size: 25, weight: 600, fill: t.muted }));

    y += cardH + 26;
  }

  drawFooter(out, W, H, P, t);
  return makeSvg(W, H, t, `Agent Wrapped cut list: ${hero} you could stop paying for across ${lines.length} items.`, out);
}

// ---------------------------------------------------------------------------------------------------------
// 4. Highlights & Roast card: Tokens, top repeated prompt, roast lines, milestones

function renderHighlightsCard(r: WrappedReport, format: ShareFormat, opts: ShareSvgOptions = {}): string | null {
  const hasTokens = ok(r.totals.tokens.total);
  const hasTurns = ok(r.totals.turns);
  const prompt = !opts.redact && r.topPrompt && r.topPrompt.text && r.topPrompt.text !== "[hidden]" ? r.topPrompt : null;
  const roasts = r.roast
    .filter((l) => l && (!opts.redact || !/prompt/i.test(l)))
    .map((l) => l.replace(/\b(1[0-2]|[1-9]) (AM|PM)\b/g, (_, n, ap) => `${n} ${ap.toLowerCase()}`));

  if (!hasTokens && !hasTurns && !prompt && !roasts.length) return null;

  const { width: W, height: H } = SHARE_FORMATS[format];
  const t = SHARE_THEMES.daybreak;
  const out: string[] = [];
  const text = makeText(out);
  const heroVal = hasTokens
    ? `${shareCount(r.totals.tokens.total)} ${plural(r.totals.tokens.total, "token")}`
    : `${shareCount(r.totals.turns)} ${plural(r.totals.turns, "turn")}`;

  const subParts: string[] = [];
  if (ok(r.totals.sessions)) subParts.push(`${r.totals.sessions.toLocaleString("en-US")} ${plural(r.totals.sessions, "session")}`);
  if (ok(r.totals.prompts)) subParts.push(`${r.totals.prompts.toLocaleString("en-US")} ${plural(r.totals.prompts, "prompt")}`);
  if (ok(r.totals.activeDays)) subParts.push(`${r.totals.activeDays} ${plural(r.totals.activeDays, "day")}`);

  const milestones: { value: string; label: string }[] = [];
  if (r.firstSession?.date) {
    const d = shareDate(r.firstSession.date);
    if (d) milestones.push({ value: d, label: "first session" });
  }
  if (r.busiest.day?.date) {
    const d = shareDate(r.busiest.day.date);
    if (d) milestones.push({ value: d, label: "busiest day" });
  }
  if (r.repos && r.repos.count >= 2) milestones.push({ value: r.repos.count.toLocaleString("en-US"), label: "projects" });
  if (milestones.length < 3 && ok(r.totals.cost)) milestones.push({ value: shareDollars(r.totals.cost), label: "at API prices" });

  if (format === "wide") {
    const P = 56;
    const leftW = 520;
    const rightX = 620;
    const rightW = W - P - rightX;
    drawKicker(out, P, 84, 24, t, r, "Highlights");

    const heroSize = fitSize(heroVal, leftW, 82, 52, 800) ?? 52;
    text(P - heroSize * 0.03, 174, heroVal, { size: heroSize, weight: 800, fill: t.ink, spacing: -heroSize * 0.03 });
    if (subParts.length) text(P, 218, truncateToWidth(subParts.join(" · "), 22, 600, leftW), { size: 22, weight: 600, fill: t.muted });

    if (prompt) {
      const boxY = 264;
      const boxH = 264;
      out.push(`<rect x="${P}" y="${boxY}" width="${leftW}" height="${boxH}" rx="24" fill="${t.shape}"/>`);
      text(P + 28, boxY + 50, "YOUR MOST-USED PROMPT", { size: 18, weight: 700, fill: t.muted, spacing: 2 });
      const quoted = `“${prompt.text}”`;
      const pSize = fitSize(quoted, leftW - 56, 50, 32, 800) ?? 32;
      const pLines = wrapWithEllipsis(quoted, pSize, 800, leftW - 56, 2);
      pLines.forEach((l, i) => text(P + 28, boxY + 114 + i * (pSize + 8), l, { size: pSize, weight: 800, fill: t.ink }));
      const badgeText = `Typed ${prompt.count.toLocaleString("en-US")} times`;
      const bw = Math.ceil(shareTextWidth(badgeText, 22, 700) + 36);
      out.push(`<rect x="${P + 28}" y="${boxY + boxH - 68}" width="${bw}" height="44" rx="22" fill="${t.pop}"/>`);
      text(P + 28 + bw / 2, boxY + boxH - 38, badgeText, { size: 22, weight: 700, fill: t.onPop, anchor: "middle" });
    }

    let ry = 84;
    if (roasts.length) {
      text(rightX, ry, "THE RECEIPTS", { size: 18, weight: 700, fill: t.muted, spacing: 2 });
      ry += 48;
      for (const line of roasts.slice(0, 2)) {
        const wrapped = wrapWithEllipsis(line, 28, 700, rightW - 28, 3);
        const blockH = wrapped.length * 38;
        out.push(`<rect x="${rightX}" y="${ry - 24}" width="8" height="${blockH + 6}" rx="4" fill="${t.pop}"/>`);
        wrapped.forEach((l, i) => text(rightX + 24, ry + i * 38, l, { size: 28, weight: 700, fill: t.ink }));
        ry += blockH + 34;
      }
    }

    milestones.slice(0, 3).forEach((m, i) => {
      const x = rightX + i * 178;
      const vs = fitSize(m.value, 168, 38, 28, 800) ?? 28;
      text(x, 536, m.value, { size: vs, weight: 800, fill: t.ink });
      text(x, 566, m.label, { size: 19, weight: 600, fill: t.muted });
    });

    drawFooter(out, W, H, P, t, true);
    return makeSvg(W, H, t, `Agent Wrapped highlights: ${heroVal}.`, out);
  }

  if (format === "square") {
    const P = 72;
    const INNER = W - P * 2;
    drawKicker(out, P, 108, 28, t, r, "Highlights");
    const heroSize = fitSize(heroVal, INNER, 102, 60, 800) ?? 60;
    text(P - heroSize * 0.03, 212, heroVal, { size: heroSize, weight: 800, fill: t.ink, spacing: -heroSize * 0.03 });
    if (subParts.length) text(P, 264, truncateToWidth(subParts.join(" · "), 28, 600, INNER), { size: 28, weight: 600, fill: t.muted });

    let y = 316;
    if (prompt) {
      const boxH = 248;
      out.push(`<rect x="${P}" y="${y}" width="${INNER}" height="${boxH}" rx="28" fill="${t.shape}"/>`);
      text(P + 32, y + 54, "YOUR MOST-USED PROMPT", { size: 22, weight: 700, fill: t.muted, spacing: 2 });
      const quoted = `“${prompt.text}”`;
      const pSize = fitSize(quoted, INNER - 64, 62, 38, 800) ?? 38;
      const pLines = wrapWithEllipsis(quoted, pSize, 800, INNER - 64, 2);
      pLines.forEach((l, i) => text(P + 32, y + 122 + i * (pSize + 8), l, { size: pSize, weight: 800, fill: t.ink }));
      const badgeText = `Typed ${prompt.count.toLocaleString("en-US")} times`;
      const bw = Math.ceil(shareTextWidth(badgeText, 26, 700) + 42);
      out.push(`<rect x="${P + 32}" y="${y + boxH - 72}" width="${bw}" height="48" rx="24" fill="${t.pop}"/>`);
      text(P + 32 + bw / 2, y + boxH - 39, badgeText, { size: 26, weight: 700, fill: t.onPop, anchor: "middle" });
      y += boxH + 44;
    }

    if (roasts.length) {
      const line = roasts[0];
      const wrapped = wrapWithEllipsis(line, 34, 700, INNER - 36, 3);
      const blockH = wrapped.length * 44;
      out.push(`<rect x="${P}" y="${y - 28}" width="9" height="${blockH + 8}" rx="4.5" fill="${t.pop}"/>`);
      wrapped.forEach((l, i) => text(P + 30, y + i * 44, l, { size: 34, weight: 700, fill: t.ink }));
    }

    const xs = [P, P + 312, P + 624];
    milestones.slice(0, 3).forEach((m, i) => {
      const vs = fitSize(m.value, 280, 50, 34, 800) ?? 34;
      text(xs[i], 908, m.value, { size: vs, weight: 800, fill: t.ink });
      text(xs[i], 946, m.label, { size: 24, weight: 600, fill: t.muted });
    });

    drawFooter(out, W, H, P, t, true);
    return makeSvg(W, H, t, `Agent Wrapped highlights: ${heroVal}.`, out);
  }

  // Story (1080x1920)
  const P = 88;
  const INNER = W - P * 2;
  drawKicker(out, P, 152, 34, t, r, "Highlights");
  const heroSize = fitSize(heroVal, INNER, 128, 72, 800) ?? 72;
  text(P - heroSize * 0.03, 290, heroVal, { size: heroSize, weight: 800, fill: t.ink, spacing: -heroSize * 0.03 });
  if (subParts.length) text(P, 358, subParts.join(" · "), { size: 34, weight: 600, fill: t.muted });

  let y = 446;
  if (prompt) {
    const boxH = 328;
    out.push(`<rect x="${P}" y="${y}" width="${INNER}" height="${boxH}" rx="32" fill="${t.shape}"/>`);
    text(P + 40, y + 66, "YOUR MOST-USED PROMPT", { size: 26, weight: 700, fill: t.muted, spacing: 2 });

    const quoted = `“${prompt.text}”`;
    const pSize = fitSize(quoted, INNER - 80, 72, 42, 800) ?? 42;
    const pLines = wrapBalanced(quoted, pSize, 800, INNER - 80, 2) ?? [truncateToWidth(quoted, pSize, 800, INNER - 80)];
    pLines.forEach((l, i) => text(P + 40, y + 148 + i * (pSize + 10), l, { size: pSize, weight: 800, fill: t.ink }));

    const badgeText = `Typed ${prompt.count.toLocaleString("en-US")} times`;
    const bw = Math.ceil(shareTextWidth(badgeText, 30, 700) + 48);
    out.push(`<rect x="${P + 40}" y="${y + boxH - 86}" width="${bw}" height="56" rx="28" fill="${t.pop}"/>`);
    text(P + 40 + bw / 2, y + boxH - 47, badgeText, { size: 30, weight: 700, fill: t.onPop, anchor: "middle" });
    y += boxH + 64;
  }

  const shownRoasts = roasts.slice(0, prompt ? 2 : 3);
  if (shownRoasts.length) {
    text(P, y, "THE RECEIPTS", { size: 26, weight: 700, fill: t.muted, spacing: 2 });
    y += 72;
    for (const line of shownRoasts) {
      const wrapped = wrapBalanced(line, 40, 700, INNER - 44, 3) ?? wrapWithEllipsis(line, 40, 700, INNER - 44, 3);
      const blockH = wrapped.length * 52;
      out.push(`<rect x="${P}" y="${y - 34}" width="10" height="${blockH + 10}" rx="5" fill="${t.pop}"/>`);
      wrapped.forEach((l, i) => text(P + 36, y + i * 52, l, { size: 40, weight: 700, fill: t.ink }));
      y += blockH + 54;
    }
  }

  const xs = [P, P + 312, P + 624];
  milestones.slice(0, 3).forEach((m, i) => {
    const vs = fitSize(m.value, 280, 58, 38, 800) ?? 38;
    text(xs[i], 1600, m.value, { size: vs, weight: 800, fill: t.ink });
    text(xs[i], 1646, m.label, { size: 28, weight: 600, fill: t.muted });
  });

  drawFooter(out, W, H, P, t);
  return makeSvg(W, H, t, `Agent Wrapped highlights: ${heroVal}.`, out);
}

/** Renders one detail deck card in story, wide, or square format, or null when the report has no data for that card. */
export function renderDeckCardSvg(
  r: WrappedReport,
  kind: DeckCardKind,
  optsOrFormat: ShareFormat | ShareSvgOptions = "story",
  maybeOpts: ShareSvgOptions = {},
): string | null {
  const format: ShareFormat = typeof optsOrFormat === "string" ? optsOrFormat : "story";
  const opts: ShareSvgOptions = typeof optsOrFormat === "string" ? maybeOpts : optsOrFormat;
  switch (kind) {
    case "stack":
      return renderStackCard(r, format);
    case "rhythm":
      return renderRhythmCard(r, format);
    case "cutlist":
      return renderCutListCard(r, format);
    case "highlights":
      return renderHighlightsCard(r, format, opts);
  }
}

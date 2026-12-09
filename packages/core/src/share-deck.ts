/**
 * Additional detail share cards (1080x1920 portrait story deck):
 * - stack:      top agents and top models breakdown
 * - rhythm:     24-hour radial dial, weekday bar chart, streak & longest session
 * - cutlist:    total cuttable dollars and top concrete savings
 * - highlights: tokens, most-used prompt (unless redacted), and roast lines
 *
 * Pure string SVG work, sharing the exact themes, fonts, and measurement metrics as share-card.ts.
 */
import { AGENT_LABEL, esc } from "./card";
import type { WrappedReport } from "./report";
import {
  fitSize,
  SHARE_MONO,
  SHARE_RUN,
  SHARE_SANS,
  SHARE_THEMES,
  SHARE_URL,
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

export const DECK_SIZE = { width: 1080, height: 1920 } as const;

const W = DECK_SIZE.width;
const H = DECK_SIZE.height;
const P = 88;
const INNER = W - P * 2; // 904

const SHORT_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const num = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
const ok = (n: number | null | undefined): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

function makeSvg(t: ShareTheme, aria: string, body: string[]): string {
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

function drawFooter(out: string[], t: ShareTheme) {
  const text = makeText(out);
  out.push(`<line x1="${P}" y1="1768" x2="${W - P}" y2="1768" stroke="${t.muted}" stroke-opacity="0.25" stroke-width="2"/>`);
  text(P, 1828, SHARE_RUN, { size: 28, weight: 500, fill: t.muted, mono: true });
  text(W - P, 1828, SHARE_URL, { size: 26, weight: 600, fill: t.muted, anchor: "end" });
}

function drawKicker(out: string[], t: ShareTheme, r: WrappedReport, section: string) {
  const text = makeText(out);
  const prefix = r.year ? `Agent Wrapped ${r.year}` : "Agent Wrapped";
  text(P, 152, `${prefix} · ${section}`, { size: 34, weight: 700, fill: t.muted });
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

// ---------------------------------------------------------------------------------------------------------
// 1. Stack card: Agents & Top Models

function renderStackCard(r: WrappedReport): string | null {
  const activeAgents = r.agents.filter((a) => a.turns > 0).sort((a, b) => b.turns - a.turns);
  const topModels = r.models.filter((m) => m.turns > 0 && m.model !== "unknown" && m.model !== "default").slice(0, 4);
  if (!activeAgents.length && !topModels.length) return null;

  const t = SHARE_THEMES.fleet;
  const out: string[] = [];
  const text = makeText(out);
  drawKicker(out, t, r, "Your Stack");

  const totalTurns = Math.max(1, r.totals.turns);
  const topAgent = activeAgents[0];
  const heroTitle = topAgent ? (AGENT_LABEL[topAgent.agent] ?? topAgent.agent) : shareModelName(topModels[0].model);
  const heroSize = fitSize(heroTitle, INNER, 124, 72, 800) ?? 72;
  text(P - heroSize * 0.03, 290, heroTitle, { size: heroSize, weight: 800, fill: t.ink, spacing: -heroSize * 0.03 });

  const agentCount = activeAgents.length;
  const topShare = topAgent ? Math.round((topAgent.turns / totalTurns) * 100) : 100;
  const sub =
    agentCount > 1
      ? `${topShare}% of your ${shareCount(r.totals.turns)} turns across ${agentCount} agents.`
      : `${shareCount(r.totals.turns)} turns and ${shareCount(r.totals.tokens.total)} tokens.`;
  const subLines = wrapBalanced(sub, 38, 600, INNER, 2) ?? [sub];
  subLines.forEach((l, i) => text(P, 366 + i * 50, l, { size: 38, weight: 600, fill: t.muted }));

  // Agents breakdown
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

  // Top models
  if (topModels.length) {
    y = Math.max(y + 44, 1080);
    text(P, y, "TOP MODELS", { size: 26, weight: 700, fill: t.muted, spacing: 2 });
    y += 38;
    for (const [idx, m] of topModels.slice(0, 4).entries()) {
      const cardY = y + idx * 144;
      out.push(`<rect x="${P}" y="${cardY}" width="${INNER}" height="122" rx="24" fill="${t.shape}"/>`);
      const rank = `0${idx + 1}`;
      text(P + 32, cardY + 74, rank, { size: 38, weight: 700, fill: idx === 0 ? t.pop : t.muted, mono: true });
      const name = truncateToWidth(shareModelName(m.model), 40, 700, 500);
      text(P + 112, cardY + 58, name, { size: 40, weight: 700, fill: t.ink });
      const detail = `${shareCount(m.turns)} turns${ok(m.cost) ? ` · ${shareDollars(m.cost)}` : ""}`;
      text(P + 112, cardY + 98, detail, { size: 26, weight: 600, fill: t.muted });
      const pct = `${Math.max(1, Math.round(m.turnShare * 100))}%`;
      text(W - P - 32, cardY + 74, pct, { size: 42, weight: 800, fill: idx === 0 ? t.pop : t.ink, anchor: "end", mono: true });
    }
  }

  drawFooter(out, t);
  return makeSvg(t, `Agent Wrapped stack: top agent ${heroTitle}, ${activeAgents.length} agents.`, out);
}

// ---------------------------------------------------------------------------------------------------------
// 2. Rhythm card: 24-hour dial + 7-day bars + streak/longest

function renderRhythmCard(r: WrappedReport): string | null {
  const hourSum = sum(r.hours);
  const weekSum = sum(r.weekdays);
  if (hourSum <= 0 && weekSum <= 0) return null;

  const t = SHARE_THEMES.nocturne;
  const out: string[] = [];
  const text = makeText(out);
  drawKicker(out, t, r, "Your Rhythm");

  const peakDay = r.busiest.weekday !== null && WEEKDAY_NAMES[r.busiest.weekday] ? `${WEEKDAY_NAMES[r.busiest.weekday]}s` : null;
  const peakHour = r.busiest.hour !== null && hourSum > 0 ? shareHour(r.busiest.hour) : null;
  const line1 = peakDay ?? (peakHour ? `Peak at ${peakHour}` : "Your Clock");
  const line2 = peakDay && peakHour ? `at ${peakHour}` : null;

  const hSize = fitSize(line1, INNER, 120, 72, 800) ?? 72;
  text(P - hSize * 0.03, 286, line1, { size: hSize, weight: 800, fill: t.ink, spacing: -hSize * 0.03 });
  if (line2) {
    text(P - hSize * 0.03, 396, line2, { size: Math.min(hSize, 108), weight: 800, fill: t.pop, spacing: -hSize * 0.03 });
  }

  // 24-hour dial
  if (hourSum > 0 && r.busiest.hour !== null) {
    const cx = 540;
    const cy = 738;
    const rad = 205;
    const inner = 112;
    const minLen = 16;
    const maxLen = 68;
    const stroke = 14;
    out.push(`<circle cx="${cx}" cy="${cy}" r="${rad}" fill="${t.shape}"/>`);
    const busiest = Math.max(...r.hours);
    const spokes: string[] = [];
    let peakSpoke = "";
    r.hours.forEach((v, h) => {
      const a = ((h * 15 - 90) * Math.PI) / 180;
      const len = v > 0 ? minLen + ((maxLen - minLen) * v) / busiest : 0;
      const x1 = cx + Math.cos(a) * inner;
      const y1 = cy + Math.sin(a) * inner;
      const x2 = cx + Math.cos(a) * (inner + len);
      const y2 = cy + Math.sin(a) * (inner + len);
      const seg = `x1="${num(x1)}" y1="${num(y1)}" x2="${num(x2)}" y2="${num(y2)}"`;
      if (h === r.busiest.hour && v > 0) peakSpoke = `<line ${seg} stroke="${t.pop}" stroke-width="${stroke + 4}" stroke-linecap="round"/>`;
      else spokes.push(`<line ${seg}/>`);
    });
    out.push(`<g stroke="${t.muted}" stroke-opacity="0.55" stroke-width="${stroke}" stroke-linecap="round">${spokes.join("")}</g>`);
    if (peakSpoke) out.push(peakSpoke);
    text(cx, cy + 8, shareHour(r.busiest.hour), { size: 54, weight: 800, fill: t.ink, anchor: "middle" });
    text(cx, cy + 46, "peak hour", { size: 28, weight: 600, fill: t.muted, anchor: "middle" });
    text(cx, cy - rad - 14, "12a", { size: 28, weight: 600, fill: t.muted, anchor: "middle" });
    text(cx + rad + 14, cy + 10, "6a", { size: 28, weight: 600, fill: t.muted, anchor: "start" });
    text(cx, cy + rad + 32, "12p", { size: 28, weight: 600, fill: t.muted, anchor: "middle" });
    text(cx - rad - 14, cy + 10, "6p", { size: 28, weight: 600, fill: t.muted, anchor: "end" });
  }

  // 7-day bar chart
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

  // Bottom 3 stats
  const stats: { value: string; label: string }[] = [];
  if (ok(r.totals.activeDays)) stats.push({ value: r.totals.activeDays.toLocaleString("en-US"), label: "active days" });
  if (r.streak.days >= 2) stats.push({ value: `${r.streak.days} d`, label: "best streak" });
  if (r.longestSession && r.longestSession.activeHours >= 0.5)
    stats.push({ value: formatHours(r.longestSession.activeHours), label: "longest run" });
  if (stats.length < 3 && r.busiest.day?.date) {
    const d = shareDate(r.busiest.day.date);
    if (d) stats.push({ value: d, label: "busiest date" });
  }
  const xs = [P, P + 312, P + 624];
  stats.slice(0, 3).forEach((st, i) => {
    const vs = fitSize(st.value, 280, 62, 42, 800) ?? 42;
    text(xs[i], 1586, st.value, { size: vs, weight: 800, fill: t.ink });
    text(xs[i], 1632, st.label, { size: 28, weight: 600, fill: t.muted });
  });

  drawFooter(out, t);
  return makeSvg(t, `Agent Wrapped rhythm: ${line1} ${line2 ?? ""}.`, out);
}

// ---------------------------------------------------------------------------------------------------------
// 3. Cut List card: What to stop paying for

function renderCutListCard(r: WrappedReport): string | null {
  const lines = r.cutList.filter((c) => ok(c.dollars) || c.measurable).slice(0, 4);
  const totalCut = lines.reduce((acc, c) => acc + (ok(c.dollars) ? c.dollars : 0), 0);
  if (!lines.length || totalCut <= 0) return null;

  const t = SHARE_THEMES.overclock;
  const out: string[] = [];
  const text = makeText(out);
  drawKicker(out, t, r, "The Cut List");

  const hero = shareDollars(totalCut);
  const heroSize = fitSize(hero, INNER, 176, 108, 800) ?? 108;
  const heroY = 330;
  text(P - heroSize * 0.03, heroY, hero, { size: heroSize, weight: 800, fill: t.ink, spacing: -heroSize * 0.03 });
  // Signature editorial strikethrough across the waste number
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

  drawFooter(out, t);
  return makeSvg(t, `Agent Wrapped cut list: ${hero} you could stop paying for across ${lines.length} items.`, out);
}

// ---------------------------------------------------------------------------------------------------------
// 4. Highlights & Roast card: Tokens, top repeated prompt, roast lines, milestones

function renderHighlightsCard(r: WrappedReport, opts: ShareSvgOptions = {}): string | null {
  const hasTokens = ok(r.totals.tokens.total);
  const hasTurns = ok(r.totals.turns);
  const prompt = !opts.redact && r.topPrompt && r.topPrompt.text && r.topPrompt.text !== "[hidden]" ? r.topPrompt : null;
  const roasts = r.roast
    .filter((l) => l && (!opts.redact || !/prompt/i.test(l)))
    .map((l) => l.replace(/\b(1[0-2]|[1-9]) (AM|PM)\b/g, (_, n, ap) => `${n} ${ap.toLowerCase()}`));

  if (!hasTokens && !hasTurns && !prompt && !roasts.length) return null;

  const t = SHARE_THEMES.daybreak;
  const out: string[] = [];
  const text = makeText(out);
  drawKicker(out, t, r, "Highlights");

  const heroVal = hasTokens ? `${shareCount(r.totals.tokens.total)} tokens` : `${shareCount(r.totals.turns)} turns`;
  const heroSize = fitSize(heroVal, INNER, 128, 72, 800) ?? 72;
  text(P - heroSize * 0.03, 290, heroVal, { size: heroSize, weight: 800, fill: t.ink, spacing: -heroSize * 0.03 });

  const subParts: string[] = [];
  if (ok(r.totals.sessions)) subParts.push(`${r.totals.sessions.toLocaleString("en-US")} sessions`);
  if (ok(r.totals.prompts)) subParts.push(`${r.totals.prompts.toLocaleString("en-US")} prompts`);
  if (ok(r.totals.activeDays)) subParts.push(`${r.totals.activeDays} days`);
  if (subParts.length) {
    text(P, 358, subParts.join(" · "), { size: 34, weight: 600, fill: t.muted });
  }

  let y = 446;

  // Most-used prompt spotlight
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

  // Roast lines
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

  // Milestones row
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

  const xs = [P, P + 312, P + 624];
  milestones.slice(0, 3).forEach((m, i) => {
    const vs = fitSize(m.value, 280, 58, 38, 800) ?? 38;
    text(xs[i], 1600, m.value, { size: vs, weight: 800, fill: t.ink });
    text(xs[i], 1646, m.label, { size: 28, weight: 600, fill: t.muted });
  });

  drawFooter(out, t);
  return makeSvg(t, `Agent Wrapped highlights: ${heroVal}.`, out);
}

/** Renders one detail deck card (1080x1920 SVG), or null when the report has no data for that card. */
export function renderDeckCardSvg(r: WrappedReport, kind: DeckCardKind, opts: ShareSvgOptions = {}): string | null {
  switch (kind) {
    case "stack":
      return renderStackCard(r);
    case "rhythm":
      return renderRhythmCard(r);
    case "cutlist":
      return renderCutListCard(r);
    case "highlights":
      return renderHighlightsCard(r, opts);
  }
}

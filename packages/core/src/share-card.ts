/**
 * Share images in three formats: story 1080x1920, wide 1200x675, square 1080x1080.
 * Pure string work (Node, Bun, the browser): no DOM, no canvas, no network. The SVG names its font families
 * only; whoever rasterizes it registers Bricolage Grotesque and Geist Mono (the CLI does, from its bundle).
 *
 * Design: design/products/agentwrapped-share.md (QW Diseño). Flat colour field per archetype, the archetype
 * name set huge, one sentence, one big number, and the 24-hour dial. Every stat is optional: a missing or zero
 * value never shows; the next stat in priority takes its slot.
 */
import { AGENT_LABEL, esc } from "./card";
import { PACKAGE_NAME } from "./name";
import type { WrappedReport } from "./report";

export type ShareFormat = "story" | "wide" | "square";
export const SHARE_FORMATS: Record<ShareFormat, { width: number; height: number }> = {
  story: { width: 1080, height: 1920 },
  wide: { width: 1200, height: 675 },
  square: { width: 1080, height: 1080 },
};

/** The command people run, printed on every card. */
export const SHARE_RUN = `npx ${PACKAGE_NAME}`;
/** Landing page printed on the story and square cards. */
export const SHARE_URL = "wrapped.agenticengineering.agency";

export const SHARE_SANS = "'Bricolage Grotesque Variable', 'Bricolage Grotesque', ui-sans-serif, system-ui, sans-serif";
export const SHARE_MONO = "'Geist Mono Variable', 'Geist Mono', ui-monospace, Menlo, monospace";

// ---------------------------------------------------------------------------------------------------------
// Themes and archetypes (design/products/agentwrapped-share.md section 2; picker from design/cards/personas.ts)

export type ShareThemeId = "nocturne" | "daybreak" | "overclock" | "fleet" | "trail" | "sunday" | "studio";

export interface ShareTheme {
  /** Card field. */
  bg: string;
  /** Headlines and numbers, 7:1 or better on bg. */
  ink: string;
  /** Labels, 4.5:1 or better on bg. */
  muted: string;
  /** The one loud colour: busiest spoke and the plan badge. 3:1 or better on bg (large marks only). */
  pop: string;
  /** Text on the pop badge, 4.5:1 or better on pop. */
  onPop: string;
  /** The dial's disc. Decorative. */
  shape: string;
}

export const SHARE_THEMES: Record<ShareThemeId, ShareTheme> = {
  nocturne: { bg: "#120f2e", ink: "#f4f1ff", muted: "#aba5d8", pop: "#c8ff3d", onPop: "#120f2e", shape: "#3a3194" },
  daybreak: { bg: "#ffefd9", ink: "#23140a", muted: "#6b5243", pop: "#c93508", onPop: "#ffffff", shape: "#f6c49a" },
  overclock: { bg: "#ff6b8f", ink: "#1a0710", muted: "#3d0a1b", pop: "#3a0ca3", onPop: "#ffffff", shape: "#ff86a5" },
  fleet: { bg: "#1634e8", ink: "#ffffff", muted: "#cdd4ff", pop: "#ffd43b", onPop: "#101a66", shape: "#0e25b3" },
  trail: { bg: "#0c3a2d", ink: "#ebfff5", muted: "#9fcab7", pop: "#ff8a3d", onPop: "#0c3a2d", shape: "#144f3d" },
  sunday: { bg: "#ffd84d", ink: "#1b1400", muted: "#5a4700", pop: "#6a1fff", onPop: "#ffffff", shape: "#f2b600" },
  studio: { bg: "#161214", ink: "#f7f0f0", muted: "#b3a7a9", pop: "#ff5c82", onPop: "#161214", shape: "#3d2f34" },
};

export interface Persona {
  id: string;
  /** Archetype name, set huge. The renderer breaks it after "The". */
  name: string;
  /** One dry line about the habit, never about the person. */
  line: string;
  theme: ShareThemeId;
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

export function personaSignals(r: WrappedReport) {
  const hourTotal = Math.max(1, sum(r.hours));
  const at = (hs: number[]) => sum(hs.map((h) => r.hours[h] ?? 0)) / hourTotal;
  const weekTotal = Math.max(1, sum(r.weekdays));
  const turns = r.totals.turns > 0 ? r.totals.turns : Number.POSITIVE_INFINITY;
  return {
    night: at([22, 23, 0, 1, 2, 3]),
    morning: at([5, 6, 7, 8]),
    weekend: ((r.weekdays[5] ?? 0) + (r.weekdays[6] ?? 0)) / weekTotal,
    automated: r.humansOnly ? 0 : (r.automated?.turns ?? 0) / turns,
    agents: r.agents.filter((a) => a.turns > 0).length,
    ratio: r.plan && r.plan.paid > 0 ? r.totals.cost / r.plan.paid : 0,
    longest: r.longestSession?.activeHours ?? 0,
    busiest: sum(r.hours) > 0 ? r.busiest.hour : null,
  };
}

/** First match wins; the rarest, most postable archetypes come first. */
export function pickPersona(r: WrappedReport): Persona {
  const s = personaSignals(r);
  const allTime = r.year === null;
  if (s.automated >= 0.35)
    return {
      id: "conductor",
      name: "The Conductor",
      line: allTime ? "You didn't write code. You ran a fleet." : "You didn't write code this year. You ran a fleet.",
      theme: "fleet",
    };
  if (s.ratio >= 5) {
    const times = formatRatio(s.ratio);
    return {
      id: "arbitrageur",
      name: "The Arbitrageur",
      line: `Your plan paid for itself ${times} times over. The house noticed.`,
      theme: "overclock",
    };
  }
  if (s.night >= 0.3 || (s.busiest !== null && (s.busiest >= 22 || s.busiest <= 3)))
    return {
      id: "night-shift",
      name: "The Night Shift",
      line: "Your best ideas showed up after 10 pm. So did your agents.",
      theme: "nocturne",
    };
  if (s.morning >= 0.22 || (s.busiest !== null && s.busiest >= 5 && s.busiest <= 8))
    return { id: "early-commit", name: "The Early Commit", line: "Shipping before the coffee kicked in.", theme: "daybreak" };
  if (s.agents >= 3)
    return {
      id: "polyglot",
      name: "The Polyglot",
      line: `${s.agents} agents, one keyboard. None of them know about the others.`,
      theme: "fleet",
    };
  if (s.longest >= 6)
    return {
      id: "marathoner",
      name: "The Marathoner",
      line: `${hoursValue(s.longest)} hours in one sitting. The agent never asked for a break.`,
      theme: "trail",
    };
  if (s.weekend >= 0.3)
    return {
      id: "weekend",
      name: "The Weekend Shipper",
      line: "Weekdays were for meetings. Saturdays were for shipping.",
      theme: "sunday",
    };
  return {
    id: "steady",
    name: "The Steady Hand",
    line: allTime ? "Same terminal, same hours. Quietly relentless." : "Same terminal, same hours, all year. Quietly relentless.",
    theme: "studio",
  };
}

// ---------------------------------------------------------------------------------------------------------
// Number formats (spec section 1)

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const WEEKDAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const ok = (n: number | null | undefined): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;

/** $4,218 from $10 up (whole dollars), $7.40 below. Callers never pass 0. */
export function shareDollars(n: number): string {
  if (n >= 10) return `$${Math.round(n).toLocaleString("en-US")}`;
  return `$${(Math.max(0.01, Math.round(n * 100) / 100)).toFixed(2)}`;
}

/** 48.2M, 1.3B, 912K: one decimal under 100, none from 100 up. Below 10,000 the full number with separators. */
export function shareCount(n: number): string {
  const unit = (x: number, s: string) => `${x >= 100 ? Math.round(x) : (Math.round(x * 10) / 10).toString()}${s}`;
  if (n >= 1e12) return unit(n / 1e12, "T");
  if (n >= 1e9) return unit(n / 1e9, "B");
  if (n >= 1e6) return unit(n / 1e6, "M");
  if (n >= 1e4) return unit(n / 1e3, "K");
  return Math.round(n).toLocaleString("en-US");
}

/** 11 pm, 9 am, 12 am for midnight, 12 pm for noon. */
export function shareHour(h: number): string {
  return `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? "am" : "pm"}`;
}

function formatRatio(r: number): string {
  return r >= 10 ? String(Math.round(r)) : (Math.round(r * 10) / 10).toString();
}

function hoursValue(h: number): string {
  return h >= 10 ? `${Math.round(h)}` : (Math.round(h * 10) / 10).toString();
}

/** "2026-09-22" to "Sep 22". */
export function shareDate(d: string): string | null {
  const m = /^\d{4}-(\d{2})-(\d{2})/.exec(d);
  if (!m) return null;
  const month = Number(m[1]);
  const day = Number(m[2]);
  return month >= 1 && month <= 12 && day >= 1 ? `${MONTHS[month - 1]} ${day}` : null;
}

/** claude-opus-4-5 to Opus 4.5, claude-3-5-sonnet-20241022 to Sonnet 3.5, gpt-5-codex to GPT-5 Codex, o4-mini stays lowercase. Display only. */
export function shareModelName(m: string): string {
  const trimmed = m.trim();
  if (!trimmed) return "";
  const base = (trimmed.split("/").pop() ?? trimmed)
    .replace(/-\d{4}-\d{2}-\d{2}(?=-|$)/g, "")
    .replace(/-\d{8}(?=-|$)/g, "")
    .replace(/-(?:0[1-9]|1[0-2])-\d{4}(?=-|$)/g, "")
    .replace(/-(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])(?=-|$)/g, "")
    .replace(/-(?:experimental|beta|latest)(?=-|$)/gi, "");
  if (!base) return "";
  // OpenAI o-series (o1, o3, o3-mini, o4-mini, o3-pro) stays lowercase.
  if (/^o\d+(?:-|$)/i.test(base)) return base.toLowerCase();

  const claude = base.startsWith("claude-");
  const parts = (claude ? base.slice("claude-".length) : base).split("-").filter(Boolean);
  if (!parts.length) return trimmed;
  const cap = (p: string) => p[0].toUpperCase() + p.slice(1);
  if (parts[0] === "gpt")
    return `GPT-${parts
      .slice(1)
      .map((p, i) => (i === 0 ? p : cap(p)))
      .join(" ")}`;

  // Legacy Claude IDs put the version before the family ("3-5-sonnet" -> "Sonnet 3.5").
  if (claude && /^\d+$/.test(parts[0])) {
    const firstWord = parts.findIndex((p) => !/^\d+$/.test(p));
    if (firstWord > 0) {
      const ver = parts.slice(0, firstWord).join(".");
      const tail = parts.slice(firstWord).map((p) => (/^\d+$/.test(p) ? p : cap(p)));
      return [tail[0], ver, ...tail.slice(1)].filter(Boolean).join(" ");
    }
  }

  const out: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (/^\d+$/.test(p)) {
      const nums = [p];
      while (i + 1 < parts.length && /^\d+$/.test(parts[i + 1])) nums.push(parts[++i]);
      out.push(nums.join("."));
    } else {
      out.push(i === 0 ? cap(p) : /^\d/.test(p) ? p : cap(p));
    }
  }
  return out.join(" ");
}

// ---------------------------------------------------------------------------------------------------------
// Facts: what a card may say, already filtered for missing data

export interface ShareStat {
  id: string;
  value: string;
  label: string;
}

export interface ShareFacts {
  persona: Persona;
  theme: ShareTheme;
  /** "Agent Wrapped 2026" (no year for an all-time report). */
  kicker: string;
  year: number | null;
  /** The one sentence, longest first preference: roast lines that pass the filters, then the persona line. */
  sentences: string[];
  /** The big number, or null when the report has nothing to show (then no card should be made). */
  hero: { value: string; label: string; kind: "dollars" | "tokens" | "turns" | "conversations" } | null;
  /** True when dollars are a floor (some turns had no price). */
  atLeast: boolean;
  /** Plan badge text, longest first; null without a plan. */
  badge: string[] | null;
  /** Square label suffix for the plan: "21× your plan". */
  planShort: string | null;
  /** Stat candidates in priority order. */
  stats: ShareStat[];
  /** Busiest hour, null when there is no hourly data. */
  peak: { hour: number; label: string } | null;
  hours: number[];
  /** Harness names with activity, for captions. */
  agents: string[];
  turns: number;
  tokens: number;
}

/** A roast line that quotes a prompt (or, with redact, mentions one) never goes on a card. */
function roastAllowed(line: string, r: WrappedReport, redact: boolean): boolean {
  if (/[“”"]/.test(line)) return false;
  const p = r.topPrompt?.text;
  if (p && p !== "[hidden]" && p.length >= 3 && line.toLowerCase().includes(p.toLowerCase())) return false;
  if (redact && /prompt/i.test(line)) return false;
  return true;
}

export function shareFacts(r: WrappedReport, opts: { redact?: boolean } = {}): ShareFacts {
  const persona = pickPersona(r);
  const theme = SHARE_THEMES[persona.theme];
  const cost = r.totals.cost;
  const tokens = r.totals.tokens.total;
  const turns = r.totals.turns;
  const conversations = r.cursor?.conversations ?? 0;
  const atLeast = (r.unpricedTurns ?? 0) > 0 || r.agents.some((a) => (a.unpricedTurns ?? 0) > 0);

  let hero: ShareFacts["hero"] = null;
  if (ok(cost)) hero = { value: shareDollars(cost), label: atLeast ? "at least, at API prices" : "spent at API prices", kind: "dollars" };
  else if (ok(tokens)) hero = { value: shareCount(tokens), label: "tokens through your agents", kind: "tokens" };
  else if (ok(turns)) hero = { value: shareCount(turns), label: "turns with your agents", kind: "turns" };
  else if (ok(conversations)) hero = { value: shareCount(conversations), label: "conversations with Cursor", kind: "conversations" };

  // Plan badge: only with a plan, a price paid, and dollars to compare.
  let badge: string[] | null = null;
  let planShort: string | null = null;
  const plan = r.plan;
  if (plan && ok(plan.paid) && ok(cost)) {
    const ratio = cost / plan.paid;
    const paid = shareDollars(plan.paid);
    if (ratio >= 1) {
      const x = `${formatRatio(ratio)}×`;
      badge = [`Paid ${paid} flat. Got ${x} back.`, `Got ${x} back on ${paid}.`, `${x} back`];
      planShort = `${x} your plan`;
    } else {
      const pct = Math.round(ratio * 100);
      if (pct > 0) {
        badge = [`Paid ${paid} flat. Used ${pct}% of it.`, `Used ${pct}% of ${paid}.`, `Used ${pct}%`];
        planShort = `${pct}% of your plan`;
      }
    }
  }

  const stats: ShareStat[] = [];
  const active = r.agents.filter((a) => a.turns > 0).sort((a, b) => b.turns - a.turns);
  if (active.length && ok(turns)) {
    const top = active[0];
    const from = top.range?.from;
    const late = r.year && from && from > `${r.year}-01-31` ? shareDate(from) : null;
    const share = Math.round((top.turns / turns) * 100);
    if (late || share > 0)
      stats.push({ id: "harness", value: AGENT_LABEL[top.agent] ?? top.agent, label: late ? `since ${late}` : `${share}% of turns` });
  }
  const auto = r.automated;
  if (auto && !r.humansOnly && ok(turns) && auto.turns / turns >= 0.1)
    stats.push({ id: "automated", value: `${Math.round((auto.turns / turns) * 100)}%`, label: "run by your agents" });
  if (ok(r.totals.activeDays)) stats.push({ id: "days", value: r.totals.activeDays.toLocaleString("en-US"), label: "days active" });
  if (r.streak.days >= 2) stats.push({ id: "streak", value: r.streak.days.toLocaleString("en-US"), label: "day streak" });
  const ls = r.longestSession;
  if (ls && ls.activeHours >= 0.5) stats.push({ id: "longest", value: `${hoursValue(ls.activeHours)} h`, label: "longest session" });
  const topModel =
    r.models.find((m) => m.turns > 0)?.model ??
    Object.entries(r.cursor?.models ?? {})
      .filter(([, n]) => n > 0)
      .sort((a, b) => b[1] - a[1])[0]?.[0];
  if (topModel && topModel !== "unknown" && topModel !== "default")
    stats.push({ id: "model", value: shareModelName(topModel), label: "top model" });
  if (r.busiest.weekday !== null && sum(r.weekdays) > 0 && WEEKDAY_NAMES[r.busiest.weekday])
    stats.push({ id: "weekday", value: WEEKDAY_NAMES[r.busiest.weekday], label: "busiest day" });
  if (ok(r.totals.sessions)) stats.push({ id: "sessions", value: r.totals.sessions.toLocaleString("en-US"), label: "sessions" });
  if (r.repos && r.repos.count >= 2) stats.push({ id: "projects", value: r.repos.count.toLocaleString("en-US"), label: "projects" });
  const first = r.firstSession?.date ? shareDate(r.firstSession.date) : null;
  if (first) stats.push({ id: "first", value: first, label: "first session" });

  const normalizeAmPm = (s: string) => s.replace(/\b(1[0-2]|[1-9]) (AM|PM)\b/g, (_, n, ap) => `${n} ${ap.toLowerCase()}`);
  const peak = sum(r.hours) > 0 && r.busiest.hour !== null ? { hour: r.busiest.hour, label: shareHour(r.busiest.hour) } : null;
  const sentences = [...r.roast.filter((l) => l && roastAllowed(l, r, !!opts.redact)).map(normalizeAmPm), persona.line];

  return {
    persona,
    theme,
    kicker: r.year ? `Agent Wrapped ${r.year}` : "Agent Wrapped",
    year: r.year,
    sentences,
    hero,
    atLeast,
    badge,
    planShort,
    stats,
    peak,
    hours: r.hours.length === 24 ? r.hours : Array.from({ length: 24 }, (_, i) => r.hours[i] ?? 0),
    agents: active.map((a) => AGENT_LABEL[a.agent] ?? a.agent).concat(!active.length && ok(conversations) ? ["Cursor"] : []),
    turns,
    tokens,
  };
}

// ---------------------------------------------------------------------------------------------------------
// Text measurement without a canvas. Advance widths per 1000 em, measured from the bundled fonts with
// packages/cli/src/share/gen-metrics.ts. Kerning is left out (it only tightens), so these are upper bounds.

const CHARS = " !\"#$%&'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~“”‘’…·×–";
const ADV: Record<number, string> = {
  500: "246,266,317,613,630,947,756,159,305,290,395,516,165,339,196,354,656,320,583,595,595,600,646,494,646,641,207,188,516,516,516,413,952,671,666,671,691,599,578,706,709,275,358,666,508,909,747,716,629,719,660,641,553,718,657,957,653,600,560,315,342,300,547,578,283,567,618,555,617,570,380,589,608,260,266,561,257,913,608,604,618,617,411,535,380,599,547,827,534,591,500,353,260,331,516,346,346,176,176,706,196,516,521",
  600: "238,278,338,619,636,962,755,168,313,303,415,522,181,345,215,357,661,333,593,600,609,605,651,501,651,646,225,204,522,522,522,417,969,685,674,675,695,610,586,713,716,284,366,676,508,924,761,719,637,721,669,646,561,723,665,972,675,621,565,320,349,309,559,566,283,576,628,560,628,576,389,595,619,268,273,575,266,929,619,607,628,628,423,539,389,610,559,845,552,596,512,351,265,336,522,372,372,190,190,735,215,522,529",
  700: "231,291,360,626,641,977,755,177,321,316,436,528,196,352,233,361,665,347,603,606,623,610,657,509,656,652,244,220,528,528,528,421,987,698,683,680,700,621,593,721,723,294,374,687,509,939,776,722,646,723,678,652,570,728,674,986,697,641,570,324,357,319,572,555,283,586,638,565,638,581,398,601,631,277,281,590,274,946,631,609,638,638,434,544,397,622,572,863,569,602,525,349,271,342,528,399,399,204,204,765,233,528,537",
  800: "223,303,381,633,647,992,754,187,329,329,456,534,212,359,252,365,670,360,613,611,638,615,662,517,661,658,262,237,534,534,534,425,1004,712,692,685,705,632,601,729,730,303,382,697,509,955,790,725,654,726,688,658,579,733,682,1001,719,662,576,329,365,329,585,543,283,595,648,571,649,587,408,607,643,286,288,605,283,963,643,612,648,649,446,549,406,634,585,881,587,608,537,347,277,347,534,426,426,219,219,795,252,534,545",
};
const MONO_ADV = 600;
const TABLE: Record<number, Map<string, number>> = {};
for (const [w, row] of Object.entries(ADV)) {
  const nums = row.split(",").map(Number);
  TABLE[Number(w)] = new Map([...CHARS].map((c, i) => [c, nums[i]]));
}

export type ShareWeight = 500 | 600 | 700 | 800;

/** Width in px of one line of text as the card sets it. Unknown characters count as a wide 0.8em. */
export function shareTextWidth(s: string, size: number, weight: ShareWeight, opts: { mono?: boolean; spacing?: number } = {}): number {
  const chars = [...s];
  let units = 0;
  if (opts.mono) units = chars.length * MONO_ADV;
  else {
    const t = TABLE[weight] ?? TABLE[800];
    for (const c of chars) units += t.get(c === " " ? " " : c) ?? 800;
  }
  return (units / 1000) * size * 1.01 + (opts.spacing ?? 0) * Math.max(0, chars.length - 1);
}

/** Largest whole size from max down to min at which s fits maxWidth, or null. */
export function fitSize(s: string, maxWidth: number, max: number, min: number, weight: ShareWeight, spacingEm = 0): number | null {
  for (let size = max; size >= min; size--) {
    if (shareTextWidth(s, size, weight, { spacing: size * spacingEm }) <= maxWidth) return size;
  }
  return null;
}

/** Greedy word wrap by measured width. Null when it needs more than maxLines or a word is wider than a line. */
export function wrapLines(text: string, size: number, weight: ShareWeight, maxWidth: number, maxLines: number): string[] | null {
  // Keep a number with the word after it ("1,178 times").
  const words = text
    .replace(/(\d) (?=\S)/g, "$1 ")
    .split(/[ \t\n]+/)
    .filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (shareTextWidth(next, size, weight) <= maxWidth) cur = next;
    else {
      if (!cur || shareTextWidth(w, size, weight) > maxWidth) return null;
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines.length && lines.length <= maxLines ? lines : null;
}

/** wrapLines, then narrower until just before it needs another line, so the last line is not one lonely word. */
export function wrapBalanced(text: string, size: number, weight: ShareWeight, maxWidth: number, maxLines: number): string[] | null {
  const lines = wrapLines(text, size, weight, maxWidth, maxLines);
  if (!lines || lines.length < 2 || shareTextWidth(lines[lines.length - 1], size, weight) > maxWidth * 0.35) return lines;
  let best = lines;
  for (let w = maxWidth - 8; w >= maxWidth * 0.6; w -= 8) {
    const next = wrapLines(text, size, weight, w, lines.length);
    if (!next) break;
    best = next;
  }
  return best;
}

// ---------------------------------------------------------------------------------------------------------
// Layouts (spec sections 3 to 5). Coordinates are text baselines unless noted.

interface Layout {
  margin: number;
  floor: number;
  kicker: { size: number; y: number };
  name: { size: number; min: number; step: number; y: number; width: number };
  sentence: { size: number; step: number; y: number; lines: number; width: number };
  dial: {
    cx: number;
    cy: number;
    r: number;
    inner: number;
    min: number;
    max: number;
    stroke: number;
    hour: number;
    hourY: number;
    label: number;
    labelY: number;
  };
  hero: { size: number; min: number; width: number; y: number };
  heroLabel: { size: number; y: number; lines: number; step: number; width: number };
  badge?: { h: number; top: number; text: number; pad: number; centerX?: number; maxWidth: number };
  stats?: {
    xs: number[];
    width: number;
    value: number;
    valueMin: number;
    valueY: number;
    label: number;
    labelY: number;
    noBadgeShift: number;
  };
  footer: { y: number; command: number; url?: number; commandRight?: boolean };
}

const LAYOUTS: Record<ShareFormat, Layout> = {
  story: {
    margin: 96,
    floor: 28,
    kicker: { size: 40, y: 280 },
    name: { size: 128, min: 96, step: 112, y: 396, width: 888 },
    sentence: { size: 42, step: 52, y: 578, lines: 3, width: 888 },
    dial: { cx: 540, cy: 902, r: 172, inner: 96, min: 14, max: 54, stroke: 12, hour: 48, hourY: 908, label: 28, labelY: 942 },
    hero: { size: 184, min: 120, width: 888, y: 1294 },
    heroLabel: { size: 36, y: 1348, lines: 1, step: 44, width: 888 },
    badge: { h: 68, top: 1384, text: 34, pad: 32, maxWidth: 888 },
    stats: { xs: [96, 404, 712], width: 276, value: 50, valueMin: 38, valueY: 1520, label: 28, labelY: 1560, noBadgeShift: 84 },
    footer: { y: 1624, command: 28, url: 26 },
  },
  wide: {
    margin: 64,
    floor: 24,
    kicker: { size: 28, y: 104 },
    name: { size: 84, min: 60, step: 80, y: 190, width: 604 },
    sentence: { size: 30, step: 38, y: 322, lines: 2, width: 604 },
    dial: { cx: 938, cy: 256, r: 152, inner: 80, min: 14, max: 50, stroke: 12, hour: 40, hourY: 264, label: 24, labelY: 294 },
    hero: { size: 130, min: 88, width: 620, y: 500 },
    heroLabel: { size: 26, y: 540, lines: 1, step: 32, width: 620 },
    badge: { h: 56, top: 478, text: 28, pad: 24, centerX: 938, maxWidth: 2 * (1200 - 64 - 938) },
    stats: { xs: [744, 964], width: 200, value: 44, valueMin: 34, valueY: 590, label: 24, labelY: 620, noBadgeShift: 0 },
    footer: { y: 620, command: 24 },
  },
  square: {
    margin: 88,
    floor: 28,
    kicker: { size: 34, y: 150 },
    name: { size: 112, min: 84, step: 104, y: 272, width: 904 },
    sentence: { size: 38, step: 48, y: 452, lines: 2, width: 904 },
    dial: { cx: 808, cy: 768, r: 140, inner: 70, min: 14, max: 52, stroke: 10, hour: 38, hourY: 778, label: 28, labelY: 808 },
    hero: { size: 170, min: 104, width: 520, y: 840 },
    heroLabel: { size: 32, y: 892, lines: 2, step: 40, width: 520 },
    footer: { y: 1010, command: 28, url: 26 },
  },
};

export interface ShareSvgOptions {
  /** Leave out anything that mentions a prompt. Prompt text itself never appears on a card. */
  redact?: boolean;
}

/** A self-contained SVG share image. Fonts are named, not embedded: register them where you rasterize. */
export function renderShareSvg(r: WrappedReport, format: ShareFormat, opts: ShareSvgOptions = {}): string {
  const L = LAYOUTS[format];
  if (!L) throw new Error(`Unknown share format: ${format}`);
  const { width: W, height: H } = SHARE_FORMATS[format];
  const f = shareFacts(r, opts);
  const t = f.theme;
  const P = L.margin;
  const out: string[] = [];
  const num = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

  const text = (
    x: number,
    y: number,
    s: string,
    a: { size: number; weight: ShareWeight; fill: string; anchor?: "start" | "middle" | "end"; mono?: boolean; spacing?: number },
  ) =>
    out.push(
      `<text x="${num(x)}" y="${num(y)}" font-family="${a.mono ? SHARE_MONO : SHARE_SANS}" font-size="${a.size}" font-weight="${a.weight}" fill="${a.fill}"${a.anchor && a.anchor !== "start" ? ` text-anchor="${a.anchor}"` : ""}${a.spacing ? ` letter-spacing="${num(a.spacing)}"` : ""}>${esc(s)}</text>`,
    );

  // Kicker.
  text(P, L.kicker.y, f.kicker, { size: L.kicker.size, weight: 700, fill: t.muted });

  // Archetype, two lines, broken after "The". Both lines share one size; -3% tracking.
  // Measure without tracking credit because some SVG rasterizers ignore negative letter-spacing.
  const rest = f.persona.name.replace(/^The\s+/, "");
  const nameLines = rest === f.persona.name ? [f.persona.name] : ["The", rest];
  const nameSize = Math.min(...nameLines.map((l) => fitSize(l, L.name.width, L.name.size, L.name.min, 800, 0) ?? L.name.min)) || L.name.min;
  nameLines.forEach((l, i) =>
    text(P - nameSize * 0.04, L.name.y + i * L.name.step, l, { size: nameSize, weight: 800, fill: t.ink, spacing: -nameSize * 0.03 }),
  );

  // One sentence: the first roast line that fits, else the persona line (always short enough).
  let sentence: string[] | null = null;
  for (const s of f.sentences) {
    sentence = wrapBalanced(s, L.sentence.size, 600, L.sentence.width, L.sentence.lines);
    if (sentence) break;
  }
  sentence?.forEach((l, i) => text(P, L.sentence.y + i * L.sentence.step, l, { size: L.sentence.size, weight: 600, fill: t.ink }));

  // The dial.
  if (f.peak) {
    const d = L.dial;
    out.push(`<circle cx="${d.cx}" cy="${d.cy}" r="${d.r}" fill="${t.shape}"/>`);
    const busiest = Math.max(...f.hours);
    const spokes: string[] = [];
    let peakSpoke = "";
    f.hours.forEach((v, h) => {
      const a = ((h * 15 - 90) * Math.PI) / 180;
      const len = v > 0 ? d.min + ((d.max - d.min) * v) / busiest : 0;
      const x1 = d.cx + Math.cos(a) * d.inner;
      const y1 = d.cy + Math.sin(a) * d.inner;
      const x2 = d.cx + Math.cos(a) * (d.inner + len);
      const y2 = d.cy + Math.sin(a) * (d.inner + len);
      const line = `x1="${num(x1)}" y1="${num(y1)}" x2="${num(x2)}" y2="${num(y2)}"`;
      if (h === f.peak!.hour && v > 0)
        peakSpoke = `<line ${line} stroke="${t.pop}" stroke-width="${d.stroke + 4}" stroke-linecap="round"/>`;
      else spokes.push(`<line ${line}/>`);
    });
    out.push(`<g stroke="${t.muted}" stroke-opacity="0.55" stroke-width="${d.stroke}" stroke-linecap="round">${spokes.join("")}</g>`);
    if (peakSpoke) out.push(peakSpoke);
    // The centre text stays clear of the spokes' round caps: it shrinks to fit the free disc at its rows, and below
    // the text floor it is dropped (spec: drop, never go under the floor). The hour always fits; on the square,
    // "peak hour" at 28px does not, so the square shows the hour alone.
    const clear = d.inner - (d.stroke + 4) / 2 - 2;
    const centred = (s: string, y: number, size: number, weight: ShareWeight, fill: string) => {
      for (let z = size; z >= L.floor; z--) {
        const dy = Math.max(Math.abs(y - z * 0.72 - d.cy), Math.abs(y + z * 0.2 - d.cy));
        if (dy < clear && shareTextWidth(s, z, weight) <= 2 * Math.sqrt(clear * clear - dy * dy))
          return text(d.cx, y, s, { size: z, weight, fill, anchor: "middle" });
      }
    };
    centred(f.peak.label, d.hourY, d.hour, 700, t.ink);
    centred("peak hour", d.labelY, d.label, 600, t.muted);
    // Cardinal clock marks outside the disc so viewers immediately read the 24-hour layout (midnight at top).
    const mark = L.floor;
    const gap = 10;
    text(d.cx, d.cy - d.r - gap, "12a", { size: mark, weight: 600, fill: t.muted, anchor: "middle" });
    text(d.cx + d.r + gap, d.cy + mark * 0.36, "6a", { size: mark, weight: 600, fill: t.muted, anchor: "start" });
    text(d.cx, d.cy + d.r + gap + mark * 0.72, "12p", { size: mark, weight: 600, fill: t.muted, anchor: "middle" });
    text(d.cx - d.r - gap, d.cy + mark * 0.36, "6p", { size: mark, weight: 600, fill: t.muted, anchor: "end" });
  }

  // When a story card has no hourly dial (e.g. Cursor-only), pull the lower block up to avoid a blank middle void.
  const noDialShift = format === "story" && !f.peak ? 220 : 0;

  // Hero number and its label.
  if (f.hero) {
    const size = fitSize(f.hero.value, L.hero.width, L.hero.size, L.hero.min, 800, 0) ?? L.hero.min;
    text(P - size * 0.03, L.hero.y - noDialShift, f.hero.value, { size, weight: 800, fill: t.ink, spacing: -size * 0.03 });
    let label = f.hero.label;
    if (format === "square" && f.planShort && f.hero.kind === "dollars")
      label = `${f.atLeast ? "at least, at API prices" : "at API prices"}, ${f.planShort}`;
    const hl = L.heroLabel;
    const lines = wrapLines(label, hl.size, 600, hl.width, hl.lines) ??
      wrapLines(f.hero.label, hl.size, 600, hl.width, hl.lines) ?? [f.hero.label];
    lines.forEach((l, i) => text(P, hl.y - noDialShift + i * hl.step, l, { size: hl.size, weight: 600, fill: t.muted }));
  }

  // Plan badge (story and wide).
  let badgeShown = false;
  if (L.badge && f.badge) {
    const b = L.badge;
    for (const s of f.badge) {
      const size = fitSize(s, b.maxWidth - 2 * b.pad, b.text, L.floor, 700);
      if (!size) continue;
      const w = Math.ceil(shareTextWidth(s, size, 700) + 2 * b.pad);
      const x = b.centerX !== undefined ? b.centerX - w / 2 : P;
      const top = b.top - noDialShift;
      out.push(`<rect x="${num(x)}" y="${top}" width="${w}" height="${b.h}" rx="${b.h / 2}" fill="${t.pop}"/>`);
      // Baseline about 0.35em under the pill's middle centres Bricolage's cap height.
      text(x + w / 2, top + b.h / 2 + size * 0.36, s, { size, weight: 700, fill: t.onPop, anchor: "middle" });
      badgeShown = true;
      break;
    }
  }

  // Stat row: each slot takes the next stat whose value and label fit its column.
  if (L.stats) {
    const s = L.stats;
    const shift = (badgeShown ? 0 : s.noBadgeShift) + noDialShift;
    const queue = [...f.stats];
    for (const x of s.xs) {
      const colW = s.width - 24;
      while (queue.length) {
        const st = queue.shift()!;
        const vs = fitSize(st.value, colW, s.value, s.valueMin, 700);
        const ls = fitSize(st.label, colW, s.label, L.floor, 600);
        if (!vs || !ls) continue;
        text(x, s.valueY - shift, st.value, { size: vs, weight: 700, fill: t.ink });
        text(x, s.labelY - shift, st.label, { size: ls, weight: 600, fill: t.muted });
        break;
      }
    }
  }

  // Footer: the command (mono), and the landing URL on story and square.
  text(P, L.footer.y, SHARE_RUN, { size: L.footer.command, weight: 500, fill: t.muted, mono: true });
  if (L.footer.url) text(W - P, L.footer.y, SHARE_URL, { size: L.footer.url, weight: 600, fill: t.muted, anchor: "end" });

  const aria = [f.kicker, f.persona.name, sentence?.join(" "), f.hero ? `${f.hero.value} ${f.hero.label}` : null]
    .filter(Boolean)
    .join(". ");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(aria)}"><rect width="${W}" height="${H}" fill="${t.bg}"/>${out.join("")}</svg>`;
}

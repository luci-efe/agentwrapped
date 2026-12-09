// The terminal story as data: which slides a report earns and what each one says.
// Pure: no Ink, no colour, no clock. Every slide reads only fields that are present and non-empty;
// a slide whose stat is missing is left out, and a chapter left empty drops its question slide too.

import {
  AGENT_LABEL,
  type CutLine,
  shareCount,
  shareDate,
  shareDollars,
  shareFacts,
  shareHour,
  shareModelName,
  type WrappedReport,
} from "@agentwrapped/core";
import type { Chapter } from "./theme";

export type HeroKind = "int" | "dollars" | "count" | "hours" | "ratio" | "pct";

export interface HeroBlock {
  t: "hero";
  value: number;
  kind: HeroKind;
  /** Bold text before the digits, top-aligned: "$". */
  prefix?: string;
  /** Bold text after the digits, top-aligned: "× back", "%". */
  suffix?: string;
  /** Bold line under the digits. A count's scale word ("billion") is put in front of it. */
  unit: string;
}

export type Block =
  | { t: "kicker"; text: string }
  | { t: "headline"; text: string }
  | { t: "lede"; text: string }
  | { t: "quip"; text: string }
  | { t: "big"; text: string }
  | { t: "quote"; text: string }
  | { t: "chip"; text: string }
  | HeroBlock
  | { t: "rows"; rows: { value: string; label: string; chip?: string }[] }
  | { t: "bars"; rows: { label: string; value: number; display: string; note?: string }[] }
  | { t: "list"; rows: { label: string; value: string; note?: string }[] }
  | { t: "meter"; filled: number; total: number }
  | { t: "hours"; values: number[]; peak: number }
  | { t: "months"; values: number[]; peak: number }
  | { t: "tiles"; tiles: { title: string; lines: string[] }[] }
  | {
      t: "card";
      kicker: string;
      name: string;
      /** Runner-up archetype as a modifier ("After Hours"), or null. */
      side: string | null;
      /** Rare stamp ("DAY ONE"), or null. */
      stamp: string | null;
      sentence: string | null;
      hero: HeroBlock | null;
      stats: { value: string; label: string }[];
      badge: string | null;
    };

export interface Slide {
  id: string;
  chapter: Chapter;
  /** question: a chapter's opening question, painted with no border. card: the final summary. */
  kind: "question" | "stat" | "card";
  blocks: Block[];
}

export interface SlideOptions {
  /** Prompt text stays off every slide (the report may already say "[hidden]"). */
  redact?: boolean;
}

const MONTH_LONG = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const WEEKDAY_LONG = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** A finite number above zero. */
const ok = (n: number | null | undefined): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;
const sum = (xs: number[]) => xs.reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0);
const int = (n: number) => Math.round(n).toLocaleString("en-US");
const label = (agent: string) => (AGENT_LABEL as Record<string, string>)[agent] ?? agent;
/** Full number with separators under a million, then 48.2M / 1.3B. */
const big = (n: number) => (n >= 1e6 ? shareCount(n) : int(n));
const plural = (n: number, one: string, many = `${one}s`) => (Math.round(n) === 1 ? one : many);

function parseDay(d: string | null | undefined): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d ?? "");
  if (!m) return null;
  const date = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return Number.isNaN(date.getTime()) ? null : date;
}

/** "January 6". */
export function longDate(d: string | null | undefined): string | null {
  const date = parseDay(d);
  return date ? `${MONTH_LONG[date.getUTCMonth()]} ${date.getUTCDate()}` : null;
}

/** "Thursday, April 9". */
export function weekdayDate(d: string | null | undefined): string | null {
  const date = parseDay(d);
  if (!date) return null;
  return `${WEEKDAY_LONG[(date.getUTCDay() + 6) % 7]}, ${MONTH_LONG[date.getUTCMonth()]} ${date.getUTCDate()}`;
}

/** "6.5" under 10, whole from 10 up. */
export function hoursText(h: number): string {
  return h >= 10 ? `${Math.round(h)}` : (Math.round(h * 10) / 10).toString();
}

/** Hour quips, from the web story. */
export function hourQuip(h: number): string {
  if (h <= 4) return "The 2 am shift. Nobody else is reviewing this.";
  if (h <= 8) return "Early. The agent did not need coffee.";
  if (h <= 11) return "Morning push.";
  if (h <= 13) return "Lunch happened at the keyboard.";
  if (h <= 17) return "Peak hours. This is when the bills grow.";
  if (h <= 21) return "Overtime, with company.";
  return "One more prompt before bed.";
}

/**
 * Digits and scale word for a hero number. The format follows the final value, so a count-up from 0 keeps
 * the same shape ("0.4" billion on the way to "2.6" billion).
 */
export function heroText(value: number, kind: HeroKind, final = value): { digits: string; word: string | null } {
  const v = Math.max(0, Number.isFinite(value) ? value : 0);
  switch (kind) {
    case "dollars":
      return { digits: final >= 10 ? int(v) : v.toFixed(2), word: null };
    case "count": {
      const scale = final >= 1e9 ? [1e9, "billion"] : final >= 1e6 ? [1e6, "million"] : null;
      if (!scale) return { digits: int(v), word: null };
      const x = v / (scale[0] as number);
      const big = final / (scale[0] as number) >= 100;
      return { digits: big ? int(x) : (Math.round(x * 10) / 10).toFixed(1), word: scale[1] as string };
    }
    case "hours":
      return { digits: final >= 10 ? `${Math.round(v)}` : (Math.round(v * 10) / 10).toFixed(1), word: null };
    case "ratio":
      return { digits: final >= 2 ? `${Math.floor(v)}` : (Math.floor(v * 10) / 10).toFixed(1), word: null };
    case "pct":
      return { digits: `${Math.round(v)}`, word: null };
    default:
      return { digits: int(v), word: null };
  }
}

/** The hero number as one line of text, for plain mode and the static summary. */
export function heroPlain(b: HeroBlock, withWord = true): string {
  const { digits, word: w } = heroText(b.value, b.kind);
  const word = withWord ? w : null;
  return `${b.prefix ?? ""}${digits}${b.suffix ? (b.suffix.startsWith("%") || b.suffix.startsWith("×") ? b.suffix : ` ${b.suffix}`) : ""}${word ? ` ${word}` : ""}`;
}

/** True when some turns had no price, so dollars are a floor. */
export function atLeast(r: WrappedReport): boolean {
  return (r.unpricedTurns ?? 0) > 0 || r.agents.some((a) => (a.unpricedTurns ?? 0) > 0);
}

/** "since Sep 22" when a harness's first day in scope is after January for a single-year report. */
export function sinceLabel(r: WrappedReport, from: string | null | undefined): string | null {
  if (!r.year || !from || from <= `${r.year}-01-31`) return null;
  const d = shareDate(from);
  return d ? `since ${d}` : null;
}

function teaseless(slides: Slide[]): boolean {
  return slides.every((s) => s.kind === "question");
}

/** Build the story for a report. */
export function buildSlides(r: WrappedReport, opts: SlideOptions = {}): Slide[] {
  const redact = !!opts.redact || r.topPrompt?.text === "[hidden]";
  const year = r.year;
  const cost = ok(r.totals.cost) ? r.totals.cost : 0;
  const turns = ok(r.totals.turns) ? r.totals.turns : 0;
  const tokens = ok(r.totals.tokens?.total) ? r.totals.tokens.total : 0;
  const prompts = ok(r.totals.prompts) ? r.totals.prompts : 0;
  const conversations = ok(r.cursor?.conversations) ? (r.cursor?.conversations ?? 0) : 0;
  const active = r.agents.filter((a) => ok(a.turns)).sort((a, b) => b.turns - a.turns);
  const floor = atLeast(r);

  const chapters: Record<Chapter, Slide[]> = { opening: [], volume: [], agents: [], time: [], words: [], money: [], roast: [], wrap: [] };
  const add = (chapter: Chapter, id: string, blocks: Block[], kind: Slide["kind"] = "stat") =>
    chapters[chapter].push({ id, chapter, kind, blocks });

  // Opening ---------------------------------------------------------------------------------------------
  add("opening", "intro", [
    { t: "kicker", text: year ? `Agent Wrapped ${year}` : "Agent Wrapped" },
    { t: "headline", text: year ? "A year of asking nicely." : "Every year of asking nicely." },
    { t: "quip", text: "Press → to start. Nothing left this machine." },
  ]);
  const fs = r.firstSession;
  const firstDate = longDate(fs?.date);
  if (fs && firstDate) {
    const blocks: Block[] = [
      { t: "kicker", text: "It started on" },
      { t: "big", text: fs.time ? `${firstDate}, ${fs.time.toLowerCase()}` : firstDate },
    ];
    const who = label(fs.agent);
    const prompt = !redact && fs.prompt && fs.prompt.trim() ? fs.prompt.trim() : null;
    if (prompt) blocks.push({ t: "lede", text: `You opened ${who} and typed:` }, { t: "quote", text: prompt });
    else blocks.push({ t: "lede", text: `You opened ${who}.` }, { t: "quip", text: "What you typed first stays between the two of you." });
    add("opening", "first", blocks);
  }

  // Volume ----------------------------------------------------------------------------------------------
  const stages: { value: string; label: string; chip?: string }[] = [];
  if (prompts) stages.push({ value: int(prompts), label: plural(prompts, "prompt from you.", "prompts from you."), chip: "Warming up" });
  if (turns) stages.push({ value: big(turns), label: plural(turns, "turn from them.", "turns from them."), chip: "That escalated" });
  if (tokens) stages.push({ value: shareCount(tokens), label: "tokens between you.", chip: "A small library" });
  if (conversations)
    stages.push({
      value: big(conversations),
      label: plural(conversations, "conversation in Cursor.", "conversations in Cursor."),
      chip: "Counted, not priced",
    });
  if (stages.length)
    add("volume", "volume", [
      { t: "lede", text: year ? "This year, you and your agents traded" : "You and your agents traded" },
      { t: "rows", rows: stages },
    ]);
  const sessions = ok(r.totals.sessions) ? r.totals.sessions : 0;
  const days = ok(r.totals.activeDays) ? r.totals.activeDays : 0;
  if (sessions) {
    const blocks: Block[] = [
      { t: "kicker", text: "You opened" },
      { t: "hero", value: sessions, kind: "int", unit: plural(sessions, "session.", "sessions.") },
    ];
    const perDay = days ? sessions / days : 0;
    blocks.push({
      t: "quip",
      text:
        perDay >= 1.05 ? `About ${hoursText(perDay)} on a day you showed up. Some of them are still open.` : "Some of them are still open.",
    });
    add("volume", "sessions", blocks);
  }
  if (days) {
    const total = year ? ((year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 366 : 365) : 0;
    const blocks: Block[] = [
      { t: "kicker", text: "You showed up on" },
      { t: "hero", value: days, kind: "int", unit: total ? `of ${total} days.` : plural(days, "day.", "days.") },
    ];
    if (total) blocks.push({ t: "meter", filled: Math.min(days, total), total });
    const from = shareDate(r.streak?.from ?? "");
    if (r.streak && r.streak.days >= 2 && from)
      blocks.push({ t: "quip", text: `Longest run: ${int(r.streak.days)} days in a row, from ${from}.` });
    add("volume", "days", blocks);
  }
  if (chapters.volume.length)
    chapters.volume.unshift({
      id: "volume-tease",
      chapter: "volume",
      kind: "question",
      blocks: [
        { t: "kicker", text: "Chapter one" },
        { t: "headline", text: "How much did you lean on them?" },
      ],
    });

  // Agents ----------------------------------------------------------------------------------------------
  if (active.length && turns) {
    const top = active[0];
    const blocks: Block[] = [
      { t: "kicker", text: "Your most-called agent" },
      { t: "big", text: label(top.agent) },
    ];
    const bars = active.map((a) => {
      const share = (a.turns / turns) * 100;
      return {
        label: label(a.agent),
        value: a.turns,
        display: share >= 1 ? `${Math.round(share)}%` : "<1%",
        note: sinceLabel(r, a.range?.from) ?? undefined,
      };
    });
    if (conversations) bars.push({ label: "Cursor", value: 0, display: `${shareCount(conversations)} chats`, note: "not in turns" });
    if (bars.length >= 2) {
      blocks.push({ t: "bars", rows: bars });
      const rest =
        active.length > 2 ? `The other ${active.length - 1} split the rest.` : `${label(active[1]?.agent ?? "cursor")} got the rest.`;
      blocks.push({ t: "quip", text: `${rest} Nobody is keeping score. Except this.` });
    } else {
      const since = sinceLabel(r, top.range?.from);
      blocks.push({ t: "lede", text: `Every one of your ${int(top.turns)} turns${since ? `, ${since}` : ""}.` });
      blocks.push({ t: "quip", text: "Loyal. Or you never checked what else was out there." });
    }
    add("agents", "agents", blocks);
  } else if (conversations) {
    add("agents", "agents", [
      { t: "kicker", text: "Your most-called agent" },
      { t: "big", text: "Cursor" },
      { t: "lede", text: `${int(conversations)} ${plural(conversations, "conversation", "conversations")}.` },
      { t: "quip", text: "Cursor keeps its tokens to itself, so this is the count, not the bill." },
    ]);
  }
  const models = r.models
    .filter((m) => ok(m.turns) && m.model && m.model !== "unknown")
    .sort((a, b) => b.turns - a.turns)
    .slice(0, 5);
  if (models.length >= 2) {
    add("agents", "models", [
      { t: "kicker", text: "Your top models" },
      {
        t: "list",
        rows: models.map((m) => ({
          label: shareModelName(m.model),
          value: m.turnShare >= 0.01 ? `${Math.round(m.turnShare * 100)}%` : "<1%",
          note: ok(m.cost) ? shareDollars(m.cost) : undefined,
        })),
      },
      { t: "quip", text: "Share of turns. Dollars at API list prices." },
    ]);
  } else if (!models.length && r.cursor) {
    const cm = Object.entries(r.cursor.models ?? {})
      .filter(([m, n]) => ok(n) && m !== "unknown" && m !== "default")
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);
    if (cm.length >= 2)
      add("agents", "models", [
        { t: "kicker", text: "Your top models in Cursor" },
        { t: "list", rows: cm.map(([m, n]) => ({ label: shareModelName(m), value: shareCount(n) })) },
        { t: "quip", text: "Conversations per model." },
      ]);
  }
  const auto = r.automated;
  if (auto && ok(auto.turns) && !r.humansOnly) {
    const blocks: Block[] = [
      { t: "kicker", text: "Not all of it was you" },
      { t: "hero", value: auto.turns, kind: "count", unit: plural(auto.turns, "turn run by your agents.", "turns run by your agents.") },
    ];
    const bits: string[] = [];
    if (ok(auto.sessions)) bits.push(`${int(auto.sessions)} ${plural(auto.sessions, "session", "sessions")} nobody typed into`);
    if (ok(auto.cost)) bits.push(`${shareDollars(auto.cost)} at API prices`);
    blocks.push({ t: "lede", text: `Bots and scripts working for you${bits.length ? `: ${bits.join(", ")}` : ""}.` });
    blocks.push({ t: "quip", text: "They count in the totals, not in your hours or streak. Run with --humans-only to drop them." });
    if (turns && auto.turns / turns >= 0.1) blocks.push({ t: "chip", text: `${Math.round((auto.turns / turns) * 100)}% of all turns` });
    add("agents", "automated", blocks);
  }
  const tiles: { title: string; lines: string[] }[] = [];
  for (const a of active.slice(0, 3)) {
    const lines = [`${big(a.turns)} ${plural(a.turns, "turn", "turns")}`];
    if (ok(a.sessions)) lines.push(`${big(a.sessions)} ${plural(a.sessions, "session", "sessions")}`);
    if (ok(a.cost)) lines.push(shareDollars(a.cost));
    tiles.push({ title: label(a.agent), lines });
  }
  if (models[0] && models[0].turnShare > 0) {
    const lines = [`${Math.max(1, Math.round(models[0].turnShare * 100))}% of turns`];
    if (ok(models[0].cost)) lines.push(shareDollars(models[0].cost));
    tiles.push({ title: shareModelName(models[0].model), lines });
  }
  if (r.streak && r.streak.days >= 2) {
    const from = shareDate(r.streak.from ?? "");
    tiles.push({ title: "Streak", lines: [`${int(r.streak.days)} days`, ...(from ? [`from ${from}`] : [])] });
  }
  if (tiles.length >= 2) {
    const pack = tiles.slice(0, 4);
    add("agents", "pack", [
      { t: "kicker", text: "Your collection" },
      { t: "headline", text: "You earned a pack." },
      { t: "tiles", tiles: pack },
      { t: "quip", text: `${pack.length} cards. One for each thing you leaned on.` },
    ]);
  }
  if (chapters.agents.length)
    chapters.agents.unshift({
      id: "agents-tease",
      chapter: "agents",
      kind: "question",
      blocks: [
        { t: "kicker", text: "Chapter two" },
        { t: "headline", text: "Who did you call first?" },
      ],
    });

  // Time ------------------------------------------------------------------------------------------------
  const hours = Array.from({ length: 24 }, (_, i) => (Number.isFinite(r.hours?.[i]) ? r.hours[i] : 0));
  const peakHour = r.busiest?.hour;
  if (sum(hours) > 0 && typeof peakHour === "number" && peakHour >= 0 && peakHour < 24) {
    add("time", "hours", [
      { t: "kicker", text: "Your busiest hour" },
      { t: "big", text: shareHour(peakHour) },
      { t: "hours", values: hours, peak: peakHour },
      { t: "quip", text: hourQuip(peakHour) },
    ]);
  }
  const bd = r.busiest?.day;
  const bdText = weekdayDate(bd?.date);
  if (bd && bdText && ok(bd.turns)) {
    const blocks: Block[] = [
      { t: "kicker", text: "Your busiest day" },
      { t: "big", text: bdText },
    ];
    blocks.push({
      t: "lede",
      text: `${int(bd.turns)} ${plural(bd.turns, "turn", "turns")}${ok(bd.cost) ? `, ${shareDollars(bd.cost)}` : ""}.`,
    });
    const wd = r.busiest.weekday;
    const week = sum(r.weekdays ?? []);
    if (typeof wd === "number" && WEEKDAY_LONG[wd] && week > 0) {
      const weekend = Math.round((((r.weekdays[5] ?? 0) + (r.weekdays[6] ?? 0)) / week) * 100);
      blocks.push({
        t: "quip",
        text: `${WEEKDAY_LONG[wd]}s were your heaviest day of the week.${weekend > 0 ? ` Weekends got ${weekend}% of the turns.` : " Weekends stayed yours."}`,
      });
    }
    add("time", "busiest", blocks);
  }
  const mt = r.months?.turns;
  if (mt && mt.length === 12 && mt.filter((n) => ok(n)).length >= 2) {
    const values = mt.map((n) => (Number.isFinite(n) && n > 0 ? n : 0));
    const peak = values.indexOf(Math.max(...values));
    const big = r.months?.biggest;
    const longRun = big && big.month === peak && big.hours >= 0.5 ? shareDate(big.date) : null;
    add("time", "months", [
      { t: "kicker", text: "Your biggest month" },
      { t: "big", text: MONTH_LONG[peak] },
      { t: "months", values, peak },
      {
        t: "lede",
        text: `${int(values[peak])} ${plural(values[peak], "turn", "turns")}${longRun && big ? `, including a ${hoursText(big.hours)}-hour run on ${longRun}` : ""}.`,
      },
    ]);
  }
  const ls = r.longestSession;
  if (ls && ls.activeHours >= 0.5) {
    const blocks: Block[] = [
      { t: "kicker", text: "Your longest session ran" },
      { t: "hero", value: ls.activeHours, kind: "hours", unit: `hours of ${label(ls.agent)}.` },
    ];
    const when = shareDate(ls.date ?? "");
    if (ok(ls.turns))
      blocks.push({
        t: "quip",
        text: `${int(ls.turns)} ${plural(ls.turns, "turn", "turns")}${when ? ` on ${when}` : ""}. Long enough to forget what you asked first.`,
      });
    add("time", "longest", blocks);
  }

  // Words -----------------------------------------------------------------------------------------------
  const tp = r.topPrompt;
  if (tp && tp.count >= 2) {
    const hidden = redact || !tp.text || tp.text === "[hidden]";
    const blocks: Block[] = [{ t: "kicker", text: "Your most repeated prompt, word for word" }];
    if (!hidden) blocks.push({ t: "quote", text: tp.text.trim() });
    blocks.push({ t: "hero", value: tp.count, kind: "int", unit: "times." });
    blocks.push({
      t: "quip",
      text: hidden ? "Text hidden with --redact. You know the one." : "At some point it stops being a prompt and becomes a habit.",
    });
    add(
      "words",
      "prompt-tease",
      [
        { t: "kicker", text: "Chapter three" },
        { t: "headline", text: "You had a catchphrase." },
      ],
      "question",
    );
    add("words", "prompt", blocks);
  }
  const repos = r.repos;
  if (repos && repos.count >= 2) {
    const blocks: Block[] = [
      { t: "kicker", text: "Spread across" },
      { t: "hero", value: repos.count, kind: "int", unit: "projects." },
    ];
    if (ok(repos.topShare) && repos.topShare < 1)
      blocks.push({
        t: "quip",
        text: `One of them took ${Math.max(1, Math.round(repos.topShare * 100))}% of the attention. You know which.`,
      });
    add("words", "repos", blocks);
  }

  // Money -----------------------------------------------------------------------------------------------
  if (cost) {
    const topModel = [...r.models].filter((m) => ok(m.cost)).sort((a, b) => b.cost - a.cost)[0];
    const quip = floor
      ? "Some turns had no list price, so this is a floor. A subscription bills differently."
      : `${topModel ? `Mostly ${shareModelName(topModel.model)}. ` : ""}A subscription bills differently, so treat this as the sticker price.`;
    add("money", "spend", [
      { t: "kicker", text: year ? "At API prices, your year cost" : "At API prices, all of it cost" },
      { t: "hero", value: cost, kind: "dollars", prefix: "$", unit: floor ? "at least, at API prices." : "at API list prices." },
      { t: "quip", text: quip },
    ]);
  }
  const plan = r.plan;
  if (plan && ok(plan.paid) && cost) {
    const ratio = cost / plan.paid;
    const paid = shareDollars(plan.paid);
    const blocks: Block[] = [{ t: "kicker", text: `You paid ${paid} flat${plan.label ? ` for ${plan.label}` : ""}` }];
    if (ratio >= 1)
      blocks.push({
        t: "hero",
        value: ratio,
        kind: "ratio",
        suffix: "× back",
        unit: `${floor ? "at least " : ""}${shareDollars(cost)} of API time on a ${paid} bill.`,
      });
    else if (Math.round(ratio * 100) >= 1)
      blocks.push({ t: "hero", value: ratio * 100, kind: "pct", suffix: "%", unit: `of it used: ${shareDollars(cost)} at API prices.` });
    blocks.push({
      t: "bars",
      rows: [
        { label: "API prices", value: cost, display: `${floor ? "≥" : ""}${shareDollars(cost)}` },
        { label: "You paid", value: plan.paid, display: paid },
      ],
    });
    if (ok(plan.monthly) && ok(plan.months))
      blocks.push({
        t: "quip",
        text: `${shareDollars(plan.monthly)} a month for ${plan.months} active ${plural(plan.months, "month", "months")}, at list price. Check yours.`,
      });
    if (blocks.length > 2) add("money", "plan", blocks);
  }
  const cuts = (r.cutList ?? []).filter((c: CutLine) => ok(c.dollars) && c.title);
  if (cuts.length) {
    const top = cuts.slice(0, 5);
    const total = sum(top.map((c) => c.dollars ?? 0));
    add("money", "cuts", [
      { t: "kicker", text: "The cut list" },
      { t: "headline", text: `About ${shareDollars(total)} you could have kept.` },
      { t: "list", rows: top.map((c) => ({ label: c.title, value: shareDollars(c.dollars ?? 0) })) },
    ]);
  }
  const best = cuts[0] ?? (r.cutList ?? []).find((c) => c.title && c.action);
  if (best?.action) {
    const blocks: Block[] = [
      { t: "kicker", text: "The one cut that pays most" },
      { t: "headline", text: best.title },
    ];
    if (best.headline) blocks.push({ t: "quip", text: best.headline });
    blocks.push({ t: "lede", text: `Do this: ${best.action}` });
    add("money", "cut-top", blocks);
  }
  if (chapters.money.length)
    chapters.money.unshift({
      id: "money-tease",
      chapter: "money",
      kind: "question",
      blocks: [
        { t: "kicker", text: "Chapter four" },
        { t: "headline", text: "Ready for the bill?" },
      ],
    });

  // Roast -----------------------------------------------------------------------------------------------
  const leads = ["Some honest feedback", "Also", "And finally"];
  const roast = (r.roast ?? []).filter((l) => l?.trim() && !(redact && (/[“”"]/.test(l) || /prompt/i.test(l)))).slice(0, 3);
  roast.forEach((line, i) =>
    add("roast", `roast-${i + 1}`, [
      { t: "kicker", text: leads[i] },
      { t: "headline", text: line },
    ]),
  );

  // Wrap ------------------------------------------------------------------------------------------------
  add(
    "wrap",
    "signoff",
    [
      { t: "headline", text: year ? `That's ${year}.` : "That's all of it." },
      { t: "quip", text: "Close a few sessions on the way out." },
    ],
    "question",
  );
  const facts = shareFacts(r, { redact });
  let hero: HeroBlock | null = null;
  if (facts.hero?.kind === "dollars" && cost) hero = { t: "hero", value: cost, kind: "dollars", prefix: "$", unit: facts.hero.label };
  else if (facts.hero?.kind === "tokens" && tokens) hero = { t: "hero", value: tokens, kind: "count", unit: facts.hero.label };
  else if (facts.hero?.kind === "turns" && turns) hero = { t: "hero", value: turns, kind: "count", unit: facts.hero.label };
  else if (facts.hero?.kind === "conversations" && conversations)
    hero = { t: "hero", value: conversations, kind: "count", unit: facts.hero.label };
  add(
    "wrap",
    "card",
    [
      {
        t: "card",
        kicker: facts.kicker,
        name: facts.persona.name,
        side: facts.side,
        stamp: facts.stamp,
        sentence: facts.sentences[0] ?? null,
        hero,
        stats: facts.stats.filter((s) => s.value && s.label).slice(0, 3),
        badge: facts.badge?.[0] ?? null,
      },
    ],
    "card",
  );

  const order: Chapter[] = ["opening", "volume", "agents", "time", "words", "money", "roast", "wrap"];
  return order.flatMap((c) => (teaseless(chapters[c]) && c !== "wrap" ? [] : chapters[c]));
}

/** True when the report has anything at all to tell (else the CLI prints its "no logs" message instead). */
export function hasStory(r: WrappedReport): boolean {
  return ok(r.totals.turns) || ok(r.cursor?.conversations);
}

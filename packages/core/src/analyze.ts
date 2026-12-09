import { buildCutList } from "./cutlist";
import { usd } from "./format";
import { resolvePlan } from "./plans";
import { contextTokens, PRICING_SOURCE, priceFor, totalTokens, turnCost } from "./pricing";
import { normalizePrompt, scrubPrompt } from "./prompts";
import { REPORT_SCHEMA, type WrappedReport } from "./report";
import { buildRoast } from "./roast";
import { AGENTS, type Agent, type Dataset, type Prompt, type SessionMeta, type Turn } from "./types";

export interface AnalyzeOptions {
  year?: number | null;
  agents?: Agent[];
  timeZone?: string;
  /** Hide prompt text from the report (for screenshots and sharing). */
  redact?: boolean;
  now?: Date;
  /** Drop sessions a script, SDK or bot started, with their turns and prompts, from every number. */
  humansOnly?: boolean;
  /** Subscription plan to set against the API-price estimate: ids or aliases from PLANS, comma separated ("max200,plus"), or a monthly figure ("$150"). */
  plan?: string;
}

/** Local calendar parts for a timestamp, cached per hour bucket. */
export function makeClock(timeZone: string) {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
    weekday: "short",
  });
  const cache = new Map<number, { year: number; date: string; hour: number; weekday: number }>();
  const wd: Record<string, number> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };
  return (ts: number) => {
    // Every real time zone offset is a whole number of 15 minutes.
    const k = Math.floor(ts / 900_000);
    let v = cache.get(k);
    if (!v) {
      const p = Object.fromEntries(fmt.formatToParts(new Date(k * 900_000)).map((x) => [x.type, x.value]));
      v = { year: +p.year, date: `${p.year}-${p.month}-${p.day}`, hour: +p.hour % 24, weekday: wd[p.weekday] ?? 0 };
      cache.set(k, v);
    }
    return v;
  };
}

const ACTIVE_GAP = 30 * 60_000;

export function activeMs(times: number[]): number {
  const t = [...times].sort((a, b) => a - b);
  let ms = 0;
  for (let i = 1; i < t.length; i++) {
    const g = t[i] - t[i - 1];
    if (g < ACTIVE_GAP) ms += g;
  }
  return ms;
}

const DAY_MS = 24 * 3.6e6;

/**
 * The most active time inside any window of windowMs (default 24 hours). A session someone leaves open for a week
 * and keeps resuming has days of active time in total, but nobody sits for more than a day: this is the figure
 * "longest session" and "hours in one sitting" mean. Gaps of 30 minutes or more never count, as in activeMs.
 */
export function longestActiveMs(times: number[], windowMs = DAY_MS): number {
  const t = [...times].sort((a, b) => a - b);
  let best = 0,
    run = 0,
    lo = 1;
  for (let hi = 1; hi < t.length; hi++) {
    const g = t[hi] - t[hi - 1];
    if (g < ACTIVE_GAP) run += g;
    // Keep only gaps that start inside the window ending at t[hi].
    while (lo <= hi && t[lo - 1] < t[hi] - windowMs) {
      const dropped = t[lo] - t[lo - 1];
      if (dropped < ACTIVE_GAP) run -= dropped;
      lo++;
    }
    if (run > best) best = run;
  }
  return Math.min(best, windowMs);
}

/**
 * Dollars for one turn: the list price when we have one, else the cost the harness recorded,
 * else null (unpriced: counted as $0, so totals are a floor).
 */
export function turnCostOrRecorded(t: Turn): number | null {
  if (priceFor(t.model)) return turnCost(t);
  if (typeof t.recordedCost === "number" && Number.isFinite(t.recordedCost) && t.recordedCost >= 0) return t.recordedCost;
  return null;
}

const minOf = (xs: number[]) => xs.reduce((m, x) => Math.min(m, x), Infinity);
const sessionKey = (agent: Agent, id: string) => `${agent}:${id}`;

export function analyze(dsIn: Dataset, opts: AnalyzeOptions = {}): WrappedReport {
  const timeZone = opts.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC";
  const clock = makeClock(timeZone);
  const want = new Set(opts.agents?.length ? opts.agents : AGENTS);
  const year = opts.year ?? null;
  const inScope = (agent: Agent, ts: number) => want.has(agent) && ts > 0 && (year === null || clock(ts).year === year);

  // Sessions a script, SDK or bot started. Turns, prompts and tools map to them by agent and session id.
  const autoKeys = new Set(dsIn.sessions.filter((s) => s.automated && want.has(s.agent)).map((s) => sessionKey(s.agent, s.id)));
  const isAuto = (x: { agent: Agent; sessionId: string }) => autoKeys.has(sessionKey(x.agent, x.sessionId));
  const keep = <T extends { agent: Agent; sessionId: string }>(x: T) => !(opts.humansOnly && isAuto(x));

  const turns = dsIn.turns.filter((t) => inScope(t.agent, t.ts) && keep(t)).sort((a, b) => a.ts - b.ts);
  const prompts = dsIn.prompts.filter((p) => inScope(p.agent, p.ts) && keep(p)).sort((a, b) => a.ts - b.ts);
  const scopedSessions = dsIn.sessions
    .filter((s) => want.has(s.agent) && !s.subagent)
    .map((s) => ({ ...s, times: s.times.filter((t) => inScope(s.agent, t)) }))
    .filter((s) => s.times.length > 0);
  const removedSessions = opts.humansOnly ? scopedSessions.filter((s) => s.automated).length : 0;
  const sessions = opts.humansOnly ? scopedSessions.filter((s) => !s.automated) : scopedSessions;
  const ds: Dataset = {
    ...dsIn,
    turns,
    prompts,
    sessions,
    tools: dsIn.tools.filter((t) => inScope(t.agent, t.ts) && keep(t)),
    polls: dsIn.polls.filter((p) => inScope(p.agent, p.ts) && keep(p)),
    listings: dsIn.listings.filter(keep),
  };

  // Personal stats use people only.
  const hTurns = turns.filter((t) => !isAuto(t));
  const hPrompts = prompts.filter((p) => !isAuto(p));
  const hSessions = sessions.filter((s) => !s.automated);

  const costOf = new Map<Turn, number>();
  const tokens = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 };
  let cost = 0,
    unpriced = 0;
  const models = new Map<string, { turns: number; tokens: number; cost: number }>();
  const unknown = new Set<string>();
  const recorded = new Set<string>();
  const perAgent = new Map<Agent, { turns: number; tokens: number; cost: number; automated: number; unpriced: number }>();
  const auto = { turns: 0, sessions: 0, tokens: 0, cost: 0 };
  for (const t of turns) {
    const priced = turnCostOrRecorded(t);
    const c = priced ?? 0;
    costOf.set(t, c);
    if (priced === null) {
      unpriced++;
      unknown.add(t.model);
    } else if (!priceFor(t.model)) recorded.add(t.model);
    tokens.input += t.input;
    tokens.output += t.output;
    tokens.cacheRead += t.cacheRead;
    tokens.cacheWrite += t.cacheWrite5m + t.cacheWrite1h;
    const tt = totalTokens(t);
    tokens.total += tt;
    cost += c;
    const m = models.get(t.model) ?? { turns: 0, tokens: 0, cost: 0 };
    m.turns++;
    m.tokens += tt;
    m.cost += c;
    models.set(t.model, m);
    const a = perAgent.get(t.agent) ?? { turns: 0, tokens: 0, cost: 0, automated: 0, unpriced: 0 };
    a.turns++;
    a.tokens += tt;
    a.cost += c;
    if (priced === null) a.unpriced++;
    if (isAuto(t)) {
      a.automated++;
      auto.turns++;
      auto.tokens += tt;
      auto.cost += c;
    }
    perAgent.set(t.agent, a);
  }
  auto.sessions = sessions.filter((s) => s.automated).length;

  const hours = Array(24).fill(0),
    weekdays = Array(7).fill(0);
  const days = new Map<string, { cost: number; turns: number }>();
  for (const t of hTurns) {
    const k = clock(t.ts);
    hours[k.hour]++;
    weekdays[k.weekday]++;
    const d = days.get(k.date) ?? { cost: 0, turns: 0 };
    d.cost += costOf.get(t)!;
    d.turns++;
    days.set(k.date, d);
  }
  // Activity days include prompts too (Cursor has no turns).
  const activeDates = new Set(days.keys());
  for (const p of hPrompts) activeDates.add(clock(p.ts).date);
  // Every day with any data, bots included: the report's date range and the plan's months.
  const allDates = new Set(activeDates);
  for (const t of turns) allDates.add(clock(t.ts).date);
  for (const p of prompts) allDates.add(clock(p.ts).date);

  const sortedDates = [...activeDates].sort();
  let streak = { days: 0, from: null as string | null, to: null as string | null };
  let run = 0,
    runFrom = "";
  for (let i = 0; i < sortedDates.length; i++) {
    const prev = sortedDates[i - 1];
    const consecutive = prev && Date.parse(`${sortedDates[i]}T12:00:00Z`) - Date.parse(`${prev}T12:00:00Z`) === 86_400_000;
    run = consecutive ? run + 1 : 1;
    if (run === 1) runFrom = sortedDates[i];
    if (run > streak.days) streak = { days: run, from: runFrom, to: sortedDates[i] };
  }

  let busiestDay: { date: string; cost: number; turns: number } | null = null;
  for (const [date, v] of days)
    if (!busiestDay || v.cost > busiestDay.cost || (v.cost === busiestDay.cost && v.turns > busiestDay.turns)) busiestDay = { date, ...v };
  const argmax = (xs: number[]) => (xs.some((x) => x > 0) ? xs.indexOf(Math.max(...xs)) : null);

  const turnsBySession = new Map<string, number>();
  for (const t of hTurns)
    if (!t.sidechain) turnsBySession.set(sessionKey(t.agent, t.sessionId), (turnsBySession.get(sessionKey(t.agent, t.sessionId)) ?? 0) + 1);
  const sessionStats = (s: SessionMeta) => {
    const start = minOf(s.times);
    return { s, hours: longestActiveMs(s.times) / 3.6e6, start, date: clock(start).date };
  };
  const hStats = hSessions.map(sessionStats);
  let longest: WrappedReport["longestSession"] = null;
  for (const x of hStats)
    if (!longest || x.hours > longest.activeHours)
      longest = { agent: x.s.agent, activeHours: x.hours, turns: turnsBySession.get(sessionKey(x.s.agent, x.s.id)) ?? 0, date: x.date };

  const promptCounts = new Map<string, { n: number; sample: string }>();
  for (const p of hPrompts) {
    const k = normalizePrompt(p.text);
    if (k.length < 2) continue;
    const v = promptCounts.get(k) ?? { n: 0, sample: p.text };
    v.n++;
    promptCounts.set(k, v);
  }
  let topPrompt: WrappedReport["topPrompt"] = null;
  for (const v of promptCounts.values()) if (v.n >= 2 && (!topPrompt || v.n > topPrompt.count)) topPrompt = { text: v.sample, count: v.n };
  if (topPrompt) topPrompt = { text: opts.redact ? "[hidden]" : scrubPrompt(topPrompt.text), count: topPrompt.count };

  const cursor = want.has("cursor") && dsIn.cursor ? { conversations: dsIn.cursor.conversations, models: dsIn.cursor.models } : null;
  const agents = AGENTS.filter((a) => want.has(a)).map((agent) => {
    const src = dsIn.sources.find((s) => s.agent === agent);
    const v = perAgent.get(agent) ?? { turns: 0, tokens: 0, cost: 0, automated: 0, unpriced: 0 };
    return {
      agent,
      found: !!src?.found,
      turns: v.turns,
      tokens: v.tokens,
      cost: v.cost,
      note: src?.note,
      sessions: agent === "cursor" ? (cursor?.conversations ?? 0) : sessions.filter((s) => s.agent === agent).length,
      prompts: prompts.filter((p) => p.agent === agent).length,
      range: agentRange(agent),
      automatedTurns: v.automated || undefined,
      unpricedTurns: v.unpriced,
    };
  });

  function agentRange(agent: Agent): { from: string | null; to: string | null } {
    let lo = Infinity,
      hi = -Infinity;
    const see = (ts: number) => {
      if (ts < lo) lo = ts;
      if (ts > hi) hi = ts;
    };
    for (const t of turns) if (t.agent === agent) see(t.ts);
    for (const p of prompts) if (p.agent === agent) see(p.ts);
    for (const s of sessions) if (s.agent === agent) for (const ts of s.times) see(ts);
    if (agent === "cursor" && cursor)
      for (const ts of [dsIn.cursor?.firstTs, dsIn.cursor?.lastTs]) if (ts && inScope("cursor", ts)) see(ts);
    return Number.isFinite(lo) ? { from: clock(lo).date, to: clock(hi).date } : { from: null, to: null };
  }

  const range = [...allDates].sort();
  const report: WrappedReport = {
    schema: REPORT_SCHEMA,
    generatedAt: (opts.now ?? new Date()).toISOString(),
    year,
    timeZone,
    range: { from: range[0] ?? null, to: range[range.length - 1] ?? null },
    agents,
    totals: {
      turns: turns.length,
      prompts: prompts.length,
      sessions: sessions.length + (cursor?.conversations ?? 0),
      activeDays: activeDates.size,
      cost,
      tokens,
    },
    models: [...models]
      .map(([model, v]) => ({ model, ...v, turnShare: turns.length ? v.turns / turns.length : 0 }))
      .sort((a, b) => b.cost - a.cost || b.turns - a.turns),
    hours,
    weekdays,
    busiest: { hour: argmax(hours), weekday: argmax(weekdays), day: busiestDay },
    longestSession: longest,
    streak,
    topPrompt,
    cutList: [],
    cutListAll: [],
    roast: [],
    cursor,
    unknownModels: [...unknown],
    notes: [],
    unpricedTurns: unpriced,
    firstSession: firstSession(hTurns, hPrompts, timeZone, clock, !!opts.redact),
    months: year === null ? null : monthStats(hTurns, hStats, clock),
    repos: repoStats(hSessions, hTurns),
    automated: auto.turns || auto.sessions ? auto : null,
    humansOnly: opts.humansOnly ? true : undefined,
    plan: null,
    pricing: PRICING_SOURCE,
  };
  const planNote = opts.plan !== undefined ? applyPlan(report, opts.plan, allDates) : null;
  const cut = buildCutList(ds, costOf);
  report.cutListAll = cut;
  report.cutList = cut.slice(0, 5);
  report.notes = buildNotes(report, ds, { recorded: [...recorded], removedSessions, planNote });
  report.roast = buildRoast(report);
  return report;
}

/** Earliest human turn or prompt, with the first prompt of that session. */
function firstSession(
  turns: Turn[],
  prompts: Prompt[],
  timeZone: string,
  clock: ReturnType<typeof makeClock>,
  redact: boolean,
): WrappedReport["firstSession"] {
  const t = turns[0],
    p = prompts[0];
  const first = t && (!p || t.ts <= p.ts) ? t : p;
  if (!first) return null;
  const opening = prompts.find((x) => x.agent === first.agent && x.sessionId === first.sessionId);
  const time = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit", hour12: true })
    .format(new Date(first.ts))
    .replace(/\s+/g, " ");
  return {
    date: clock(first.ts).date,
    time,
    agent: first.agent,
    prompt: redact || !opening ? null : scrubPrompt(opening.text, 80) || null,
  };
}

/** Human turns per month (January = index 0) and the longest session that started in the busiest month. */
function monthStats(
  turns: Turn[],
  sessions: { hours: number; date: string }[],
  clock: ReturnType<typeof makeClock>,
): WrappedReport["months"] {
  if (!turns.length) return null;
  const monthOf = (date: string) => Number(date.slice(5, 7)) - 1;
  const counts = Array(12).fill(0);
  // Turns are already limited to the report year, on the same local clock as every other stat.
  for (const t of turns) counts[monthOf(clock(t.ts).date)]++;
  const month = counts.indexOf(Math.max(...counts));
  let best: { hours: number; date: string } | null = null;
  for (const s of sessions) if (monthOf(s.date) === month && (!best || s.hours > best.hours)) best = s;
  return { turns: counts, biggest: best ? { month, hours: best.hours, date: best.date } : null };
}

/** Distinct working directories. Paths stay in this function; only counts leave. */
function repoStats(sessions: SessionMeta[], turns: Turn[]): WrappedReport["repos"] {
  const cwdOf = new Map<string, string>();
  for (const s of sessions) {
    const cwd = s.cwd?.trim().replace(/[\\/]+$/, "");
    if (cwd) cwdOf.set(sessionKey(s.agent, s.id), cwd);
  }
  const count = new Set(cwdOf.values()).size;
  if (!count) return null;
  const perCwd = new Map<string, number>();
  let known = 0;
  for (const t of turns) {
    const cwd = cwdOf.get(sessionKey(t.agent, t.sessionId));
    if (!cwd) continue;
    known++;
    perCwd.set(cwd, (perCwd.get(cwd) ?? 0) + 1);
  }
  // Share of the turns whose project we know, so harnesses that don't log a directory don't dilute it.
  if (!known) return null;
  // Projects that carried real work: at least 1% of the known turns and 20 turns. Worktrees, scratch folders and
  // one-off directories make the raw count balloon (hundreds for a heavy user), so archetypes use this one.
  const active = [...perCwd.values()].filter((n) => n >= 20 && n / known >= 0.01).length;
  return { count, active, topShare: Math.max(...perCwd.values()) / known };
}

/**
 * Sets report.plan. months = distinct calendar months with any turn or prompt in scope (bots included):
 * we charge the plan only for months you used the tools, so `paid` is a floor if you kept paying through idle months.
 */
function applyPlan(r: WrappedReport, spec: string, dates: Set<string>): string {
  const plans = resolvePlan(spec);
  if (!plans)
    return `Unknown plan "${spec}". Use ids like claude-max-200, max200, plus or cursor-pro, a comma list, or a monthly figure like $150.`;
  const months = new Set([...dates].map((d) => d.slice(0, 7))).size;
  const monthly = plans.reduce((s, p) => s + p.monthly, 0);
  const label = plans.map((p) => p.label).join(" + ");
  if (!months) return `${label}: no activity in scope to compare with.`;
  const paid = monthly * months;
  const ratio = r.totals.cost / paid;
  r.plan = { id: plans.map((p) => p.id).join(","), label, monthly, months, paid, ratio };
  return `${label} at ${usd(monthly)}/month list price (as of Dec 2026, check yours) for ${months} active ${months === 1 ? "month" : "months"}: ${usd(paid)} paid against ${usd(r.totals.cost)} at API prices (${ratio.toFixed(1)}x).`;
}

function buildNotes(r: WrappedReport, ds: Dataset, x: { recorded: string[]; removedSessions: number; planNote: string | null }): string[] {
  const notes: string[] = [];
  if (r.cursor) notes.push("Cursor keeps no token counts on disk, so Cursor adds conversations to the card but no tokens or dollars.");
  if (x.recorded.length) notes.push(`No list price for ${x.recorded.join(", ")}; used the cost the harness recorded.`);
  if (r.unknownModels.length)
    notes.push(
      `No list price or recorded cost for ${r.unknownModels.join(", ")}: ${r.unpricedTurns?.toLocaleString("en-US")} ${r.unpricedTurns === 1 ? "turn" : "turns"} counted as $0, so dollars are a floor.`,
    );
  if (r.automated)
    notes.push(
      `${r.automated.sessions.toLocaleString("en-US")} ${r.automated.sessions === 1 ? "session" : "sessions"} started by scripts, SDKs or bots (${r.automated.turns.toLocaleString("en-US")} turns) count in the totals and the cut list, not in your hours, streak or longest session.`,
    );
  if (r.humansOnly)
    notes.push(
      x.removedSessions
        ? `Left out ${x.removedSessions.toLocaleString("en-US")} ${x.removedSessions === 1 ? "session" : "sessions"} started by scripts, SDKs or bots.`
        : "Humans only: no sessions started by scripts, SDKs or bots were found.",
    );
  if (!ds.listings.length)
    notes.push("Your logs don't record tool and skill listings, so setup overhead is measured from each session's first request.");
  if (x.planNote) notes.push(x.planNote);
  notes.push("Dollars are estimates at API list prices. Subscription plans bill differently.");
  return notes;
}

export { contextTokens };

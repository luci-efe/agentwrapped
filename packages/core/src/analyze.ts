import { buildCutList } from "./cutlist";
import { contextTokens, PRICING_SOURCE, priceFor, totalTokens, turnCost } from "./pricing";
import { normalizePrompt, scrubPrompt } from "./prompts";
import { REPORT_SCHEMA, type WrappedReport } from "./report";
import { buildRoast } from "./roast";
import { AGENTS, type Agent, type Dataset, type Turn } from "./types";

export interface AnalyzeOptions {
  year?: number | null;
  agents?: Agent[];
  timeZone?: string;
  /** Hide prompt text from the report (for screenshots and sharing). */
  redact?: boolean;
  now?: Date;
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

export function analyze(dsIn: Dataset, opts: AnalyzeOptions = {}): WrappedReport {
  const timeZone = opts.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC";
  const clock = makeClock(timeZone);
  const want = new Set(opts.agents?.length ? opts.agents : AGENTS);
  const year = opts.year ?? null;
  const inScope = (agent: Agent, ts: number) => want.has(agent) && ts > 0 && (year === null || clock(ts).year === year);

  const turns = dsIn.turns.filter((t) => inScope(t.agent, t.ts)).sort((a, b) => a.ts - b.ts);
  const prompts = dsIn.prompts.filter((p) => inScope(p.agent, p.ts));
  const sessions = dsIn.sessions
    .filter((s) => want.has(s.agent) && !s.subagent)
    .map((s) => ({ ...s, times: s.times.filter((t) => inScope(s.agent, t)) }))
    .filter((s) => s.times.length > 0);
  const ds: Dataset = {
    ...dsIn,
    turns,
    prompts,
    sessions,
    tools: dsIn.tools.filter((t) => inScope(t.agent, t.ts)),
    polls: dsIn.polls.filter((p) => inScope(p.agent, p.ts)),
  };

  const costOf = new Map<Turn, number>();
  for (const t of turns) costOf.set(t, turnCost(t));

  const tokens = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 };
  let cost = 0;
  const hours = Array(24).fill(0),
    weekdays = Array(7).fill(0);
  const days = new Map<string, { cost: number; turns: number }>();
  const models = new Map<string, { turns: number; tokens: number; cost: number }>();
  const unknown = new Set<string>();
  const perAgent = new Map<Agent, { turns: number; tokens: number; cost: number }>();
  for (const t of turns) {
    const c = costOf.get(t)!;
    tokens.input += t.input;
    tokens.output += t.output;
    tokens.cacheRead += t.cacheRead;
    tokens.cacheWrite += t.cacheWrite5m + t.cacheWrite1h;
    const tt = totalTokens(t);
    tokens.total += tt;
    cost += c;
    const k = clock(t.ts);
    hours[k.hour]++;
    weekdays[k.weekday]++;
    const d = days.get(k.date) ?? { cost: 0, turns: 0 };
    d.cost += c;
    d.turns++;
    days.set(k.date, d);
    const m = models.get(t.model) ?? { turns: 0, tokens: 0, cost: 0 };
    m.turns++;
    m.tokens += tt;
    m.cost += c;
    models.set(t.model, m);
    if (!priceFor(t.model)) unknown.add(t.model);
    const a = perAgent.get(t.agent) ?? { turns: 0, tokens: 0, cost: 0 };
    a.turns++;
    a.tokens += tt;
    a.cost += c;
    perAgent.set(t.agent, a);
  }
  // Activity days include prompts and sessions too (Cursor has no turns).
  const activeDates = new Set(days.keys());
  for (const p of prompts) activeDates.add(clock(p.ts).date);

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
  for (const t of turns)
    if (!t.sidechain) turnsBySession.set(`${t.agent}:${t.sessionId}`, (turnsBySession.get(`${t.agent}:${t.sessionId}`) ?? 0) + 1);
  let longest: WrappedReport["longestSession"] = null;
  for (const s of sessions) {
    const ms = activeMs(s.times);
    if (!longest || ms / 3.6e6 > longest.activeHours) {
      longest = {
        agent: s.agent,
        activeHours: ms / 3.6e6,
        turns: turnsBySession.get(`${s.agent}:${s.id}`) ?? 0,
        date: clock(Math.min(...s.times)).date,
      };
    }
  }

  const promptCounts = new Map<string, { n: number; sample: string }>();
  for (const p of prompts) {
    const k = normalizePrompt(p.text);
    if (k.length < 2) continue;
    const v = promptCounts.get(k) ?? { n: 0, sample: p.text };
    v.n++;
    promptCounts.set(k, v);
  }
  let topPrompt: WrappedReport["topPrompt"] = null;
  for (const v of promptCounts.values()) if (v.n >= 2 && (!topPrompt || v.n > topPrompt.count)) topPrompt = { text: v.sample, count: v.n };
  if (topPrompt) topPrompt = { text: opts.redact ? "[hidden]" : scrubPrompt(topPrompt.text), count: topPrompt.count };

  const sessionsPerAgent = (a: Agent) => sessions.filter((s) => s.agent === a).length;
  const promptsPerAgent = (a: Agent) => prompts.filter((p) => p.agent === a).length;
  const cursor = want.has("cursor") && dsIn.cursor ? { conversations: dsIn.cursor.conversations, models: dsIn.cursor.models } : null;
  const agents = AGENTS.filter((a) => want.has(a)).map((agent) => {
    const src = dsIn.sources.find((s) => s.agent === agent);
    const v = perAgent.get(agent) ?? { turns: 0, tokens: 0, cost: 0 };
    return {
      agent,
      found: !!src?.found,
      turns: v.turns,
      tokens: v.tokens,
      cost: v.cost,
      note: src?.note,
      sessions: agent === "cursor" ? (cursor?.conversations ?? 0) : sessionsPerAgent(agent),
      prompts: promptsPerAgent(agent),
    };
  });

  const allDates = [...activeDates].sort();
  const report: WrappedReport = {
    schema: REPORT_SCHEMA,
    generatedAt: (opts.now ?? new Date()).toISOString(),
    year,
    timeZone,
    range: { from: allDates[0] ?? null, to: allDates[allDates.length - 1] ?? null },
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
    pricing: PRICING_SOURCE,
  };
  const cut = buildCutList(ds, costOf);
  report.cutListAll = cut;
  report.cutList = cut.slice(0, 5);
  report.notes = buildNotes(report, ds);
  report.roast = buildRoast(report);
  return report;
}

function buildNotes(r: WrappedReport, ds: Dataset): string[] {
  const notes: string[] = [];
  if (r.cursor) notes.push("Cursor keeps no token counts on disk, so Cursor adds conversations to the card but no tokens or dollars.");
  if (r.unknownModels.length) notes.push(`No price for ${r.unknownModels.join(", ")}: counted as $0.`);
  if (!ds.listings.length)
    notes.push("Your logs don't record tool and skill listings, so setup overhead is measured from each session's first request.");
  notes.push("Dollars are estimates at API list prices. Subscription plans bill differently.");
  return notes;
}

export { contextTokens };

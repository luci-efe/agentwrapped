// Synthetic reports for archetype tests. Every number here is made up; the shape mirrors what analyze() returns.
import { AGENTS, type Agent, type CutLine, demoReport, type WrappedReport } from "../src/index";

export interface PersonaSpec {
  /** Turns you typed yourself, spread over the hour and weekday arrays. */
  humanTurns?: number;
  /** Shares of humanTurns: 22:00-03:59, 05:00-08:59, Saturday + Sunday. The rest lands 10:00-17:59, Monday to Friday. */
  night?: number;
  morning?: number;
  weekend?: number;
  /** Turns per agent, in AGENTS order (claude, codex, cursor, gemini, opencode, grok, pi, omp). */
  agentTurns?: number[];
  /** Automated turns (inside the agent totals). */
  automated?: number;
  /** Dollars at API prices and dollars paid for the plan (no plan when paid is undefined). */
  cost?: number;
  paid?: number;
  longest?: number | null;
  streak?: number;
  projects?: number | null;
  /** Human turns per month, January first; null for no month data (all-time reports). */
  months?: number[] | null;
  /** Cache-cliff dollars. */
  cliff?: number;
  year?: number | null;
  humansOnly?: boolean;
  /** Stamp signals (all off by default): busiest day in dollars, top prompt count, first session date, top model's
   * share of turns, cache reads as a share of all tokens. */
  bigDay?: number;
  promptCount?: number;
  firstDate?: string;
  modelShare?: number;
  cacheShare?: number;
}

/** Spread count over the given slots as evenly as whole numbers allow (remainder on the first slots). */
function spread(into: number[], slots: number[], count: number) {
  const base = Math.floor(count / slots.length);
  let rest = count - base * slots.length;
  for (const s of slots) {
    into[s] += base + (rest > 0 ? 1 : 0);
    if (rest > 0) rest--;
  }
}

/** A report whose only signals are the ones in spec. The defaults qualify for nothing (Steady Hand). */
const BASE = demoReport();

export function personaReport(spec: PersonaSpec = {}): WrappedReport {
  const base = BASE;
  const n = spec.humanTurns ?? 10_000;
  const night = Math.round(n * (spec.night ?? 0));
  const morning = Math.round(n * (spec.morning ?? 0));
  const hours = new Array(24).fill(0);
  spread(hours, [22, 23, 0, 1, 2, 3], night);
  spread(hours, [5, 6, 7, 8], morning);
  spread(hours, [10, 11, 12, 13, 14, 15, 16, 17], n - night - morning);
  const weekend = Math.round(n * (spec.weekend ?? 0));
  const weekdays = new Array(7).fill(0);
  spread(weekdays, [5, 6], weekend);
  spread(weekdays, [0, 1, 2, 3, 4], n - weekend);

  // 65/35 keeps both Polyglot (1.83 effective agents) and Loyalist (65%) under the trait bar.
  const perAgent = spec.agentTurns ?? [Math.round(n * 0.65), n - Math.round(n * 0.65)];
  const agents = AGENTS.map((agent: Agent, i) => {
    const turns = perAgent[i] ?? 0;
    return { agent, found: turns > 0, turns, sessions: turns ? 10 : 0, prompts: turns ? 5 : 0, tokens: turns * 1000, cost: 0 };
  });
  const totalTurns = perAgent.reduce((a, b) => a + b, 0);
  const cost = spec.cost ?? 500;
  const cliff: CutLine[] = spec.cliff
    ? [
        {
          id: "cache-cliff",
          title: "Cache cliff",
          headline: "x",
          action: "x",
          dollars: spec.cliff,
          count: 10,
          measurable: true,
          estimate: true,
        },
      ]
    : [];
  const busiestHour = hours.indexOf(Math.max(...hours));

  return {
    ...base,
    year: spec.year === undefined ? 2026 : spec.year,
    agents,
    totals: {
      ...base.totals,
      turns: totalTurns,
      cost,
      tokens: { input: 1e5, output: 1e5, cacheRead: 1e6 * (spec.cacheShare ?? 0.8), cacheWrite: 0, total: 1e6 },
    },
    models: [{ model: "model-a", turns: totalTurns, tokens: 1e6, cost, turnShare: spec.modelShare ?? 0.6 }],
    topPrompt: spec.promptCount ? { text: "synthetic prompt", count: spec.promptCount } : null,
    firstSession: spec.firstDate ? { date: spec.firstDate, time: "09:00", agent: "claude", prompt: null } : null,
    hours,
    weekdays,
    busiest: {
      hour: n > 0 ? busiestHour : null,
      weekday: n > 0 ? weekdays.indexOf(Math.max(...weekdays)) : null,
      day: spec.bigDay ? { date: "2026-06-10", cost: spec.bigDay, turns: 100 } : null,
    },
    longestSession: spec.longest === null ? null : { agent: "claude", activeHours: spec.longest ?? 2, turns: 40, date: "2026-05-04" },
    streak: { days: spec.streak ?? 5, from: "2026-05-01", to: "2026-05-05" },
    repos: spec.projects === null ? null : { count: spec.projects ?? 3, active: spec.projects ?? 3, topShare: 0.5 },
    months:
      spec.months === null || spec.year === null ? null : { turns: spec.months ?? [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], biggest: null },
    automated: spec.automated ? { turns: spec.automated, sessions: 5, tokens: 1e6, cost: 10 } : null,
    plan: spec.paid ? { id: "max-20x", label: "Max 20x", monthly: spec.paid, months: 1, paid: spec.paid, ratio: cost / spec.paid } : null,
    humansOnly: spec.humansOnly ?? false,
    cutList: [],
    cutListAll: cliff,
    roast: [],
  };
}

/** Deterministic PRNG (mulberry32) so the distribution test is the same on every run. */
export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

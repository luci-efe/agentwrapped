/**
 * Archetypes for the share card: signal-strength scoring.
 *
 * Every archetype has one signal and one threshold. Its score is signal / threshold (open-ended counts: see
 * countScore); only scores of 1 or more
 * qualify, the highest wins, and a tie (within 1e-9) goes to the archetype earlier in ARCHETYPE_ORDER. When nothing
 * reaches 1, the card says Steady Hand. The next strongest signals (at most two) become traits: short secondary
 * badges such as "Night Owl" or "Multi-Tool" (a trait needs TRAIT_MIN_SCORE, a little under the archetype bar), so
 * two people with the same archetype still get different cards.
 *
 * Guards keep thin data from deciding a personality: time of day, weekend, Sprinter and Loyalist need at least
 * MIN_HUMAN_TURNS turns you typed yourself; Arbitrageur needs --plan (a plan is never guessed); Conductor is off
 * with --humans-only.
 */
import { AGENT_LABEL } from "./card";
import type { WrappedReport } from "./report";
import type { ShareThemeId } from "./share-card";

export type ArchetypeId =
  | "conductor"
  | "arbitrageur"
  | "night-shift"
  | "early-commit"
  | "polyglot"
  | "marathoner"
  | "weekend"
  | "regular"
  | "sprinter"
  | "juggler"
  | "loyalist"
  | "steady";

/** Tie-break order: rarer, more postable archetypes first. Steady Hand is the fallback and never scores. */
export const ARCHETYPE_ORDER: ArchetypeId[] = [
  "conductor",
  "arbitrageur",
  "night-shift",
  "early-commit",
  "polyglot",
  "marathoner",
  "weekend",
  "regular",
  "sprinter",
  "juggler",
  "loyalist",
  "steady",
];

/** Signal value at which each archetype qualifies (score 1). */
export const PERSONA_THRESHOLDS = {
  /** Share of all turns from sessions a script, SDK or bot started. */
  conductor: 0.35,
  /** Dollars at API prices / dollars paid for the plan. */
  arbitrageur: 5,
  /** Share of human turns from 22:00 to 03:59 local time. */
  "night-shift": 0.3,
  /** Share of human turns from 05:00 to 08:59 local time. */
  "early-commit": 0.22,
  /** Effective number of agents, 1 / sum(share^2) over turn shares. Three equal agents give 3. */
  polyglot: 2.5,
  /** Most active hours of one session inside any 24-hour window. */
  marathoner: 6,
  /** Share of human turns on Saturday and Sunday (an even spread gives 0.286). */
  weekend: 0.36,
  /** Longest run of consecutive active days. */
  regular: 30,
  /** Busiest calendar month's share of the year's human turns. */
  sprinter: 0.25,
  /** Projects that carried real work: directories with at least 1% of known turns and 20 turns. */
  juggler: 8,
  /** Top agent's share of all turns. */
  loyalist: 0.9,
} as const satisfies Record<Exclude<ArchetypeId, "steady">, number>;

/** Human turns needed before time of day, weekend, Sprinter or Loyalist can describe you. */
export const MIN_HUMAN_TURNS = 200;
/** Months with activity needed before one month can stand out (with fewer, a month is a quarter by arithmetic). */
export const SPRINTER_MIN_MONTHS = 5;
/** Cache-cliff dollars as a share of all dollars that earn the Cliff Diver trait (a trait only, never an archetype). */
export const CLIFF_TRAIT_SHARE = 0.05;
/**
 * Score a secondary signal needs to become a trait. Lower than the archetype bar (1): a trait is a small badge
 * ("nearly a Night Shift"), and at 1 most cards would carry none.
 */
export const TRAIT_MIN_SCORE = 0.75;
/** Two scores closer than this are a tie. */
export const SCORE_EPSILON = 1e-9;

export interface PersonaTrait {
  id: ArchetypeId | "cache-cliff";
  /** Short badge text, two words at most. */
  label: string;
  score: number;
}

export interface Persona {
  id: ArchetypeId;
  /** Archetype name, set huge. The renderer breaks it after "The". */
  name: string;
  /** One dry line about the habit, never about the person. */
  line: string;
  theme: ShareThemeId;
  /** signal / threshold of the winner; 0 for Steady Hand. */
  score: number;
  /** Up to two secondary traits, strongest first. */
  traits: PersonaTrait[];
}

const NAMES: Record<ArchetypeId, string> = {
  conductor: "The Conductor",
  arbitrageur: "The Arbitrageur",
  "night-shift": "The Night Shift",
  "early-commit": "The Early Commit",
  polyglot: "The Polyglot",
  marathoner: "The Marathoner",
  weekend: "The Weekend Shipper",
  regular: "The Regular",
  sprinter: "The Sprinter",
  juggler: "The Juggler",
  loyalist: "The Loyalist",
  steady: "The Steady Hand",
};

export const TRAIT_LABELS: Record<PersonaTrait["id"], string> = {
  conductor: "Bot Wrangler",
  arbitrageur: "Plan Breaker",
  "night-shift": "Night Owl",
  "early-commit": "Early Bird",
  polyglot: "Multi-Tool",
  marathoner: "Long Haul",
  weekend: "Weekend Warrior",
  regular: "Streak Keeper",
  sprinter: "Crunch Mode",
  juggler: "Repo Hopper",
  loyalist: "Ride or Die",
  steady: "Steady",
  "cache-cliff": "Cliff Diver",
};

export const ARCHETYPE_THEME: Record<ArchetypeId, ShareThemeId> = {
  conductor: "fleet",
  arbitrageur: "overclock",
  "night-shift": "nocturne",
  "early-commit": "daybreak",
  polyglot: "prism",
  marathoner: "trail",
  weekend: "sunday",
  regular: "metronome",
  sprinter: "sprint",
  juggler: "switchboard",
  loyalist: "anchor",
  steady: "studio",
};

const MONTH_NAMES = [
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

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const finite = (n: number) => (Number.isFinite(n) ? n : 0);
const oneDecimal = (x: number) => (x >= 10 ? String(Math.round(x)) : (Math.round(x * 10) / 10).toString());

export interface PersonaSignals {
  night: number;
  morning: number;
  weekend: number;
  automated: number;
  /** Agents with any turns (shown in copy; scoring uses effectiveAgents). */
  agents: number;
  effectiveAgents: number;
  topAgent: { agent: string; share: number } | null;
  ratio: number;
  longest: number;
  busiest: number | null;
  streak: number;
  projects: number;
  /** Busiest month's share of the year's human turns, with its index (0 = January). */
  sprint: { month: number; share: number; activeMonths: number } | null;
  humanTurns: number;
  /** Cache-cliff dollars / all dollars. */
  cliff: number;
}

export function personaSignals(r: WrappedReport): PersonaSignals {
  const humanTurns = sum(r.hours);
  const hourTotal = Math.max(1, humanTurns);
  const at = (hs: number[]) => sum(hs.map((h) => r.hours[h] ?? 0)) / hourTotal;
  const weekTotal = Math.max(1, sum(r.weekdays));
  const turns = r.totals.turns > 0 ? r.totals.turns : Number.POSITIVE_INFINITY;

  const active = r.agents.filter((a) => a.turns > 0);
  const agentTurns = sum(active.map((a) => a.turns));
  const shares = agentTurns > 0 ? active.map((a) => a.turns / agentTurns) : [];
  const top = active.length ? active.reduce((a, b) => (b.turns > a.turns ? b : a)) : null;

  let sprint: PersonaSignals["sprint"] = null;
  const monthTurns = r.months?.turns;
  if (monthTurns && sum(monthTurns) > 0) {
    const max = Math.max(...monthTurns);
    sprint = { month: monthTurns.indexOf(max), share: max / sum(monthTurns), activeMonths: monthTurns.filter((n) => n > 0).length };
  }

  const cliffDollars = r.cutListAll?.find((c) => c.id === "cache-cliff")?.dollars ?? 0;

  return {
    night: at([22, 23, 0, 1, 2, 3]),
    morning: at([5, 6, 7, 8]),
    weekend: ((r.weekdays[5] ?? 0) + (r.weekdays[6] ?? 0)) / weekTotal,
    automated: r.humansOnly ? 0 : finite((r.automated?.turns ?? 0) / turns),
    agents: active.length,
    effectiveAgents: shares.length ? 1 / sum(shares.map((p) => p * p)) : 0,
    topAgent: top && agentTurns > 0 ? { agent: top.agent, share: top.turns / agentTurns } : null,
    ratio: r.plan && r.plan.paid > 0 ? finite(r.totals.cost / r.plan.paid) : 0,
    longest: finite(r.longestSession?.activeHours ?? 0),
    busiest: humanTurns > 0 ? r.busiest.hour : null,
    streak: r.streak?.days ?? 0,
    projects: r.repos?.active ?? r.repos?.count ?? 0,
    sprint,
    humanTurns,
    cliff: r.totals.cost > 0 && cliffDollars > 0 ? cliffDollars / r.totals.cost : 0,
  };
}

/**
 * signal / threshold for open-ended counts (plan ratio, hours, streak days, projects), with each doubling past the
 * threshold worth +1 instead of the full multiple. Shares top out near 3 to 4.5; without this a 365-day streak (12)
 * or 200 folders (25) would beat every habit on the card. Below the threshold it is the plain ratio, so the
 * qualifying line (score 1) is exactly the threshold.
 */
export function countScore(signal: number, threshold: number): number {
  const x = signal / threshold;
  return x > 1 ? 1 + Math.log2(x) : x;
}

/** Score per archetype, 0 where a guard rules it out. Steady Hand is always 0. */
export function personaScores(r: WrappedReport, s = personaSignals(r)): Record<ArchetypeId, number> {
  const T = PERSONA_THRESHOLDS;
  const enough = s.humanTurns >= MIN_HUMAN_TURNS;
  return {
    conductor: r.humansOnly ? 0 : s.automated / T.conductor,
    arbitrageur: r.plan ? countScore(s.ratio, T.arbitrageur) : 0,
    "night-shift": enough ? s.night / T["night-shift"] : 0,
    "early-commit": enough ? s.morning / T["early-commit"] : 0,
    polyglot: s.effectiveAgents / T.polyglot,
    marathoner: countScore(s.longest, T.marathoner),
    weekend: enough ? s.weekend / T.weekend : 0,
    regular: countScore(s.streak, T.regular),
    sprinter: enough && s.sprint && s.sprint.activeMonths >= SPRINTER_MIN_MONTHS ? s.sprint.share / T.sprinter : 0,
    juggler: countScore(s.projects, T.juggler),
    loyalist: enough && s.topAgent ? s.topAgent.share / T.loyalist : 0,
    steady: 0,
  };
}

/** Archetypes scoring at least min (default 1, the qualifying line), strongest first; ties keep ARCHETYPE_ORDER. */
export function rankPersonas(r: WrappedReport, min = 1): { id: ArchetypeId; score: number }[] {
  const scores = personaScores(r);
  const ranked = ARCHETYPE_ORDER.map((id, order) => ({ id, score: finite(scores[id]), order })).filter(
    (x) => x.id !== "steady" && x.score >= min,
  );
  ranked.sort((a, b) => (Math.abs(a.score - b.score) <= SCORE_EPSILON ? a.order - b.order : b.score - a.score));
  return ranked.map(({ id, score }) => ({ id, score }));
}

function lineFor(id: ArchetypeId, r: WrappedReport, s: PersonaSignals): string {
  const allTime = r.year === null;
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  switch (id) {
    case "conductor":
      return allTime ? "You didn't write code. You ran a fleet." : "You didn't write code this year. You ran a fleet.";
    case "arbitrageur":
      return `Your plan paid for itself ${oneDecimal(s.ratio)} times over. The house noticed.`;
    case "night-shift":
      return "Your best ideas showed up after 10 pm. So did your agents.";
    case "early-commit":
      return "Shipping before the coffee kicked in.";
    case "polyglot": {
      // Count the agents that carried real work, not one stray turn.
      const total = sum(r.agents.map((a) => a.turns));
      const n = Math.max(3, r.agents.filter((a) => total > 0 && a.turns / total >= 0.05).length);
      return `${n} agents, one keyboard. None of them know about the others.`;
    }
    case "marathoner":
      return `${oneDecimal(s.longest)} hours in one sitting. The agent never asked for a break.`;
    case "weekend":
      return "Weekdays were for meetings. Saturdays were for shipping.";
    case "regular":
      return `${s.streak} days in a row. The terminal never got a day off.`;
    case "sprinter":
      return s.sprint
        ? `${pct(s.sprint.share)} of your year happened in ${MONTH_NAMES[s.sprint.month]}. Something was due.`
        : "One month did most of the work. Something was due.";
    case "juggler":
      return `${s.projects} projects, one context window at a time.`;
    case "loyalist": {
      const label = s.topAgent ? (AGENT_LABEL[s.topAgent.agent as keyof typeof AGENT_LABEL] ?? s.topAgent.agent) : "One agent";
      return s.topAgent
        ? `${pct(s.topAgent.share)} ${label}. You found your agent and stopped looking.`
        : "You found your agent and stopped looking.";
    }
    case "steady":
      return allTime ? "Same terminal, same hours. Quietly relentless." : "Same terminal, same hours, all year. Quietly relentless.";
  }
}

export function pickPersona(r: WrappedReport): Persona {
  const s = personaSignals(r);
  const ranked = rankPersonas(r, TRAIT_MIN_SCORE);
  const win = ranked[0] && ranked[0].score >= 1 ? ranked[0] : { id: "steady" as const, score: 0 };
  const candidates: PersonaTrait[] = ranked
    .filter((x) => x.id !== win.id)
    .map((x) => ({ id: x.id, label: TRAIT_LABELS[x.id], score: x.score }));
  const cliffScore = s.cliff / CLIFF_TRAIT_SHARE;
  if (cliffScore >= TRAIT_MIN_SCORE) candidates.push({ id: "cache-cliff", label: TRAIT_LABELS["cache-cliff"], score: cliffScore });
  candidates.sort((a, b) => b.score - a.score);
  return {
    id: win.id,
    name: NAMES[win.id],
    line: lineFor(win.id, r, s),
    theme: ARCHETYPE_THEME[win.id],
    score: win.score,
    traits: candidates.slice(0, 2),
  };
}

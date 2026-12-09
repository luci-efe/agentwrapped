/**
 * Archetypes for the share card: signal-strength scoring.
 *
 * Every archetype has one signal and one threshold. Its score is signal / threshold (open-ended counts: see
 * countScore); only scores of 1 or more
 * qualify, the highest wins, and a tie (within 1e-9) goes to the archetype earlier in ARCHETYPE_ORDER. When nothing
 * reaches 1, the card says Steady Hand.
 *
 * Two extras make cards with the same archetype differ (docs/archetype-v2-design.md section 4): a side (the
 * runner-up archetype at score 1 or more, shown as "+ After Hours"; some pairs have their own joke) and a stamp
 * (one rare badge from signals no archetype uses, such as "DAY ONE"). The copy line is one of two or three
 * variants that quote the person's own numbers, picked by a hash of the report so it never changes between runs.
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
/** Two scores closer than this are a tie. */
export const SCORE_EPSILON = 1e-9;
/** Score the runner-up needs to become the side. Design 4.1 says 1; 0.8 ("nearly a second archetype") gives about four times as many cards a side, which is what the extra variety is for. */
export const SIDE_MIN_SCORE = 0.8;
/** Copy lines longer than this never go on a card (two story lines at 42px). */
export const PERSONA_LINE_MAX = 84;

/** Stamp triggers (docs/archetype-v2-design.md 4.2). First guesses, tuned so each stamp stays rare. */
export const STAMP_RULES = {
  /** Busiest day at API prices, in dollars and as a share of the year. */
  bigDayDollars: 50,
  bigDayShare: 0.08,
  /** Times the most repeated prompt was sent. */
  brokenRecord: 150,
  /** Top model's share of turns. */
  oneModel: 0.85,
  /** Turns needed before ONE-MODEL means anything (one turn is always 100% one model). */
  oneModelMinTurns: 10,
  /** Cache reads as a share of all tokens. */
  cacheBurner: 0.97,
} as const;

/** The runner-up archetype, shown as "+ Label". */
export interface PersonaSide {
  id: ArchetypeId;
  label: string;
  score: number;
}

export type StampId = "big-day" | "broken-record" | "day-one" | "one-model" | "cache-burner";

/** One rare badge from signals no archetype uses. Text is uppercase, 16 characters at most. */
export interface PersonaStamp {
  id: StampId;
  text: string;
}

export interface Persona {
  id: ArchetypeId;
  /** Archetype name, set huge. The renderer breaks it after "The". */
  name: string;
  /** The picked copy line: dry, about the habit, never about the person. */
  line: string;
  /** Every eligible copy line, the picked one first, then the rest shortest first (card fallbacks). */
  lines: string[];
  theme: ShareThemeId;
  /** signal / threshold of the winner; 0 for Steady Hand. */
  score: number;
  side: PersonaSide | null;
  stamp: PersonaStamp | null;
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

/** Side labels. Steady Hand, Loyalist and Arbitrageur are never a side (fallback, wallpaper, and the plan badge). */
export const SIDE_LABELS: Partial<Record<ArchetypeId, string>> = {
  conductor: "Bot Wrangler",
  "night-shift": "After Hours",
  "early-commit": "First Light",
  sprinter: "Crunch Mode",
  regular: "Streak Keeper",
  polyglot: "Multi-Harness",
  marathoner: "Long Haul",
  juggler: "Repo Hopper",
  weekend: "Weekend Crew",
};

/** Pairs that only make sense together replace the side label. Order doesn't matter. */
export const SIDE_COMBOS: [ArchetypeId, ArchetypeId, string][] = [
  ["night-shift", "early-commit", "Never Logged Off"],
  ["marathoner", "night-shift", "3 am Epic"],
  ["regular", "weekend", "No Days Off"],
  ["conductor", "polyglot", "Agent Orchestra"],
];

export const ARCHETYPE_THEME: Record<ArchetypeId, ShareThemeId> = {
  conductor: "fleet",
  arbitrageur: "overclock",
  "night-shift": "nocturne",
  "early-commit": "daybreak",
  polyglot: "prism",
  marathoner: "trail",
  weekend: "sunday",
  regular: "almanac",
  sprinter: "sprint",
  juggler: "switchyard",
  loyalist: "vow",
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

const pct = (x: number) => `${Math.round(x * 100)}%`;
const dollars = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const countText = (n: number) => {
  if (n >= 1e6) return `${(Math.round(n / 1e5) / 10).toString()}M`;
  if (n >= 1e4) return `${Math.round(n / 1e3)}K`;
  return Math.round(n).toLocaleString("en-US");
};
const hourText = (h: number) => `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? "am" : "pm"}`;
const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dayText = (d: string | null | undefined) => {
  const m = d ? /^\d{4}-(\d{2})-(\d{2})/.exec(d) : null;
  return m && Number(m[1]) >= 1 && Number(m[1]) <= 12 ? `${SHORT_MONTHS[Number(m[1]) - 1]} ${Number(m[2])}` : null;
};
const agentName = (a: string) => AGENT_LABEL[a as keyof typeof AGENT_LABEL] ?? a;
const NIGHT_HOURS = [22, 23, 0, 1, 2, 3];
const MORNING_HOURS = [5, 6, 7, 8];

/**
 * Copy variants per archetype (docs/archetype-v2-design.md section 3), in design order. A variant is null when a
 * value it quotes is missing, so only lines that are true for this report survive.
 */
function variants(id: ArchetypeId, r: WrappedReport, s: PersonaSignals): (string | null)[] {
  const allTime = r.year === null;
  const peak = s.busiest;
  switch (id) {
    case "conductor": {
      const sessions = r.automated?.sessions ?? 0;
      return [
        allTime ? "You didn't write code. You ran a fleet." : "You didn't write code this year. You ran a fleet.",
        s.automated > 0 ? `${pct(s.automated)} of your turns ran while you weren't typing. Middle management suits you.` : null,
        sessions >= 2 ? `${countText(sessions)} sessions started by scripts, not you. You just signed off on them.` : null,
      ];
    }
    case "arbitrageur":
      return [
        s.ratio > 0 ? `Your plan paid for itself ${oneDecimal(s.ratio)} times over. The house noticed.` : null,
        r.plan && r.totals.cost >= 1
          ? `${dollars(r.totals.cost)} at list price, on a ${r.plan.label} plan. Somebody in finance just flinched.`
          : null,
        s.ratio > 0 ? `${oneDecimal(s.ratio)}× back on a flat fee. Best trade you ${allTime ? "ever made" : "made all year"}.` : null,
      ];
    case "night-shift":
      return [
        "Your best ideas showed up after 10 pm. So did your agents.",
        s.night > 0 ? `${pct(s.night)} of your turns came after 10 pm. The agents don't sleep either.` : null,
        peak !== null && NIGHT_HOURS.includes(peak)
          ? `Peak hour: ${hourText(peak)}. Your agents know your bedtime better than you do.`
          : null,
      ];
    case "early-commit":
      return [
        "Shipping before the coffee kicked in.",
        s.morning > 0 ? `${pct(s.morning)} of your turns landed before 9 am. Standup was a formality.` : null,
        peak !== null && MORNING_HOURS.includes(peak) ? `Peak hour: ${hourText(peak)}. The inbox could wait. The diff could not.` : null,
      ];
    case "sprinter": {
      if (allTime || !s.sprint) return [];
      const month = MONTH_NAMES[s.sprint.month];
      const turns = r.months?.turns[s.sprint.month] ?? 0;
      return [
        `${pct(s.sprint.share)} of your year happened in ${month}. Something was due.`,
        turns > 0 ? `${month} alone: ${countText(turns)} turns. Deadline or obsession, unclear.` : null,
        `${month} was ${pct(s.sprint.share)} of the year. The other months were warm-up.`,
      ];
    }
    case "regular": {
      const from = dayText(r.streak.from);
      const to = dayText(r.streak.to);
      return [
        s.streak > 0 ? `${s.streak} days in a row. The streak had a streak.` : null,
        s.streak > 0 && from && to ? `${s.streak} straight days, ${from} to ${to}. Didn't miss one.` : null,
        r.totals.activeDays > 0 ? `${r.totals.activeDays} active days. Showing up was the whole trick.` : null,
      ];
    }
    case "polyglot": {
      const total = sum(r.agents.map((a) => a.turns));
      const ranked = r.agents.filter((a) => a.turns > 0).sort((a, b) => b.turns - a.turns);
      const top3 = ranked.slice(0, 3);
      const n = total > 0 ? ranked.filter((a) => a.turns / total >= 0.05).length : 0;
      return [
        top3.length === 3
          ? `${top3.map((a) => `${agentName(a.agent)} ${pct(a.turns / total)}`).join(", ")}. No favourites, officially.`
          : null,
        n >= 3 ? `${n} agents, one keyboard. None of them know about the others.` : null,
        n >= 3 ? `You split the work across ${n} agents. Each one thinks it's the main one.` : null,
      ];
    }
    case "marathoner": {
      const h = s.longest > 0 ? oneDecimal(s.longest) : null;
      const on = dayText(r.longestSession?.date);
      return [
        h ? `${h} hours in one sitting. The agent never asked for a break.` : null,
        h && on ? `${h} hours straight on ${on}. Nobody stood up.` : null,
        h ? `Longest session: ${h} hours. Hydration not logged.` : null,
      ];
    }
    case "juggler": {
      const top = r.repos?.topShare ?? 0;
      return [
        `${s.projects} projects. All of them almost done.`,
        top > 0 && top < 0.5 ? `${s.projects} projects, and the busiest one got only ${pct(top)} of you.` : null,
        `${s.projects} repos in rotation. Context switching is a sport.`,
      ];
    }
    case "weekend": {
      const wd = r.busiest.weekday;
      return [
        "Weekdays were for meetings. Saturdays were for shipping.",
        s.weekend > 0 ? `${pct(s.weekend)} of your turns landed on Saturday and Sunday. Rest is a rumour.` : null,
        wd === 5 || wd === 6 ? `Busiest day: ${wd === 5 ? "Saturdays" : "Sundays"}. The weekend had a backlog.` : null,
      ];
    }
    case "loyalist": {
      const t = s.topAgent;
      const turns = t ? (r.agents.find((a) => a.agent === t.agent)?.turns ?? 0) : 0;
      return [
        t ? `${pct(t.share)} ${agentName(t.agent)}. You found the one.` : null,
        t ? `${agentName(t.agent)} for ${pct(t.share)} of your turns. The others never stood a chance.` : null,
        turns > 0 ? `One agent, ${countText(turns)} turns. Commitment issues: none.` : null,
      ];
    }
    case "steady":
      return [
        allTime ? "Same terminal, same hours. Quietly relentless." : "Same terminal, same hours, all year. Quietly relentless.",
        r.totals.activeDays > 0 ? `${r.totals.activeDays} active days. No spikes, no drama, just merges.` : null,
        peak !== null ? `Peak hour: ${hourText(peak)}. Like a metronome with commit rights.` : null,
      ];
  }
}

/** FNV-1a, 32 bit: the same report always picks the same line. */
export function fnv1a32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** Eligible copy lines for an archetype: the seeded pick first, then the others shortest first. */
export function personaLines(id: ArchetypeId, r: WrappedReport, s = personaSignals(r)): string[] {
  const eligible = variants(id, r, s).filter((l): l is string => !!l && l.length <= PERSONA_LINE_MAX);
  if (!eligible.length) return [];
  const seed = fnv1a32(`${id}:${r.totals.turns}:${r.totals.sessions}:${r.streak.days}`);
  const picked = eligible[seed % eligible.length];
  return [picked, ...eligible.filter((l) => l !== picked).sort((a, b) => a.length - b.length)];
}

/** Runner-up archetype at the qualifying line, never Steady Hand, Loyalist or Arbitrageur; named combos win. */
export function pickSide(primary: ArchetypeId, ranked: { id: ArchetypeId; score: number }[]): PersonaSide | null {
  const next = ranked.find((x) => x.id !== primary && x.score >= SIDE_MIN_SCORE && SIDE_LABELS[x.id]);
  if (!next) return null;
  const combo = SIDE_COMBOS.find(([a, b]) => (a === primary && b === next.id) || (b === primary && a === next.id));
  return { id: next.id, label: combo ? combo[2] : SIDE_LABELS[next.id]!, score: next.score };
}

/** First matching stamp, rarest first (design 4.2). The prompt text never appears; Broken Record is off with redact. */
export function pickStamp(r: WrappedReport, opts: { redact?: boolean } = {}): PersonaStamp | null {
  const R = STAMP_RULES;
  const cost = r.totals.cost;
  const day = r.busiest.day;
  if (day && cost > 0 && day.cost >= R.bigDayDollars && day.cost / cost >= R.bigDayShare) {
    // $10,000 and up reads as "$12K" so the stamp stays short enough for the wide card.
    const amount = day.cost >= 10_000 ? `$${Math.round(day.cost / 1000).toLocaleString("en-US")}K` : dollars(day.cost);
    return { id: "big-day", text: `${amount} IN A DAY` };
  }
  const prompt = r.topPrompt;
  if (!opts.redact && prompt && prompt.text !== "[hidden]" && prompt.count >= R.brokenRecord)
    return { id: "broken-record", text: `SAID IT ${prompt.count.toLocaleString("en-US")}×` };
  if (r.year && r.firstSession?.date && /^\d{4}-01-0[1-3]/.test(r.firstSession.date) && r.firstSession.date.startsWith(String(r.year)))
    return { id: "day-one", text: "DAY ONE" };
  const topModel = r.models.filter((m) => m.model !== "unknown").sort((a, b) => b.turnShare - a.turnShare)[0];
  if (topModel && r.totals.turns >= R.oneModelMinTurns && topModel.turnShare >= R.oneModel) return { id: "one-model", text: "ONE-MODEL" };
  const tokens = r.totals.tokens;
  if (tokens.total > 0 && tokens.cacheRead / tokens.total >= R.cacheBurner) return { id: "cache-burner", text: "CACHE BURNER" };
  return null;
}

export function pickPersona(r: WrappedReport, opts: { redact?: boolean } = {}): Persona {
  const s = personaSignals(r);
  const ranked = rankPersonas(r, Math.min(1, SIDE_MIN_SCORE));
  const win = ranked[0] && ranked[0].score >= 1 ? ranked[0] : { id: "steady" as const, score: 0 };
  const lines = personaLines(win.id, r, s);
  return {
    id: win.id,
    name: NAMES[win.id],
    line: lines[0] ?? NAMES[win.id],
    lines,
    theme: ARCHETYPE_THEME[win.id],
    score: win.score,
    side: pickSide(win.id, ranked),
    stamp: pickStamp(r, opts),
  };
}

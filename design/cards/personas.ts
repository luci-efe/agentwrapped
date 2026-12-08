/**
 * Archetypes and their colour themes for the share cards.
 * Pure data and one picker: no DOM, no network. Every rule reads fields WrappedReport already has.
 * Design notes: design/cards/SPEC.md.
 */
import type { WrappedReport } from "../../packages/core/src/report";

export type ThemeId = "nocturne" | "daybreak" | "overclock" | "fleet" | "trail" | "sunday" | "studio";

export interface CardTheme {
  /** Card field. */
  bg: string;
  /** Headlines and numbers. 7:1 or better on bg. */
  ink: string;
  /** Labels and small copy. 4.5:1 or better on bg. */
  muted: string;
  /** The one loud colour: the busiest hour, the badge. 3:1 or better on bg (large marks only). */
  pop: string;
  /** Text on the pop badge. 4.5:1 or better on pop. */
  onPop: string;
  /** Quiet marks: the other 23 clock spokes, rules. */
  shape: string;
}

export const THEMES: Record<ThemeId, CardTheme> = {
  // Contrast ratios are checked by design/cards/contrast.ts; keep it passing when you change a value.
  nocturne: { bg: "#120f2e", ink: "#f4f1ff", muted: "#aba5d8", pop: "#c8ff3d", onPop: "#120f2e", shape: "#3a3194" },
  daybreak: { bg: "#ffefd9", ink: "#23140a", muted: "#6b5243", pop: "#c8380a", onPop: "#ffffff", shape: "#f6c49a" },
  overclock: { bg: "#ff3d6e", ink: "#1a0710", muted: "#3f0b1c", pop: "#fff3f6", onPop: "#1a0710", shape: "#ff86a5" },
  fleet: { bg: "#1b3bff", ink: "#ffffff", muted: "#cdd4ff", pop: "#ffd43b", onPop: "#101a66", shape: "#4d68ff" },
  trail: { bg: "#0c3a2d", ink: "#ebfff5", muted: "#9fcab7", pop: "#ff8a3d", onPop: "#0c3a2d", shape: "#1d6650" },
  sunday: { bg: "#ffd84d", ink: "#1b1400", muted: "#5a4700", pop: "#6a1fff", onPop: "#ffffff", shape: "#f2b600" },
  studio: { bg: "#161214", ink: "#f7f0f0", muted: "#b3a7a9", pop: "#ff5c82", onPop: "#161214", shape: "#3d2f34" },
};

export interface Persona {
  id: string;
  /** Archetype name, set huge. Two to three words; the renderer breaks it after "The". */
  name: string;
  /** One line under the name: dry, specific, never mean about the person, only about the habit. */
  line: string;
  theme: ThemeId;
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const oneDecimal = (h: number) => (h >= 10 ? `${Math.round(h)}` : h.toFixed(1).replace(/\.0$/, ""));

/** Shares used by the picker. Exported so the terminal and the web story can say why. */
export function signals(r: WrappedReport) {
  const hourTotal = Math.max(1, sum(r.hours));
  const at = (hs: number[]) => sum(hs.map((h) => r.hours[h] ?? 0)) / hourTotal;
  const weekTotal = Math.max(1, sum(r.weekdays));
  const turns = Math.max(1, r.totals.turns);
  return {
    night: at([22, 23, 0, 1, 2, 3]),
    morning: at([5, 6, 7, 8]),
    weekend: ((r.weekdays[5] ?? 0) + (r.weekdays[6] ?? 0)) / weekTotal,
    automated: (r.automated?.turns ?? 0) / turns,
    agents: r.agents.filter((a) => a.turns > 0).length,
    ratio: r.plan && r.plan.paid > 0 ? r.totals.cost / r.plan.paid : 0,
    longest: r.longestSession?.activeHours ?? 0,
    busiest: r.busiest.hour,
  };
}

/** First match wins. The order puts the rarest, most postable archetypes first. */
export function pickPersona(r: WrappedReport): Persona {
  const s = signals(r);
  if (s.automated >= 0.35)
    return { id: "conductor", name: "The Conductor", line: "You didn't write code this year. You ran a fleet.", theme: "fleet" };
  if (s.ratio >= 5)
    return {
      id: "arbitrageur",
      name: "The Arbitrageur",
      line: `Your plan paid for itself ${Math.floor(s.ratio)} times over. The house noticed.`,
      theme: "overclock",
    };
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
      line: `${oneDecimal(s.longest)} hours in one sitting. The agent never asked for a break.`,
      theme: "trail",
    };
  if (s.weekend >= 0.3)
    return {
      id: "weekend",
      name: "The Weekend Shipper",
      line: "Weekdays were for meetings. Saturdays were for shipping.",
      theme: "sunday",
    };
  return { id: "steady", name: "The Steady Hand", line: "Same terminal, same hours, all year. Quietly relentless.", theme: "studio" };
}

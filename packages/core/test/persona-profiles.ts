// Synthetic developer profiles for the archetype distribution test. Made-up ranges, not measured populations:
// the test checks that scoring spreads varied habits across every archetype instead of collapsing onto one.
import type { PersonaSpec } from "./persona-fixtures";

type Rand = () => number;
const between = (r: Rand, lo: number, hi: number) => lo + (hi - lo) * r();
const int = (r: Rand, lo: number, hi: number) => Math.floor(between(r, lo, hi + 1));

/** Turn shares for k agents, the first one heaviest. */
function shares(r: Rand, k: number, lead: number): number[] {
  if (k === 1) return [1];
  const rest = Array.from({ length: k - 1 }, () => 0.2 + r());
  const sum = rest.reduce((a, b) => a + b, 0);
  return [lead, ...rest.map((x) => ((1 - lead) * x) / sum)];
}

function months(r: Rand, turns: number, active: number, spike: number): number[] {
  const m = new Array(12).fill(0);
  const start = int(r, 0, 12 - active);
  const w = Array.from({ length: active }, () => 0.6 + r() * 0.8);
  const peak = int(r, 0, active - 1);
  w[peak] *= spike;
  const sum = w.reduce((a, b) => a + b, 0);
  w.forEach((x, i) => (m[start + i] = Math.round((turns * x) / sum)));
  return m;
}

/** One habit profile per draw; weights roughly follow who runs a CLI like this. */
export function drawProfile(r: Rand): { profile: string; spec: PersonaSpec } {
  const p = r();
  const turns = int(r, 300, 25_000);
  const base: PersonaSpec = {
    humanTurns: turns,
    night: between(r, 0.02, 0.24),
    morning: between(r, 0.01, 0.16),
    weekend: between(r, 0.05, 0.3),
    longest: between(r, 0.5, 5),
    streak: int(r, 2, 24),
    projects: int(r, 1, 6),
    months: months(r, turns, int(r, 1, 12), between(r, 1, 1.6)),
  };
  // Stamp signals, independent of the habit profile. Made-up ranges.
  base.cost = between(r, 40, 3_000);
  // Most years have a flat busiest day (1% to 4% of spend); a few have one huge day.
  const dayShare = () => 0.01 + 0.1 * r() ** 3;
  base.bigDay = base.cost * dayShare();
  // Assumed, not measured: most people's most repeated prompt ("continue", "yes") lands in the tens, and about
  // one in ten sends it 150 times or more. Stamp rates here check the rule order, not real-world frequency.
  base.promptCount = int(r, 2, 40) + Math.round(300 * r() ** 6);
  base.firstDate = r() < 0.1 ? `2026-01-0${int(r, 1, 3)}` : `2026-0${int(r, 1, 9)}-1${int(r, 0, 9)}`;
  base.modelShare = between(r, 0.3, 0.95);
  base.cacheShare = between(r, 0.6, 0.975);
  const agentsFor = (k: number, lead: number) => shares(r, k, lead).map((s) => Math.round(s * turns));
  base.agentTurns = agentsFor(int(r, 1, 3), between(r, 0.55, 0.88));

  if (p < 0.16)
    return { profile: "light", spec: { ...base, humanTurns: int(r, 20, 260), streak: int(r, 1, 8), longest: between(r, 0.2, 2) } };
  if (p < 0.27) return { profile: "night owl", spec: { ...base, night: between(r, 0.22, 0.6) } };
  if (p < 0.35) return { profile: "early riser", spec: { ...base, morning: between(r, 0.15, 0.45), night: between(r, 0, 0.1) } };
  if (p < 0.43) return { profile: "weekend tinkerer", spec: { ...base, weekend: between(r, 0.3, 0.7) } };
  if (p < 0.51) return { profile: "multi-harness", spec: { ...base, agentTurns: agentsFor(int(r, 3, 6), between(r, 0.2, 0.45)) } };
  if (p < 0.58) return { profile: "bots", spec: { ...base, automated: Math.round(turns * between(r, 0.15, 0.7)) } };
  if (p < 0.65) {
    const paid = 200;
    const cost = paid * between(r, 1, 14);
    return { profile: "subscription", spec: { ...base, paid, cost, bigDay: cost * dayShare() } };
  }
  if (p < 0.72) return { profile: "long sessions", spec: { ...base, longest: between(r, 4, 16) } };
  if (p < 0.79) return { profile: "daily", spec: { ...base, streak: int(r, 20, 120) } };
  if (p < 0.86) return { profile: "deadline", spec: { ...base, months: months(r, turns, int(r, 5, 12), between(r, 2, 5)) } };
  if (p < 0.93) return { profile: "many repos", spec: { ...base, projects: int(r, 5, 30) } };
  return { profile: "one tool", spec: { ...base, agentTurns: agentsFor(int(r, 1, 2), between(r, 0.86, 1)) } };
}

import { compact, hourLabel, pct, usd, WEEKDAYS } from "./format";
import type { WrappedReport } from "./report";

interface Line {
  score: number;
  text: string;
}

/** Rule-based roast from the user's own numbers. No network, no model. Returns the 3 sharpest lines. */
export function buildRoast(r: WrappedReport): string[] {
  const out: Line[] = [];
  const add = (score: number, text: string) => out.push({ score, text });
  const cost = r.totals.cost;
  const cut = (id: string) => r.cutListAll.find((c) => c.id === id);
  // Only claim "this year" when the report is one year and the logs reach back to January; otherwise "since Sep 22".
  const from = r.range.from;
  const period = from && (r.year === null || from >= `${r.year}-02-01`) ? `since ${shortDate(from)}` : r.year !== null ? "this year" : "";
  const floor = (r.unpricedTurns ?? 0) > 0 ? "At least " : "";

  if (cost >= 50)
    add(
      Math.log10(cost) * 2,
      `${floor}${usd(cost)} in tokens${period ? ` ${period}` : ""}. That's ${compact(cost / 5)} flat whites, and not one of them wrote a test.`,
    );
  const plan = r.plan;
  if (plan && plan.paid > 0 && plan.ratio >= 2 && cost > 0)
    add(
      4 + Math.log10(plan.ratio) * 2,
      `You paid ${usd(plan.paid)} for your ${plan.label} and ran ${usd(cost)} of API-priced work. Somebody's finance team is crying, and it isn't yours.`,
    );
  if (r.topPrompt && r.topPrompt.count >= 5 && r.topPrompt.text !== "[hidden]") {
    const short = r.topPrompt.text.length <= 24;
    add(
      3 + Math.log10(r.topPrompt.count) * 2,
      short
        ? `You typed “${r.topPrompt.text}” ${r.topPrompt.count.toLocaleString("en-US")} times. At some point that stops being a prompt and becomes a prayer.`
        : `Your most-repeated prompt went out ${r.topPrompt.count.toLocaleString("en-US")} times. Have you considered a keyboard shortcut, or a therapist.`,
    );
  }
  const h = r.busiest.hour;
  if (h !== null && (h >= 23 || h <= 4))
    add(6, `Your busiest hour was ${hourLabel(h)}. Nothing good has ever been merged at ${hourLabel(h)}.`);
  else if (h !== null && h >= 5 && h <= 7)
    add(4, `Busiest hour: ${hourLabel(h)}. You and your agent are up before the coffee. Concerning for both of you.`);
  const wd = r.busiest.weekday;
  if (wd !== null && wd >= 5)
    add(5, `Your busiest day was ${WEEKDAYS[wd]}. The agent doesn't get weekends either, but at least it isn't paying.`);
  const top = r.models[0];
  if (top && top.turnShare >= 0.7 && r.models.length > 1)
    add(4 + top.turnShare * 3, `${pct(top.turnShare)} of your turns went to ${top.model}. You hired a surgeon to change light bulbs.`);
  const cliff = cut("cache-cliff");
  if (cliff?.measurable && cliff.count && cliff.count >= 10 && cliff.dollars)
    add(
      4 + Math.log10(cliff.count),
      `You let the cache go cold ${cliff.count.toLocaleString("en-US")} times. Every coffee break cost about ${usd(cliff.dollars / cliff.count)}.`,
    );
  const ls = r.longestSession;
  if (ls && ls.activeHours >= 6)
    add(
      3 + ls.activeHours / 4,
      `Your longest session ran ${Math.round(ls.activeHours)} active hours. That's not a session, that's a hostage situation.`,
    );
  const polls = cut("finished-subagents");
  if (polls?.measurable && polls.count && polls.count >= 5)
    add(
      5,
      `You checked on subagents that were already done ${polls.count.toLocaleString("en-US")} times. They were done. They were always done.`,
    );
  const skills = cut("unused-skills");
  if (skills?.measurable && skills.count && skills.count >= 5)
    add(4 + Math.log10(skills.count), `${skills.count} skills installed and never used. A gym membership, but for prompts.`);
  const readShare = r.totals.tokens.total ? r.totals.tokens.cacheRead / r.totals.tokens.total : 0;
  if (readShare >= 0.85) add(4, `${pct(readShare)} of your tokens were the agent re-reading things it already knew. Relatable, honestly.`);
  if (r.streak.days >= 21)
    add(
      3 + r.streak.days / 30,
      `${r.streak.days} days in a row without a day off. Your agent has seen more of you than your friends have.`,
    );
  if (r.totals.tokens.total > 0 && r.totals.tokens.total < 5_000_000)
    add(2, `${compact(r.totals.tokens.total)} tokens${period ? ` ${period}` : ""}. Your agent is bored and thinking about other users.`);
  if (!out.length) add(1, "Not much to roast. Either you're very disciplined or you're hiding logs somewhere.");
  return out
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((l) => l.text);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-09-22" -> "Sep 22". */
function shortDate(d: string): string {
  return `${MONTHS[Number(d.slice(5, 7)) - 1] ?? ""} ${Number(d.slice(8, 10))}`.trim();
}

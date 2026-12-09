import {
  AGENT_LABEL,
  compact,
  hourLabel,
  pct,
  pickPersona,
  plural,
  shareDate,
  shareModelName,
  usd,
  WEEKDAYS,
  type WrappedReport,
} from "@agentwrapped/core";
import { padEnd, padStart, type Styles, wrapText } from "./style";

export const PRIVACY_LINE =
  "agentwrapped reads your agent logs on this machine. Nothing leaves it: no network calls, no telemetry, no API key.";

const BLOCKS = " ▁▂▃▄▅▆▇█";
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** A finite number above zero. */
const ok = (n: number | null | undefined): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;
const sum = (xs: number[]) => xs.reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0);
const int = (n: number) => Math.round(n).toLocaleString("en-US");
const hours = (h: number) => (h >= 10 ? `${Math.round(h)}` : (Math.round(h * 10) / 10).toString());

export function spark(values: number[]): string {
  const max = Math.max(1, ...values);
  return values.map((v) => BLOCKS[v === 0 ? 0 : Math.max(1, Math.round((v / max) * 8))]).join("");
}

/** True when some turns had no list price, so dollars are a floor. */
const isFloor = (r: WrappedReport) => (r.unpricedTurns ?? 0) > 0 || r.agents.some((a) => (a.unpricedTurns ?? 0) > 0);

/** "Jan 6 to Nov 26", or "since Sep 22" when the harness started after January of a single-year report. */
function rangeText(r: WrappedReport, range: { from: string | null; to: string | null } | undefined): string | null {
  const from = range?.from ? shareDate(range.from) : null;
  const to = range?.to ? shareDate(range.to) : null;
  if (!from) return null;
  if (r.year && range?.from && range.from > `${r.year}-01-31`) return `since ${from}`;
  return to && to !== from ? `${from} to ${to}` : from;
}

/** The plan line: "Claude Pro: $240 flat for 12 months. 7.1x back at API prices." Null without a plan. */
export function planLine(r: WrappedReport): string | null {
  const p = r.plan;
  if (!p || !ok(p.paid) || !ok(r.totals.cost)) return null;
  const ratio = r.totals.cost / p.paid;
  const months = ok(p.months) ? ` for ${p.months} ${p.months === 1 ? "month" : "months"}` : "";
  const got =
    ratio >= 1
      ? `${ratio >= 2 ? Math.floor(ratio) : (Math.floor(ratio * 10) / 10).toFixed(1)}x back at API prices`
      : `used ${Math.max(1, Math.round(ratio * 100))}% of it at API prices`;
  return `You paid ${usd(p.paid)} flat${p.label ? ` (${p.label})` : ""}${months}. ${got[0].toUpperCase()}${got.slice(1)}.`;
}

/** The automated-slice line, or null when there is none (or it was removed with --humans-only). */
export function automatedLine(r: WrappedReport): string | null {
  if (r.humansOnly) return "Automated sessions left out (--humans-only): every number is yours alone.";
  const a = r.automated;
  if (!a || !ok(a.turns)) return null;
  const sessions = ok(a.sessions) ? ` in ${int(a.sessions)} ${plural(a.sessions, "session")}` : "";
  const extra = [
    ok(r.totals.turns) ? `${Math.max(1, Math.round((a.turns / r.totals.turns) * 100))}% of turns` : null,
    ok(a.cost) ? usd(a.cost) : null,
  ].filter(Boolean);
  return `Your agents: ${int(a.turns)} ${plural(a.turns, "turn")}${sessions}${extra.length ? ` (${extra.join(", ")})` : ""}, run by bots and scripts for you.`;
}

/** The terminal summary. Width-aware, no dependencies. Any stat whose data is missing is left out. */
export function renderTerminal(r: WrappedReport, s: Styles, width = 80, redact = false): string {
  const W = Math.max(60, Math.min(width, 96));
  const inner = W - 4;
  const L: string[] = [];
  const pad = "  ";
  const rule = () => L.push(pad + s.muted("─".repeat(inner)));
  const head = (t: string) => {
    L.push("");
    L.push(pad + s.muted(t.toUpperCase()));
  };
  const para = (text: string, style: (x: string) => string = s.muted) => {
    for (const w of wrapText(text, inner)) L.push(`${pad}${style(w)}`);
  };
  const title = `Agent Wrapped${r.year ? ` ${r.year}` : ""}`;
  const conversations = ok(r.cursor?.conversations) ? (r.cursor?.conversations ?? 0) : 0;
  const active = r.agents.filter((a) => ok(a.turns) || (a.agent === "cursor" && conversations));
  const names = active.map((a) => AGENT_LABEL[a.agent] ?? a.agent).join(" + ");

  L.push("");
  L.push(pad + padEnd(s.bold(title.toUpperCase()), inner - names.length) + s.muted(names));
  rule();
  if (!ok(r.totals.turns) && !conversations) {
    L.push("");
    L.push(`${pad}No agent logs found${r.year ? ` for ${r.year}` : ""}.`);
    for (const a of r.agents)
      L.push(`${pad}${s.muted(`· ${a.agent}: ${a.found ? "folder found, nothing in range" : (a.note ?? "not found")}`)}`);
    L.push("");
    L.push(`${pad}${s.muted("Try --year all, or check ~/.claude/projects and ~/.codex/sessions exist.")}`);
    L.push("");
    return L.join("\n");
  }

  // The headline number: dollars, else tokens, else turns, else Cursor conversations.
  L.push("");
  const floor = isFloor(r);
  if (ok(r.totals.cost))
    L.push(`${pad}${s.bold(s.accent(`${floor ? "at least " : ""}${usd(r.totals.cost)}`))}  ${s.muted("estimated at API list prices")}`);
  else if (ok(r.totals.tokens?.total))
    L.push(`${pad}${s.bold(s.accent(compact(r.totals.tokens.total)))}  ${s.muted("tokens through your agents")}`);
  else if (ok(r.totals.turns)) L.push(`${pad}${s.bold(s.accent(int(r.totals.turns)))}  ${s.muted("turns with your agents")}`);
  else L.push(`${pad}${s.bold(s.accent(int(conversations)))}  ${s.muted("conversations in Cursor")}`);
  const sub = [
    ok(r.totals.tokens?.total) ? `${compact(r.totals.tokens.total)} tokens` : null,
    ok(r.totals.turns) ? `${compact(r.totals.turns)} ${plural(r.totals.turns, "turn")}` : null,
    ok(r.totals.sessions) ? `${compact(r.totals.sessions)} ${plural(r.totals.sessions, "session")}` : null,
    ok(r.totals.activeDays) ? `${int(r.totals.activeDays)} ${plural(r.totals.activeDays, "day")}` : null,
  ].filter(Boolean);
  if (sub.length) L.push(`${pad}${sub.join(s.muted("  ·  "))}`);
  const plan = planLine(r);
  if (plan) para(plan, s.bold);
  if (r.range?.from) L.push(`${pad}${s.muted(`${r.range.from} to ${r.range.to}, ${r.timeZone}`)}`);

  const persona = pickPersona(r, { redact });
  const personaHead = [persona.name, persona.side ? `+ ${persona.side.label}` : null, persona.stamp ? `[${persona.stamp.text}]` : null]
    .filter(Boolean)
    .join("  ");
  L.push("");
  L.push(`${pad}${s.bold(personaHead)}`);
  if (persona.line && persona.line !== persona.name) para(persona.line, s.muted);

  if (r.roast?.length) {
    L.push("");
    for (const line of r.roast) for (const w of wrapText(line, inner - 4)) L.push(`${pad}${s.accent("▌ ")}${w}`);
  }

  // Per harness: turns, share, cost and the days it covers.
  const harness = r.agents.filter((a) => ok(a.turns));
  if (harness.length || conversations) {
    head("Agents");
    const nameW = Math.max(8, ...harness.map((a) => (AGENT_LABEL[a.agent] ?? a.agent).length)) + 2;
    for (const a of harness) {
      const share = ok(r.totals.turns) ? `${Math.max(1, Math.round((a.turns / r.totals.turns) * 100))}%` : "";
      const bits = [
        `${int(a.turns)} ${plural(a.turns, "turn")}`,
        ok(a.cost) ? `${(a.unpricedTurns ?? 0) > 0 ? "at least " : ""}${usd(a.cost)}` : null,
        ok(a.automatedTurns) ? `${int(a.automatedTurns)} automated` : null,
      ].filter(Boolean);
      const range = rangeText(r, a.range);
      L.push(
        `${pad}${padEnd(s.bold(AGENT_LABEL[a.agent] ?? a.agent), nameW)}${padStart(share, 4)}  ${bits.join(s.muted(" · "))}${range ? `  ${s.muted(range)}` : ""}`,
      );
    }
    if (conversations && !harness.some((a) => a.agent === "cursor"))
      L.push(
        `${pad}${padEnd(s.bold("Cursor"), nameW)}${padStart("", 4)}  ${int(conversations)} conversations  ${s.muted("counted, not priced")}`,
      );
    const auto = automatedLine(r);
    if (auto) {
      L.push("");
      para(auto, (x) => x);
    }
  }

  head("Highlights");
  const kv = (k: string, v: string, sub = "") => L.push(`${pad}${padEnd(s.muted(k), 18)}${s.bold(v)}${sub ? `  ${s.muted(sub)}` : ""}`);
  const h = r.busiest?.hour;
  if (sum(r.hours ?? []) > 0 && typeof h === "number")
    kv(
      "Busiest hour",
      hourLabel(h),
      typeof r.busiest.weekday === "number" && WEEKDAYS[r.busiest.weekday] ? `${WEEKDAYS[r.busiest.weekday]}s are busiest` : "",
    );
  const ls = r.longestSession;
  if (ls && ls.activeHours >= 0.1)
    kv(
      "Longest session",
      `${hours(ls.activeHours)}h`,
      `${AGENT_LABEL[ls.agent] ?? ls.agent}${ok(ls.turns) ? `, ${compact(ls.turns)} ${plural(ls.turns, "turn")}` : ""}`,
    );
  if (r.streak && r.streak.days >= 2) {
    const from = shareDate(r.streak.from ?? "");
    const to = shareDate(r.streak.to ?? "");
    kv("Streak", `${int(r.streak.days)} days`, from && to ? `${from} to ${to}` : "");
  }
  const top = r.models.find((m) => ok(m.turns) && m.model !== "unknown");
  if (top) kv("Top model", shareModelName(top.model), `${ok(top.cost) ? `${usd(top.cost)}, ` : ""}${pct(top.turnShare)} of turns`);
  const bd = r.busiest?.day;
  if (bd && ok(bd.turns))
    kv(
      "Biggest day",
      ok(bd.cost) ? usd(bd.cost) : `${compact(bd.turns)} ${plural(bd.turns, "turn")}`,
      `${bd.date}${ok(bd.cost) ? `, ${compact(bd.turns)} ${plural(bd.turns, "turn")}` : ""}`,
    );
  const m = r.months;
  if (m && m.turns.length === 12 && sum(m.turns) > 0) {
    const peak = m.turns.indexOf(Math.max(...m.turns));
    const run =
      m.biggest && m.biggest.month === peak && m.biggest.hours >= 0.5
        ? `, a ${hours(m.biggest.hours)}h session on ${shareDate(m.biggest.date)}`
        : "";
    kv("Biggest month", MONTHS[peak], `${compact(m.turns[peak])} ${plural(m.turns[peak], "turn")}${run}`);
  }
  if (r.repos && r.repos.count >= 2)
    kv("Projects", int(r.repos.count), ok(r.repos.topShare) ? `top one has ${pct(r.repos.topShare)} of turns` : "");
  const fs = r.firstSession;
  if (fs?.date) kv("First session", `${shareDate(fs.date) ?? fs.date}${fs.time ? `, ${fs.time}` : ""}`, AGENT_LABEL[fs.agent] ?? fs.agent);
  if (r.topPrompt && r.topPrompt.count >= 2)
    kv(
      "Top prompt",
      `${r.topPrompt.count.toLocaleString("en-US")}x`,
      r.topPrompt.text === "[hidden]" ? "text hidden" : `"${r.topPrompt.text}"`,
    );

  const models = r.models.filter((x) => ok(x.turns)).slice(0, 6);
  if (models.length) {
    head("Models");
    const maxCost = Math.max(1e-9, ...models.map((x) => x.cost));
    const priced = models.some((x) => ok(x.cost));
    const nameW = Math.min(24, Math.max(...models.map((x) => x.model.length)) + 2);
    const barW = Math.max(10, inner - nameW - 24);
    for (const x of models) {
      const share = priced ? x.cost / maxCost : x.turnShare / Math.max(1e-9, models[0].turnShare);
      const n = Math.max(share > 0 ? 1 : 0, Math.round(share * barW));
      const name = x.model.length > nameW - 2 ? `${x.model.slice(0, nameW - 3)}…` : x.model;
      L.push(
        `${pad}${padEnd(name, nameW)}${s.accent("█".repeat(n))}${s.muted("░".repeat(barW - n))} ${padStart(ok(x.cost) ? usd(x.cost) : "unpriced", 8)} ${s.muted(padStart(pct(x.turnShare), 5))}`,
      );
    }
    if (r.models.length > models.length) L.push(`${pad}${s.muted(`+ ${r.models.length - models.length} more`)}`);
  }

  if (sum(r.hours ?? []) > 0) {
    head("When you work");
    L.push(`${pad}${s.accent(spark(r.hours))}   ${s.muted("busiest")} ${typeof h === "number" ? hourLabel(h) : ""}`);
    L.push(`${pad}${s.muted("12a   6a    12p   6p   ")}`);
    if (sum(r.weekdays ?? []) > 0) {
      const wdMax = Math.max(1, ...r.weekdays);
      L.push(
        `${pad}${r.weekdays.map((v, i) => `${WEEKDAYS[i].slice(0, 2)} ${s.accent(BLOCKS[v ? Math.max(1, Math.round((v / wdMax) * 8)) : 0])}`).join("  ")}`,
      );
    }
  }

  if (r.cutList?.length) {
    head("The cut list");
    r.cutList.forEach((c, i) => {
      const money = c.measurable ? (ok(c.dollars) ? usd(c.dollars) : "nothing") : "unpriced";
      L.push(
        `${pad}${s.muted(`${i + 1}.`)} ${padEnd(s.bold(s.accent(money)), 9)} ${s.bold(c.title)}${c.estimate ? s.muted("  est.") : ""}`,
      );
      for (const w of wrapText(c.headline, inner - 13)) L.push(`${pad}            ${w}`);
      for (const [j, w] of wrapText(c.action, inner - 15).entries()) L.push(`${pad}            ${j === 0 ? s.green("→ ") : "  "}${w}`);
    });
    const hidden = (r.cutListAll ?? []).filter((c) => !r.cutList.includes(c));
    for (const c of hidden) L.push(`${pad}${s.muted(`   also: ${c.title}${c.measurable && ok(c.dollars) ? `, ${usd(c.dollars)}` : ""}`)}`);
  }

  head("Fine print");
  for (const n of r.notes ?? [])
    for (const [j, w] of wrapText(n, inner - 2).entries()) L.push(`${pad}${s.muted(j === 0 ? `· ${w}` : `  ${w}`)}`);
  if (r.pricing) L.push(`${pad}${s.muted(`· Prices: ${r.pricing.name}, snapshot ${r.pricing.date}.`)}`);
  L.push("");
  L.push(
    `${pad}${s.bold("--share")} ${s.muted("card images")}   ${s.bold("--open")} ${s.muted("HTML card")}   ${s.bold("watch")} ${s.muted("live cache timer")}   ${s.bold("--json")} ${s.muted("raw report")}`,
  );
  L.push("");
  return L.join("\n");
}

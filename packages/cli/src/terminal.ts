import { cardFacts, compact, hourLabel, pct, usd, WEEKDAYS, type WrappedReport } from "@agentwrapped/core";
import { padEnd, padStart, type Styles, wrapText } from "./style";

export const PRIVACY_LINE =
  "agentwrapped reads your agent logs on this machine. Nothing leaves it: no network calls, no telemetry, no API key.";

const BLOCKS = " ▁▂▃▄▅▆▇█";

export function spark(values: number[]): string {
  const max = Math.max(1, ...values);
  return values.map((v) => BLOCKS[v === 0 ? 0 : Math.max(1, Math.round((v / max) * 8))]).join("");
}

/** The terminal summary. Width-aware, no dependencies. */
export function renderTerminal(r: WrappedReport, s: Styles, width = 80): string {
  const W = Math.max(60, Math.min(width, 96));
  const inner = W - 4;
  const f = cardFacts(r);
  const L: string[] = [];
  const pad = "  ";
  const rule = () => L.push(pad + s.muted("─".repeat(inner)));
  const head = (t: string) => {
    L.push("");
    L.push(pad + s.muted(t.toUpperCase()));
  };

  L.push("");
  L.push(pad + padEnd(s.bold(f.title.toUpperCase()), inner - f.agents.length) + s.muted(f.agents));
  rule();
  if (!r.totals.turns && !r.cursor?.conversations) {
    L.push("");
    L.push(`${pad}No agent logs found${r.year ? ` for ${r.year}` : ""}.`);
    for (const a of r.agents)
      L.push(`${pad}${s.muted(`· ${a.agent}: ${a.found ? "folder found, nothing in range" : (a.note ?? "not found")}`)}`);
    L.push("");
    L.push(`${pad}${s.muted("Try --year all, or check ~/.claude/projects and ~/.codex/sessions exist.")}`);
    L.push("");
    return L.join("\n");
  }
  L.push("");
  L.push(`${pad}${s.bold(s.accent(f.cost))}  ${s.muted("estimated at API list prices")}`);
  L.push(`${pad}${f.subline.replace(/ {2}· {2}/g, s.muted("  ·  "))}`);
  if (r.range.from) L.push(`${pad}${s.muted(`${r.range.from} to ${r.range.to}, ${r.timeZone}`)}`);

  if (r.roast.length) {
    L.push("");
    for (const line of r.roast) {
      const wrapped = wrapText(line, inner - 4);
      wrapped.forEach((w, i) => L.push(`${pad}${i === 0 ? s.accent("▌ ") : s.accent("▌ ")}${w}`));
    }
  }

  head("Highlights");
  const kv = (k: string, v: string, sub = "") => L.push(`${pad}${padEnd(s.muted(k), 18)}${s.bold(v)}${sub ? `  ${s.muted(sub)}` : ""}`);
  for (const st of f.stats) kv(st.label, st.value, st.sub);
  const bd = r.busiest.day;
  if (bd) kv("Biggest day", usd(bd.cost), `${bd.date}, ${compact(bd.turns)} turns`);
  if (r.topPrompt)
    kv(
      "Top prompt",
      `${r.topPrompt.count.toLocaleString("en-US")}x`,
      r.topPrompt.text === "[hidden]" ? "text hidden" : `"${r.topPrompt.text}"`,
    );

  head("Models");
  const top = r.models.slice(0, 6);
  const maxCost = Math.max(1e-9, ...top.map((m) => m.cost));
  const nameW = Math.min(24, Math.max(...top.map((m) => m.model.length)) + 2);
  const barW = Math.max(10, inner - nameW - 24);
  for (const m of top) {
    const n = Math.max(m.cost > 0 ? 1 : 0, Math.round((m.cost / maxCost) * barW));
    L.push(
      `${pad}${padEnd(m.model.length > nameW - 2 ? `${m.model.slice(0, nameW - 3)}…` : m.model, nameW)}${s.accent("█".repeat(n))}${s.muted("░".repeat(barW - n))} ${padStart(usd(m.cost), 8)} ${s.muted(padStart(pct(m.turnShare), 5))}`,
    );
  }
  if (r.models.length > top.length) L.push(`${pad}${s.muted(`+ ${r.models.length - top.length} more`)}`);

  head("When you work");
  L.push(`${pad}${s.accent(spark(r.hours))}   ${s.muted("busiest")} ${r.busiest.hour === null ? "n/a" : hourLabel(r.busiest.hour)}`);
  L.push(`${pad}${s.muted("12a   6a    12p   6p   ")}`);
  const wdMax = Math.max(1, ...r.weekdays);
  L.push(
    `${pad}${r.weekdays.map((v, i) => `${WEEKDAYS[i].slice(0, 2)} ${s.accent(BLOCKS[v ? Math.max(1, Math.round((v / wdMax) * 8)) : 0])}`).join("  ")}`,
  );

  head("The cut list");
  r.cutList.forEach((c, i) => {
    const money = c.measurable ? (c.dollars ? usd(c.dollars) : "$0") : "n/a";
    L.push(`${pad}${s.muted(`${i + 1}.`)} ${padEnd(s.bold(s.accent(money)), 9)} ${s.bold(c.title)}${c.estimate ? s.muted("  est.") : ""}`);
    for (const w of wrapText(c.headline, inner - 13)) L.push(`${pad}            ${w}`);
    for (const [j, w] of wrapText(c.action, inner - 15).entries()) L.push(`${pad}            ${j === 0 ? s.green("→ ") : "  "}${w}`);
  });
  const hidden = r.cutListAll.filter((c) => !r.cutList.includes(c));
  for (const c of hidden) L.push(`${pad}${s.muted(`   also: ${c.title}, ${c.measurable ? usd(c.dollars ?? 0) : "n/a"}`)}`);

  head("Fine print");
  for (const n of r.notes) for (const [j, w] of wrapText(n, inner - 2).entries()) L.push(`${pad}${s.muted(j === 0 ? `· ${w}` : `  ${w}`)}`);
  L.push(`${pad}${s.muted(`· Prices: ${r.pricing.name}, snapshot ${r.pricing.date}.`)}`);
  L.push("");
  L.push(
    `${pad}${s.bold("agentwrapped --open")} ${s.muted("share card")}   ${s.bold("agentwrapped watch")} ${s.muted("live cache timer")}   ${s.bold("--json")} ${s.muted("for the web card")}`,
  );
  L.push("");
  return L.join("\n");
}

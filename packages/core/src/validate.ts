import { RUN } from "./name";
import { REPORT_SCHEMA, type WrappedReport } from "./report";

/** Checks that pasted JSON is an agentwrapped report before the web page renders it. */
export function validateReport(input: unknown): { ok: true; report: WrappedReport } | { ok: false; error: string } {
  if (!input || typeof input !== "object") return { ok: false, error: "That file isn't JSON from agentwrapped." };
  const r = input as Partial<WrappedReport>;
  if (r.schema !== REPORT_SCHEMA)
    return { ok: false, error: `Expected "schema": "${REPORT_SCHEMA}". Run \`${RUN} --json\` to generate a report.` };
  const num = (v: unknown) => typeof v === "number" && Number.isFinite(v);
  const numOrNull = (v: unknown) => v === null || num(v);
  const strOrNull = (v: unknown) => v === null || typeof v === "string";
  const t = r.totals;
  if (!t || ![t.cost, t.turns, t.sessions, t.activeDays].every(num) || !t.tokens || !num(t.tokens.total))
    return { ok: false, error: "The report is missing its totals." };
  if (!Array.isArray(r.hours) || r.hours.length !== 24 || !r.hours.every(num))
    return { ok: false, error: "The report's hour histogram is malformed." };
  if (!Array.isArray(r.weekdays) || r.weekdays.length !== 7 || !r.weekdays.every(num))
    return { ok: false, error: "The report's weekday histogram is malformed." };
  if (!Array.isArray(r.cutList) || !Array.isArray(r.models) || !Array.isArray(r.roast) || !Array.isArray(r.agents))
    return { ok: false, error: "The report is missing its cut list, models or roast." };
  const str = (v: unknown) => typeof v === "string";
  const ls = r.longestSession;
  if (
    !r.busiest ||
    !numOrNull(r.busiest.hour) ||
    !numOrNull(r.busiest.weekday) ||
    !r.streak ||
    !num(r.streak.days) ||
    !strOrNull(r.streak.from ?? null) ||
    !strOrNull(r.streak.to ?? null) ||
    (r.year !== undefined && !numOrNull(r.year)) ||
    (ls != null && !(str(ls.agent) && num(ls.activeHours) && num(ls.turns)))
  )
    return { ok: false, error: "The report is missing its highlights." };
  const agentOk = (a: unknown) => {
    const x = a as Record<string, unknown> | null;
    return !!x && str(x.agent) && num(x.turns);
  };
  const modelOk = (m: unknown) => {
    const x = m as Record<string, unknown> | null;
    return !!x && str(x.model) && num(x.cost) && num(x.turnShare);
  };
  if (!r.agents.every(agentOk) || !r.models.every(modelOk)) return { ok: false, error: "The report's agents or models are malformed." };
  const lineOk = (c: unknown) => {
    const l = c as Record<string, unknown> | null;
    return !!l && str(l.id) && str(l.title) && str(l.headline) && str(l.action) && (l.dollars === null || num(l.dollars));
  };
  if (!r.cutList.every(lineOk) || (r.cutListAll !== undefined && !(Array.isArray(r.cutListAll) && r.cutListAll.every(lineOk))))
    return { ok: false, error: "A cut list line is malformed." };
  if (!r.roast.every(str)) return { ok: false, error: "The roast is malformed." };
  if (r.topPrompt != null && !(str(r.topPrompt.text) && num(r.topPrompt.count)))
    return { ok: false, error: "The top prompt is malformed." };
  return {
    ok: true,
    report: {
      ...r,
      ...optionalFields(r),
      agents: r.agents.map(optionalAgentFields),
      cutListAll: r.cutListAll ?? r.cutList,
      notes: r.notes ?? [],
      unknownModels: r.unknownModels ?? [],
    } as WrappedReport,
  };
}

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === "string";
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const dateOrNull = (v: unknown) => v === null || isStr(v);
const rangeOk = (v: unknown) => isObj(v) && dateOrNull(v.from) && dateOrNull(v.to);

/**
 * Fields added after v1 shipped are optional: older reports have none of them. A present but malformed one
 * is dropped (the page skips that scene) instead of rejecting the whole report.
 */
function optionalFields(r: Partial<WrappedReport>): Partial<WrappedReport> {
  const fs = r.firstSession as unknown;
  const mo = r.months as unknown;
  const rp = r.repos as unknown;
  const au = r.automated as unknown;
  const pl = r.plan as unknown;
  const keepIf = <T>(v: unknown, ok: boolean): T | undefined =>
    v === undefined ? undefined : v === null ? (null as T) : ok ? (v as T) : undefined;
  return {
    unpricedTurns: isNum(r.unpricedTurns) ? r.unpricedTurns : undefined,
    humansOnly: r.humansOnly === true ? true : undefined,
    firstSession: keepIf(fs, isObj(fs) && isStr(fs.date) && isStr(fs.time) && isStr(fs.agent) && (fs.prompt === null || isStr(fs.prompt))),
    months: keepIf(
      mo,
      isObj(mo) &&
        Array.isArray(mo.turns) &&
        mo.turns.length === 12 &&
        mo.turns.every(isNum) &&
        (mo.biggest === null || (isObj(mo.biggest) && isNum(mo.biggest.month) && isNum(mo.biggest.hours) && isStr(mo.biggest.date))),
    ),
    repos: keepIf(rp, isObj(rp) && isNum(rp.count) && isNum(rp.topShare)),
    automated: keepIf(au, isObj(au) && [au.turns, au.sessions, au.tokens, au.cost].every(isNum)),
    plan: keepIf(pl, isObj(pl) && isStr(pl.id) && isStr(pl.label) && [pl.monthly, pl.months, pl.paid, pl.ratio].every(isNum)),
  };
}

function optionalAgentFields(a: WrappedReport["agents"][number]): WrappedReport["agents"][number] {
  const x = { ...a };
  if (x.range !== undefined && !rangeOk(x.range)) delete x.range;
  if (x.automatedTurns !== undefined && !isNum(x.automatedTurns)) delete x.automatedTurns;
  if (x.unpricedTurns !== undefined && !isNum(x.unpricedTurns)) delete x.unpricedTurns;
  return x;
}

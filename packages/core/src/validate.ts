import { RUN } from "./name";
import { REPORT_SCHEMA, type WrappedReport } from "./report";

/** Checks that pasted JSON is an agentwrapped report before the web page renders it. */
export function validateReport(input: unknown): { ok: true; report: WrappedReport } | { ok: false; error: string } {
  if (!input || typeof input !== "object") return { ok: false, error: "That file isn't JSON from agentwrapped." };
  const r = input as Partial<WrappedReport>;
  if (r.schema !== REPORT_SCHEMA)
    return { ok: false, error: `Expected "schema": "${REPORT_SCHEMA}". Run \`${RUN} --json\` and drop that file.` };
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
    report: { ...r, cutListAll: r.cutListAll ?? r.cutList, notes: r.notes ?? [], unknownModels: r.unknownModels ?? [] } as WrappedReport,
  };
}

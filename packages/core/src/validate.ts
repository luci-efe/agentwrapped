import { REPORT_SCHEMA, type WrappedReport } from "./report";

/** Checks that pasted JSON is an agentwrapped report before the web page renders it. */
export function validateReport(input: unknown): { ok: true; report: WrappedReport } | { ok: false; error: string } {
  if (!input || typeof input !== "object") return { ok: false, error: "That file isn't JSON from agentwrapped." };
  const r = input as Partial<WrappedReport>;
  if (r.schema !== REPORT_SCHEMA)
    return { ok: false, error: `Expected "schema": "${REPORT_SCHEMA}". Run \`bunx agentwrapped --json\` and drop that file.` };
  const num = (v: unknown) => typeof v === "number" && Number.isFinite(v);
  if (!r.totals || !num(r.totals.cost) || !num(r.totals.turns) || !r.totals.tokens || !num(r.totals.tokens.total))
    return { ok: false, error: "The report is missing its totals." };
  if (!Array.isArray(r.hours) || r.hours.length !== 24 || !r.hours.every(num))
    return { ok: false, error: "The report's hour histogram is malformed." };
  if (!Array.isArray(r.weekdays) || r.weekdays.length !== 7) return { ok: false, error: "The report's weekday histogram is malformed." };
  if (!Array.isArray(r.cutList) || !Array.isArray(r.models) || !Array.isArray(r.roast) || !Array.isArray(r.agents))
    return { ok: false, error: "The report is missing its cut list, models or roast." };
  if (!r.busiest || !r.streak) return { ok: false, error: "The report is missing its highlights." };
  return {
    ok: true,
    report: { ...r, cutListAll: r.cutListAll ?? r.cutList, notes: r.notes ?? [], unknownModels: r.unknownModels ?? [] } as WrappedReport,
  };
}

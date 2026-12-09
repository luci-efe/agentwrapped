import type { Agent } from "./types";

export const REPORT_SCHEMA = "agentwrapped/v1" as const;

export interface CutLine {
  id: "priciest-model" | "stale-sessions" | "setup-overhead" | "unused-skills" | "finished-subagents" | "cache-cliff";
  title: string;
  /** One sentence with the number in it. */
  headline: string;
  /** One concrete thing to do. */
  action: string;
  dollars: number | null;
  count?: number;
  tokens?: number;
  measurable: boolean;
  estimate: boolean;
}

export interface WrappedReport {
  schema: typeof REPORT_SCHEMA;
  generatedAt: string;
  year: number | null;
  timeZone: string;
  range: { from: string | null; to: string | null };
  agents: {
    agent: Agent;
    found: boolean;
    turns: number;
    sessions: number;
    prompts: number;
    tokens: number;
    cost: number;
    note?: string;
    /** First and last local date this harness has data for. Logs are often pruned, so this can start late in the year. */
    range?: { from: string | null; to: string | null };
    /** Turns from sessions a script, SDK or bot started (included in the numbers above). */
    automatedTurns?: number;
    /** Turns with no list price and no recorded cost: counted as $0, so cost is a floor. */
    unpricedTurns?: number;
  }[];
  totals: {
    turns: number;
    prompts: number;
    sessions: number;
    activeDays: number;
    cost: number;
    tokens: { input: number; output: number; cacheRead: number; cacheWrite: number; total: number };
  };
  models: { model: string; turns: number; tokens: number; cost: number; turnShare: number }[];
  /** Turns per local hour, 0-23. */
  hours: number[];
  /** Turns per weekday, Monday first. */
  weekdays: number[];
  busiest: { hour: number | null; weekday: number | null; day: { date: string; cost: number; turns: number } | null };
  longestSession: { agent: Agent; activeHours: number; turns: number; date: string } | null;
  streak: { days: number; from: string | null; to: string | null };
  topPrompt: { text: string; count: number } | null;
  cutList: CutLine[];
  cutListAll: CutLine[];
  roast: string[];
  cursor: { conversations: number; models: Record<string, number> } | null;
  unknownModels: string[];
  notes: string[];
  /** Turns with no list price and no cost recorded by the harness. When above 0, dollars are a floor. */
  unpricedTurns?: number;
  /** First human turn in scope. prompt is null when redacted or not logged. */
  firstSession?: { date: string; time: string; agent: Agent; prompt: string | null } | null;
  /**
   * Human turns per calendar month, January first (only for a single year).
   * biggest.month is an index into turns (0 = January); hours and date are the longest session that started that month.
   */
  months?: { turns: number[]; biggest: { month: number; hours: number; date: string } | null } | null;
  /** Distinct working directories (projects). Names are never included. */
  repos?: { count: number; topShare: number /** Directories with at least 1% of known turns and 20 turns. */; active?: number } | null;
  /** Work started by scripts, SDKs and bots: in the totals and the cut list, left out of personal stats. */
  automated?: { turns: number; sessions: number; tokens: number; cost: number } | null;
  /** True when automated sessions were removed from every number (--humans-only). */
  humansOnly?: boolean;
  /**
   * Flat subscription price next to the API-price estimate. monthly is the sum of the plans, months the distinct
   * calendar months with activity in scope, paid = monthly x months, ratio = totals.cost / paid.
   */
  plan?: { id: string; label: string; monthly: number; months: number; paid: number; ratio: number } | null;
  pricing: { name: string; url: string; date: string };
}

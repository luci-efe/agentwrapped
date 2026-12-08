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
  agents: { agent: Agent; found: boolean; turns: number; sessions: number; prompts: number; tokens: number; cost: number; note?: string }[];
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
  pricing: { name: string; url: string; date: string };
}

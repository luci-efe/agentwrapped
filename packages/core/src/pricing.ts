import snapshot from "./prices.json" with { type: "json" };
import type { Turn } from "./types";

export interface Price {
  input: number;
  output: number;
  cacheWrite5m: number;
  cacheWrite1h: number;
  cacheRead: number;
}

export const PRICING_SOURCE = {
  name: "LiteLLM model_prices_and_context_window.json",
  url: snapshot.source,
  date: snapshot.fetchedAt,
};

const table = snapshot.models as Record<string, Record<string, number>>;
const cache = new Map<string, Price | null>();

function toPrice(row: Record<string, number>, name: string): Price {
  const input = row.input_cost_per_token ?? 0;
  const anthropic = name.startsWith("claude");
  return {
    input,
    output: row.output_cost_per_token ?? 0,
    // Fallbacks follow Anthropic's published multipliers (1.25x / 2x / 0.1x); OpenAI has no write surcharge.
    cacheWrite5m: row.cache_creation_input_token_cost ?? (anthropic ? input * 1.25 : input),
    cacheWrite1h: row.cache_creation_input_token_cost_above_1hr ?? (anthropic ? input * 2 : input),
    cacheRead: row.cache_read_input_token_cost ?? input * 0.1,
  };
}

export function normalizeModel(model: string): string {
  return model
    .toLowerCase()
    .replace(/^(anthropic|openai|bedrock|vertex_ai)[/.]/, "")
    .replace(/\[[^\]]*\]$/, "")
    .replace(/@.*$/, "")
    .trim();
}

export function priceFor(model: string): Price | null {
  if (cache.has(model)) return cache.get(model)!;
  const m = normalizeModel(model);
  const candidates = [m, m.replace(/-\d{8}$/, ""), m.replace(/-\d{4}-\d{2}-\d{2}$/, ""), m.replace(/-(latest|preview)$/, "")];
  let found: Price | null = null;
  for (const c of candidates)
    if (table[c]) {
      found = toPrice(table[c], c);
      break;
    }
  cache.set(model, found);
  return found;
}

export function turnCost(t: Pick<Turn, "model" | "input" | "output" | "cacheRead" | "cacheWrite5m" | "cacheWrite1h">): number {
  const p = priceFor(t.model);
  if (!p) return 0;
  return (
    t.input * p.input + t.output * p.output + t.cacheRead * p.cacheRead + t.cacheWrite5m * p.cacheWrite5m + t.cacheWrite1h * p.cacheWrite1h
  );
}

export const contextTokens = (t: Pick<Turn, "input" | "cacheRead" | "cacheWrite5m" | "cacheWrite1h">) =>
  t.input + t.cacheRead + t.cacheWrite5m + t.cacheWrite1h;

export const totalTokens = (t: Turn) => contextTokens(t) + t.output;

export function knownModels(): string[] {
  return Object.keys(table);
}

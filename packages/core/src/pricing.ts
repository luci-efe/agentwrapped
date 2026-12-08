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

const FREE: Price = { input: 0, output: 0, cacheWrite5m: 0, cacheWrite1h: 0, cacheRead: 0 };

/**
 * Looks a model up in the snapshot. Besides the exact name it tries the name without a date or
 * -latest/-preview suffix, without a reasoning-effort or -thinking suffix, and the last path segment, so router ids like "cc/claude-..." or
 * "google/gemini-..." find their row. Models named "-free" / ":free" (OpenCode Zen, OpenRouter) cost $0.
 */
export function priceFor(model: string): Price | null {
  if (cache.has(model)) return cache.get(model)!;
  const m = normalizeModel(model);
  const last = m.includes("/") ? m.slice(m.lastIndexOf("/") + 1) : m;
  const candidates: string[] = [];
  for (const base of last === m ? [m] : [m, last])
    candidates.push(
      base,
      base.replace(/-\d{8}$/, ""),
      base.replace(/-\d{4}-\d{2}-\d{2}$/, ""),
      base.replace(/-(latest|preview)$/, ""),
      // Router aliases that pick a reasoning effort or thinking mode ("gpt-5.5-medium", "...-thinking") bill as the base model.
      base.replace(/-(minimal|low|medium|high|xhigh|thinking)$/, ""),
    );
  let found: Price | null = /[-:]free$/.test(m) ? FREE : null;
  for (const c of found ? [] : candidates)
    if (table[c]) {
      found = toPrice(table[c], c);
      break;
    }
  cache.set(model, found);
  return found;
}

/** True when the snapshot (or a "-free" name) gives this model a price; otherwise callers fall back to recorded cost. */
export const hasPrice = (model: string): boolean => priceFor(model) !== null;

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

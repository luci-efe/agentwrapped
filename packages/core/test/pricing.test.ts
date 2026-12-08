import { expect, test } from "bun:test";
import type { Turn } from "../src/index";
import { normalizeModel, PRICING_SOURCE, priceFor, turnCost } from "../src/index";

const turn = (o: Partial<Turn>): Turn => ({
  agent: "claude",
  sessionId: "s",
  thread: "main",
  ts: 1,
  model: "claude-sonnet-4-5",
  input: 0,
  output: 0,
  cacheRead: 0,
  cacheWrite5m: 0,
  cacheWrite1h: 0,
  sidechain: false,
  toolCalls: 0,
  ...o,
});

test("pricing source is dated and offline", () => {
  expect(PRICING_SOURCE.name).toContain("LiteLLM");
  expect(PRICING_SOURCE.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
});

test("normalizes provider prefixes and suffixes", () => {
  expect(normalizeModel("anthropic/claude-sonnet-4-5")).toBe("claude-sonnet-4-5");
  expect(normalizeModel("claude-sonnet-4-5[1m]")).toBe("claude-sonnet-4-5");
  expect(priceFor("claude-sonnet-4-5-20250929")?.input).toBeCloseTo(3e-6);
  expect(priceFor("totally-made-up-model")).toBeNull();
});

test("costs each token bucket at its own rate", () => {
  const c = turnCost(turn({ input: 1_000_000, output: 1_000_000, cacheRead: 1_000_000, cacheWrite5m: 1_000_000, cacheWrite1h: 1_000_000 }));
  // 3 + 15 + 0.30 + 3.75 + 6 dollars per million
  expect(c).toBeCloseTo(28.05, 2);
});

test("OpenAI models without a write price fall back to the input price", () => {
  const p = priceFor("gpt-5")!;
  expect(p.cacheWrite5m).toBeCloseTo(p.input);
  expect(p.cacheRead).toBeCloseTo(1.25e-7);
});

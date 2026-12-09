import { expect, test } from "bun:test";
import { hasPrice, priceFor } from "../src/pricing";

test("router prefixes resolve through the last path segment", () => {
  expect(priceFor("cc/claude-sonnet-4-5")).toEqual(priceFor("claude-sonnet-4-5"));
  expect(priceFor("google/gemini-2.5-flash")).toEqual(priceFor("gemini-2.5-flash"));
  expect(priceFor("openrouter/anthropic/claude-sonnet-4-5")).toEqual(priceFor("claude-sonnet-4-5"));
});

test("gemini and xai rows are in the snapshot", () => {
  const g = priceFor("gemini-3.1-pro-preview")!;
  expect(g.input).toBeCloseTo(2e-6, 12);
  expect(g.output).toBeCloseTo(12e-6, 12);
  expect(g.cacheRead).toBeCloseTo(2e-7, 12);
  expect(hasPrice("gemini-2.5-flash")).toBe(true);
  expect(hasPrice("grok-4.3")).toBe(true);
});

test("-free and :free models cost nothing but count as priced", () => {
  for (const m of ["qwen3.6-plus-free", "opencode/some-model-free", "vendor/model:free"]) {
    expect(hasPrice(m)).toBe(true);
    expect(priceFor(m)).toEqual({ input: 0, output: 0, cacheWrite5m: 0, cacheWrite1h: 0, cacheRead: 0 });
  }
});

test("unknown models have no price", () => {
  expect(hasPrice("made-up-model-9")).toBe(false);
  expect(priceFor("made-up-model-9")).toBeNull();
  expect(hasPrice("freestyle-1")).toBe(false);
});

test("reasoning-effort and -thinking aliases bill as the base model", () => {
  expect(priceFor("cx/gpt-5.5-medium")).toEqual(priceFor("gpt-5.5"));
  expect(priceFor("no-think/antigravity/claude-opus-4-6-thinking")).toEqual(priceFor("claude-opus-4-6"));
  // "-fast" is a different service tier, so it is not folded into the base model.
  expect(hasPrice("gpt-5.5-fast")).toBe(false);
});

// Refreshes the bundled price snapshot from LiteLLM's public table. Run by maintainers only;
// the CLI itself never makes network calls.
const URL = "https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json";
const src = process.argv[2]; // optional local copy
const all = src ? await Bun.file(src).json() : await (await fetch(URL)).json();
const keep = /^(claude-|gpt-|o[134](-|$)|codex-|chatgpt-)/;
const fields = [
  "input_cost_per_token",
  "output_cost_per_token",
  "cache_creation_input_token_cost",
  "cache_creation_input_token_cost_above_1hr",
  "cache_read_input_token_cost",
] as const;
const models: Record<string, Record<string, number>> = {};
for (const [name, v] of Object.entries<any>(all)) {
  if (!keep.test(name) || !v || typeof v.input_cost_per_token !== "number") continue;
  if (v.litellm_provider !== "anthropic" && v.litellm_provider !== "openai") continue;
  const row: Record<string, number> = {};
  for (const f of fields) if (typeof v[f] === "number") row[f] = v[f];
  models[name] = row;
}
const out = { source: URL, fetchedAt: new Date().toISOString().slice(0, 10), models };
await Bun.write("packages/core/src/prices.json", JSON.stringify(out, null, 0) + "\n");
console.log(`wrote ${Object.keys(models).length} models`);

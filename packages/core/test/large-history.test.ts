import { expect, test } from "bun:test";
import { join } from "node:path";
import { loadDataset } from "../src/index";
import { claudeAssistant, jsonl, tempHome, write } from "./helpers";

// Spreading this many turns into push() overflows the call stack.
test("loads a very large Claude history", async () => {
  const home = tempHome();
  const rows = Array.from({ length: 700_000 }, (_, i) =>
    claudeAssistant({ session: "s1", ts: "2026-03-02T09:00:00Z", id: `m${i}`, req: `r${i}` }),
  );
  write(join(home, ".claude", "projects", "-tmp-big", "s1.jsonl"), jsonl(rows));
  expect((await loadDataset({ home, agents: ["claude"] })).turns.length).toBe(700_000);
}, 60_000);

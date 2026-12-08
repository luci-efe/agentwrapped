// A small synthetic agent home for CLI tests. Every value is made up.
import { join } from "node:path";
import { claudeAssistant, claudeUser, codexTokenCount, iso, jsonl, tempHome, write, writeCodex } from "../../core/test/helpers";

export function syntheticHome(): string {
  const home = tempHome();
  const s = "33333333-aaaa-bbbb-cccc-000000000003";
  const rows: object[] = [];
  let t = Date.parse("2026-04-06T14:00:00Z");
  for (let i = 0; i < 40; i++) {
    const at = new Date(t).toISOString();
    if (i % 5 === 0) rows.push(claudeUser({ session: s, ts: at, text: "run the tests", uuid: `p${i}` }));
    rows.push(
      claudeAssistant({
        session: s,
        ts: at,
        id: `m${i}`,
        req: `r${i}`,
        model: "claude-opus-4-5",
        output: 150,
        read: 90_000 + i * 2_000,
        w5: 2_000,
      }),
    );
    t += i === 20 ? 40 * 60_000 : 90_000;
  }
  write(join(home, ".claude", "projects", "-tmp-demo", `${s}.jsonl`), jsonl(rows));
  writeCodex(
    home,
    "rollout-2026-04-07T10-00-00-cccccccc-0000-0000-0000-000000000003",
    [
      { timestamp: iso("2026-04-07T10:00:00Z"), type: "session_meta", payload: { id: "cccccccc-0000-0000-0000-000000000003" } },
      { timestamp: iso("2026-04-07T10:00:00Z"), type: "turn_context", payload: { model: "gpt-5-codex" } },
      { timestamp: iso("2026-04-07T10:00:01Z"), type: "event_msg", payload: { type: "user_message", message: "run the tests" } },
      codexTokenCount("2026-04-07T10:00:05Z", 30_000, { input: 29_000, cached: 0, output: 1_000 }),
      codexTokenCount("2026-04-07T10:01:05Z", 61_000, { input: 30_000, cached: 28_000, output: 1_000 }),
    ],
    true,
  );
  return home;
}

if (import.meta.main) console.log(syntheticHome());

import { analyze } from "./analyze";
import type { WrappedReport } from "./report";
import { type Dataset, emptyDataset, type Turn } from "./types";

/** Small seeded PRNG so the demo card is the same on every machine. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DEMO_PROMPTS = [
  "run the tests",
  "continue",
  "fix the lint errors",
  "why is this failing",
  "ship it",
  "make it faster",
  "explain this diff",
];
const DEMO_SKILLS = [
  "changelog-writer",
  "pdf-tools",
  "brand-voice",
  "sql-explainer",
  "release-notes",
  "slide-maker",
  "jira-sync",
  "pr-describer",
];

/** A made-up year of agent use. Every number is synthetic. */
export function demoDataset(year = 2026): Dataset {
  const r = rng(20261208);
  const ds = emptyDataset();
  ds.sources = [
    { agent: "claude", found: true, files: 214 },
    { agent: "codex", found: true, files: 388 },
    { agent: "cursor", found: false, files: 0 },
  ];
  const start = Date.UTC(year, 0, 6);
  let sid = 0;
  for (let day = 0; day < 330; day++) {
    const dow = (day + 1) % 7; // 0 = Monday
    if (r() < (dow >= 5 ? 0.75 : 0.12)) continue;
    const sessionsToday = 1 + Math.floor(r() * 3);
    for (let k = 0; k < sessionsToday; k++) {
      const agent = r() < 0.62 ? "claude" : "codex";
      const id = `demo-${++sid}`;
      const model =
        agent === "claude"
          ? r() < 0.71
            ? "claude-opus-4-5"
            : r() < 0.7
              ? "claude-sonnet-4-5"
              : "claude-haiku-4-5"
          : r() < 0.8
            ? "gpt-5-codex"
            : "gpt-5-mini";
      const hour = [9, 10, 11, 14, 15, 16, 22, 23][Math.floor(r() * 8)];
      let ts = start + day * 86_400_000 + hour * 3_600_000 + Math.floor(r() * 3_600_000);
      const n = 8 + Math.floor(r() ** 2 * (r() < 0.1 ? 260 : 70));
      let ctx = 18_000 + Math.floor(r() * 6_000);
      const times: number[] = [];
      for (let i = 0; i < n; i++) {
        const coffee = r() < 0.05;
        const gap = coffee ? 8 * 60_000 + r() * 40 * 60_000 : 15_000 + r() * 150_000;
        if (i > 0) ts += gap;
        const output = 80 + Math.floor(r() ** 3 * 3_000);
        const grow = 900 + Math.floor(r() * 4_000);
        const cold = i === 0 || coffee;
        const t: Turn = {
          agent,
          sessionId: id,
          thread: "main",
          ts,
          model,
          input: agent === "claude" ? 6 : cold ? ctx : grow,
          output,
          cacheRead: cold ? 0 : ctx,
          cacheWrite5m: agent === "claude" ? (cold ? ctx : grow) : 0,
          cacheWrite1h: 0,
          sidechain: false,
          toolCalls: r() < 0.6 ? 1 + Math.floor(r() * 3) : 0,
        };
        ds.turns.push(t);
        times.push(ts);
        ctx += grow + output;
        if (r() < 0.02) ds.polls.push({ agent, sessionId: id, ts });
        if (i % 6 === 0) ds.prompts.push({ agent, sessionId: id, ts, text: DEMO_PROMPTS[Math.floor(r() ** 2 * DEMO_PROMPTS.length)] });
      }
      ds.sessions.push({ agent, id, subagent: false, times });
      if (agent === "claude")
        ds.listings.push({ agent, sessionId: id, ts: times[0], chars: DEMO_SKILLS.length * 160, kind: "skills", names: DEMO_SKILLS });
    }
  }
  ds.tools.push({ agent: "claude", sessionId: "demo-1", ts: start, name: "Skill", skill: "pr-describer" });
  ds.env.mcpServers = [
    { name: "browser", agent: "claude" },
    { name: "issues", agent: "claude" },
    { name: "docs-search", agent: "codex" },
  ];
  return ds;
}

export function demoReport(year = 2026): WrappedReport {
  return analyze(demoDataset(year), { year, timeZone: "UTC", now: new Date(Date.UTC(year, 11, 8)) });
}

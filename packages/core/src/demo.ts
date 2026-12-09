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
/** Made-up project folders. Only their count and the top one's share reach the report. */
const DEMO_REPOS = [
  "/demo/storefront",
  "/demo/api",
  "/demo/mobile",
  "/demo/infra",
  "/demo/docs",
  "/demo/billing",
  "/demo/design-system",
  "/demo/data-pipeline",
  "/demo/cli",
  "/demo/admin",
  "/demo/notebooks",
  "/demo/blog",
  "/demo/scratch",
  "/demo/dotfiles",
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
  // A second stream for fields added later, so the original demo numbers stay put.
  const r2 = rng(20261209);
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
      // Skewed toward the first few repos: the top one ends up near 40% of turns.
      const cwd = DEMO_REPOS[Math.min(DEMO_REPOS.length - 1, Math.floor(r2() ** 2.6 * DEMO_REPOS.length))];
      ds.sessions.push({ agent, id, subagent: false, times, cwd });
      if (agent === "claude")
        ds.listings.push({ agent, sessionId: id, ts: times[0], chars: DEMO_SKILLS.length * 160, kind: "skills", names: DEMO_SKILLS });
    }
  }
  ds.tools.push({ agent: "claude", sessionId: "demo-1", ts: start, name: "Skill", skill: "pr-describer" });
  if (ds.prompts[0]) ds.prompts[0].text = "why does the signup test only fail on CI";
  addNightlyBot(ds, year, r2);
  ds.env.mcpServers = [
    { name: "browser", agent: "claude" },
    { name: "issues", agent: "claude" },
    { name: "docs-search", agent: "codex" },
  ];
  return ds;
}

/** A made-up nightly `codex exec` job from May on: automated, so it counts in totals but not in personal stats. */
function addNightlyBot(ds: Dataset, year: number, r: () => number) {
  const from = Date.UTC(year, 4, 4);
  for (let day = 0; day < 200; day++) {
    const dow = (new Date(from + day * 86_400_000).getUTCDay() + 6) % 7;
    if (dow >= 5 || r() < 0.08) continue;
    const id = `demo-bot-${day}`;
    let ts = from + day * 86_400_000 + 3 * 3_600_000 + Math.floor(r() * 600_000);
    const times: number[] = [];
    let ctx = 12_000 + Math.floor(r() * 4_000);
    const n = 6 + Math.floor(r() * 9);
    ds.prompts.push({ agent: "codex", sessionId: id, ts, text: "triage new issues and label them" });
    for (let i = 0; i < n; i++) {
      if (i > 0) ts += 10_000 + Math.floor(r() * 40_000);
      const grow = 600 + Math.floor(r() * 2_000);
      const output = 60 + Math.floor(r() * 600);
      ds.turns.push({
        agent: "codex",
        sessionId: id,
        thread: "main",
        ts,
        model: "gpt-5-mini",
        input: i === 0 ? ctx : grow,
        output,
        cacheRead: i === 0 ? 0 : ctx,
        cacheWrite5m: 0,
        cacheWrite1h: 0,
        sidechain: false,
        toolCalls: r() < 0.7 ? 1 : 0,
      });
      times.push(ts);
      ctx += grow + output;
    }
    ds.sessions.push({ agent: "codex", id, subagent: false, times, automated: true, cwd: DEMO_REPOS[1] });
  }
}

export function demoReport(year = 2026): WrappedReport {
  return analyze(demoDataset(year), { year, timeZone: "UTC", now: new Date(Date.UTC(year, 11, 8)) });
}

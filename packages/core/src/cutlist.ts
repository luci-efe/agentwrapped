import { compact, minutes, pct, usd } from "./format";
import { RUN } from "./name";
import { contextTokens, priceFor, turnCost } from "./pricing";
import type { CutLine } from "./report";
import type { Dataset, Turn } from "./types";

export const THRESHOLDS = {
  /** A turn on the priciest model with fewer output tokens than this is "small work". */
  smallTurnOutput: 500,
  /** Context size past which a session is carrying a lot of history. */
  heavyContext: 100_000,
  /** Heavy turns a session needs before we say it should have been closed. */
  staleHeavyTurns: 20,
  /** Smallest context worth flagging when the cache goes cold. */
  cliffMinContext: 20_000,
  /** Default prompt cache lifetime (Anthropic: 5 minutes unless 1 hour was requested). */
  ttl5m: 5 * 60_000,
  ttl1h: 60 * 60_000,
  /** Share of a turn's context that has to be rewritten for it to count as a cliff. */
  cliffRewriteShare: 0.5,
  /** Chars per token, for sizes we only know in characters. */
  charsPerToken: 4,
};

const FALLBACK_DOWNGRADE: Record<string, string[]> = {
  claude: ["claude-sonnet-5-5", "claude-sonnet-4-6", "claude-sonnet-4-5"],
  openai: ["gpt-6.2-sol", "gpt-6.1-sol", "gpt-5.6-terra", "gpt-5-mini"],
};
const provider = (m: string) => (m.startsWith("claude") ? "claude" : "openai");
const unitPrice = (m: string) => {
  const p = priceFor(m);
  return p ? p.input + p.output : 0;
};

const sumBy = <T>(xs: T[], f: (x: T) => number) => xs.reduce((s, x) => s + f(x), 0);

function groupThreads(turns: Turn[]): Turn[][] {
  const g = new Map<string, Turn[]>();
  for (const t of turns) {
    const k = `${t.agent}:${t.sessionId}:${t.thread}`;
    const arr = g.get(k);
    if (arr) arr.push(t);
    else g.set(k, [t]);
  }
  for (const arr of g.values()) arr.sort((a, b) => a.ts - b.ts);
  return [...g.values()];
}

export function priciestModel(ds: Dataset, costOf: Map<Turn, number>): CutLine {
  const id = "priciest-model",
    title = "Priciest model";
  const turns = ds.turns;
  if (!turns.length) return none(id, title, "No billed turns in your logs.");
  const byModel = new Map<string, Turn[]>();
  for (const t of turns) {
    const a = byModel.get(t.model);
    if (a) a.push(t);
    else byModel.set(t.model, [t]);
  }
  const candidates = [...byModel].filter(([m, ts]) => priceFor(m) && ts.length >= turns.length * 0.05);
  if (!candidates.length) return none(id, title, "None of your models has a known price.");
  candidates.sort((a, b) => unitPrice(b[0]) - unitPrice(a[0]));
  const [top, topTurns] = candidates[0];
  const share = topTurns.length / turns.length;
  const topUnit = unitPrice(top);
  const used = [...byModel.entries()]
    .filter(([m]) => provider(m) === provider(top) && unitPrice(m) > 0 && unitPrice(m) < topUnit * 0.8 && unitPrice(m) >= topUnit * 0.2)
    .sort((a, b) => b[1].length - a[1].length)
    .map(([m]) => m);
  const cheaper = (m: string) => unitPrice(m) > 0 && unitPrice(m) < topUnit * 0.8;
  // Same generation first (opus-4-5 -> sonnet-4-5), then the fallback list.
  const sibling = top.includes("opus") ? top.replace("opus", "sonnet") : null;
  const target = used[0] ?? (sibling && cheaper(sibling) ? sibling : FALLBACK_DOWNGRADE[provider(top)].find(cheaper));
  const small = topTurns.filter((t) => t.output < THRESHOLDS.smallTurnOutput);
  const saved = target ? sumBy(small, (t) => (costOf.get(t) ?? 0) - turnCost({ ...t, model: target })) : 0;
  return {
    id,
    title,
    measurable: true,
    estimate: true,
    // No cheaper model to compare with means no dollar figure, not $0.
    dollars: target ? saved : null,
    count: small.length,
    headline: target
      ? `${pct(share)} of your turns ran on ${top}. ${compact(small.length)} of them wrote under ${THRESHOLDS.smallTurnOutput} tokens and would have cost ${usd(saved)} less on ${target}.`
      : `${pct(share)} of your turns ran on ${top}, your priciest model.`,
    action: target
      ? `Make ${target} your default and switch to ${top} only for hard problems.`
      : `Keep ${top} for hard problems and use a cheaper model for small edits.`,
  };
}

export function staleSessions(ds: Dataset): CutLine {
  const id = "stale-sessions",
    title = "Sessions to close";
  if (!ds.turns.length) return none(id, title, "No turns with token counts.");
  let sessions = 0,
    dollars = 0,
    tokens = 0,
    priced = false;
  for (const thread of groupThreads(ds.turns.filter((t) => !t.sidechain))) {
    const base = Math.min(...thread.slice(0, 3).map(contextTokens));
    const heavy = thread.filter((t) => contextTokens(t) > THRESHOLDS.heavyContext);
    if (heavy.length < THRESHOLDS.staleHeavyTurns) continue;
    sessions++;
    for (const t of heavy) {
      const p = priceFor(t.model);
      const excess = Math.max(0, contextTokens(t) - base);
      tokens += excess;
      if (p) {
        priced = true;
        dollars += excess * p.cacheRead;
      }
    }
  }
  if (!sessions)
    return {
      id,
      title,
      measurable: true,
      estimate: true,
      dollars: 0,
      count: 0,
      headline: `No session dragged more than ${compact(THRESHOLDS.heavyContext)} tokens of history for ${THRESHOLDS.staleHeavyTurns}+ turns. Clean.`,
      action: "Keep clearing between tasks.",
    };
  return {
    id,
    title,
    measurable: true,
    estimate: true,
    dollars: priced ? dollars : null,
    count: sessions,
    tokens,
    headline: `${sessions} ${sessions === 1 ? "session" : "sessions"} kept going past ${compact(THRESHOLDS.heavyContext)} tokens of history for ${THRESHOLDS.staleHeavyTurns}+ turns. ${priced ? `Re-reading that history cost ${usd(dollars)} (${compact(tokens)} tokens).` : `That's ${compact(tokens)} tokens of history re-read.`}`,
    action: "Run /clear (or open a new session) when a task ships, and paste a two-line summary instead of the whole history.",
  };
}

const mcpServerOf = (tool: string) => tool.match(/^mcp__(.+?)__/)?.[1];
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "_");

export function setupOverhead(ds: Dataset): CutLine {
  const id = "setup-overhead",
    title = "Setup re-read every turn";
  let tokens = 0,
    dollars = 0,
    threads = 0,
    baseSum = 0,
    priced = false;
  for (const thread of groupThreads(ds.turns)) {
    const base = Math.min(...thread.slice(0, 3).map(contextTokens));
    if (!Number.isFinite(base) || base <= 0) continue;
    threads++;
    baseSum += base;
    for (const t of thread.slice(1)) {
      const p = priceFor(t.model);
      const re = Math.min(base, contextTokens(t));
      tokens += re;
      if (p) {
        priced = true;
        dollars += re * p.cacheRead;
      }
    }
  }
  const usedServers = new Set(
    ds.tools
      .map((t) => mcpServerOf(t.name))
      .filter(Boolean)
      .map((s) => norm(s!)),
  );
  const unused = ds.env.mcpServers.filter((s) => !usedServers.has(norm(s.name)));
  if (!threads) return none(id, title, "No sessions with token counts.");
  const avg = baseSum / threads;
  const toolChars = ds.listings.filter((l) => l.kind === "tools");
  const listed = toolChars.length ? sumBy(toolChars, (l) => l.chars) / toolChars.length / THRESHOLDS.charsPerToken : 0;
  const unusedNames = unused.map((s) => s.name);
  return {
    id,
    title,
    measurable: true,
    estimate: true,
    dollars: priced ? dollars : null,
    tokens,
    count: unused.length,
    headline:
      `Every turn re-read about ${compact(avg)} tokens of fixed setup (system prompt, CLAUDE.md, tool schemas, MCP and skill metadata): ${compact(tokens)} tokens${priced ? `, ${usd(dollars)}` : ""}.` +
      (listed ? ` Tool listings alone were about ${compact(listed)} tokens a session.` : "") +
      (unused.length ? ` ${unused.length} configured MCP ${unused.length === 1 ? "server was" : "servers were"} never called.` : ""),
    action: unused.length
      ? `Remove the MCP servers you never call: ${listNames(unusedNames)}.`
      : "Trim CLAUDE.md and AGENTS.md to what the agent needs every turn, and enable MCP servers per project instead of globally.",
  };
}

export function unusedSkills(ds: Dataset): CutLine {
  const id = "unused-skills",
    title = "Skills never used";
  const mainTurns = ds.turns.filter((t) => t.agent === "claude" && !t.sidechain);
  const first = mainTurns[0]?.ts ?? 0,
    last = mainTurns[mainTurns.length - 1]?.ts ?? Infinity;
  // Installed = the skills Claude Code listed to the model during the period, plus skill folders on disk.
  // Plugin caches on disk hold old versions and disabled plugins, so they don't count.
  const listings = ds.listings.filter((l) => l.kind === "skills" && l.names?.length && (l.ts ?? first) >= first && (l.ts ?? first) <= last);
  const bySession = new Map<string, { names: string[]; chars: number }>();
  for (const l of listings) {
    const cur = bySession.get(l.sessionId);
    if (!cur || l.names!.length > cur.names.length) bySession.set(l.sessionId, { names: l.names!, chars: l.chars });
  }
  const installed = new Set<string>();
  for (const v of bySession.values()) for (const n of v.names) installed.add(n);
  const disk = ds.env.skills.filter((s) => s.agent === "claude");
  for (const s of disk) installed.add(s.name);
  if (!installed.size && !mainTurns.length) return none(id, title, "No Claude Code sessions or installed skills found.");
  if (!installed.size)
    return {
      id,
      title,
      measurable: true,
      estimate: false,
      dollars: 0,
      count: 0,
      headline: "No installed Claude Code skills found.",
      action: "Nothing to cut here.",
    };
  const bare = (n: string) => n.replace(/^[^:]+:/, "");
  const used = new Set(ds.tools.filter((t) => t.skill).flatMap((t) => [t.skill!, bare(t.skill!)]));
  const isUnused = (n: string) => !used.has(n) && !used.has(bare(n));
  const unused = [...installed].filter(isUnused);
  // Each turn pays for the unused part of its own session's listing. Sessions without a logged listing use the disk skills.
  const diskUnusedChars = sumBy(
    disk.filter((s) => isUnused(s.name)),
    (s) => s.descriptionChars,
  );
  let tokens = 0,
    dollars = 0,
    priced = false;
  for (const t of mainTurns) {
    const l = bySession.get(t.sessionId);
    const chars = l ? (l.chars * l.names.filter(isUnused).length) / l.names.length : diskUnusedChars;
    const tok = chars / THRESHOLDS.charsPerToken;
    tokens += tok;
    const p = priceFor(t.model);
    if (p) {
      priced = true;
      dollars += tok * p.cacheRead;
    }
  }
  // Without turns (or token-sized listings) there is no per-turn figure to state; say only what we counted.
  const perTurn = mainTurns.length ? tokens / mainTurns.length : 0;
  const cost = priced && dollars > 0 ? `, ${usd(dollars)} in total` : "";
  const tail =
    unused.length && perTurn > 0 ? ` Their descriptions ride along in every turn: about ${compact(perTurn)} tokens a turn${cost}.` : "";
  return {
    id,
    title,
    measurable: true,
    estimate: true,
    dollars: unused.length && !priced ? null : dollars,
    count: unused.length,
    tokens,
    headline: `${compact(unused.length)} of ${compact(installed.size)} skills loaded into your sessions were never used.${tail}`,
    action: unused.length ? `Uninstall or disable: ${listNames(unused)}.` : "Every skill earned its place.",
  };
}

export function finishedSubagents(ds: Dataset, costOf: Map<Turn, number>): CutLine {
  const id = "finished-subagents",
    title = "Polling finished subagents";
  const n = ds.polls.length;
  const pollers = new Set(
    ds.tools.filter((t) => /^(TaskOutput|AgentOutputTool|BashOutput|wait|wait_agent)$/.test(t.name)).map((t) => t.agent),
  );
  const hasCodexActivity = ds.turns.some((t) => t.agent === "codex");
  if (!n && !pollers.size && !hasCodexActivity) return none(id, title, "Your logs show no subagent polling to measure.");
  const costs = ds.turns
    .filter((t) => t.toolCalls > 0)
    .map((t) => costOf.get(t) ?? 0)
    .sort((a, b) => a - b);
  const median = costs.length ? costs[Math.floor(costs.length / 2)] : 0;
  const dollars = n * median;
  // No priced tool-calling turns means no typical turn cost: state the count only.
  const priced = !n || median > 0;
  return {
    id,
    title,
    measurable: true,
    estimate: true,
    dollars: priced ? dollars : null,
    count: n,
    headline: n
      ? `${compact(n)} times an agent checked on a subagent that had already finished.${priced ? ` At a typical turn cost that's ${usd(dollars)}.` : ""}`
      : "No agent polled a subagent after it finished.",
    action: n ? "Let subagents report back on their own: drop wait or TaskOutput loops after a completion notice." : "Nothing to cut here.",
  };
}

export interface CliffEvent {
  ts: number;
  gapMs: number;
  tokens: number;
  dollars: number;
  agent: Turn["agent"];
}

export function findCliffs(turns: Turn[]): CliffEvent[] {
  const events: CliffEvent[] = [];
  for (const thread of groupThreads(turns)) {
    for (let i = 1; i < thread.length; i++) {
      const prev = thread[i - 1],
        t = thread[i];
      const ttl = prev.ttl === "1h" ? THRESHOLDS.ttl1h : THRESHOLDS.ttl5m;
      const gap = t.ts - prev.ts;
      const ctx = contextTokens(t);
      if (gap <= ttl || ctx < THRESHOLDS.cliffMinContext) continue;
      const p = priceFor(t.model);
      if (!p) continue;
      // Tokens paid at a higher rate than a cache read; for Codex uncached input counts too.
      const rewritten = t.agent === "codex" ? t.input + t.cacheWrite5m : t.cacheWrite5m + t.cacheWrite1h;
      if (rewritten < ctx * THRESHOLDS.cliffRewriteShare) continue;
      const capped = Math.min(rewritten, contextTokens(prev) + prev.output);
      const share = rewritten ? capped / rewritten : 0;
      const dollars =
        t.agent === "codex"
          ? share * (t.input * (p.input - p.cacheRead) + t.cacheWrite5m * (p.cacheWrite5m - p.cacheRead))
          : share * (t.cacheWrite5m * (p.cacheWrite5m - p.cacheRead) + t.cacheWrite1h * (p.cacheWrite1h - p.cacheRead));
      events.push({ ts: t.ts, gapMs: gap, tokens: capped, dollars: Math.max(0, dollars), agent: t.agent });
    }
  }
  return events;
}

export function cacheCliff(ds: Dataset): CutLine {
  const id = "cache-cliff",
    title = "Cache cliffs";
  const ev = findCliffs(ds.turns);
  if (!ds.turns.length) return none(id, title, "No turns to check.");
  if (!ds.turns.some((t) => priceFor(t.model))) return none(id, title, "None of your models has a known price.");
  if (!ev.length)
    return {
      id,
      title,
      measurable: true,
      estimate: true,
      dollars: 0,
      count: 0,
      headline: "You never let a big session go cold. Rare discipline.",
      action: "Nothing to cut here.",
    };
  const dollars = sumBy(ev, (e) => e.dollars);
  const worst = ev.reduce((a, b) => (b.dollars > a.dollars ? b : a));
  return {
    id,
    title,
    measurable: true,
    estimate: true,
    dollars,
    count: ev.length,
    tokens: sumBy(ev, (e) => e.tokens),
    headline: `${compact(ev.length)} times you came back after the prompt cache expired and paid to re-send the whole context: ${usd(dollars)}. Worst one: ${usd(worst.dollars)} after a ${minutes(worst.gapMs)} break.`,
    action: `Back from a break of more than 5 minutes on a big session? Start a fresh one with a short summary instead of resuming. \`${RUN} watch\` shows when the cache goes cold.`,
  };
}

function listNames(names: string[], max = 3): string {
  const shown = names.slice(0, max).join(", ");
  return names.length > max ? `${shown} and ${names.length - max} more` : shown;
}

function none(id: CutLine["id"], title: string, why: string): CutLine {
  return { id, title, measurable: false, estimate: false, dollars: null, headline: `Can't measure: ${why}`, action: "No action." };
}

export function buildCutList(ds: Dataset, costOf: Map<Turn, number>): CutLine[] {
  const lines = [
    priciestModel(ds, costOf),
    staleSessions(ds),
    setupOverhead(ds),
    unusedSkills(ds),
    finishedSubagents(ds, costOf),
    cacheCliff(ds),
  ];
  // Biggest dollars first; lines we couldn't measure go last.
  return lines.sort((a, b) => (b.dollars ?? -1) - (a.dollars ?? -1));
}

import { type CacheStatus, cacheStatus, compact, latestClaudeSession, readSessionState, type SessionState, usd } from "@agentwrapped/core";
import type { Styles } from "./style";

const clock = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

const ago = (ms: number) =>
  ms < 3_600_000
    ? `${Math.max(1, Math.round(ms / 60_000))} min`
    : ms < 172_800_000
      ? `${Math.round(ms / 3_600_000)} h`
      : `${Math.round(ms / 86_400_000)} days`;

export function renderWatch(st: SessionState | null, c: CacheStatus | null, s: Styles): string[] {
  if (!st || !c) return [s.muted("No Claude Code session found yet. Start one and this will pick it up.")];
  const L: string[] = [];
  L.push(
    `${s.muted("Session")} ${st.sessionId.slice(0, 8)}  ${s.muted("·")}  ${st.model}  ${s.muted("·")}  ${compact(st.context)} ${s.muted("tokens of context")}  ${s.muted("·")}  ${st.ttl} ${s.muted("cache")}`,
  );
  if (c.warm) {
    L.push(`${s.green("●")} ${s.bold(s.green("WARM"))}   cache expires in ${s.bold(clock(c.remainingMs))}`);
    L.push(`  Next message now: ${s.bold(`~${usd(c.nextCost)}`)} ${s.muted("(history read from cache)")}`);
    L.push(`  After it goes cold: ${s.accent(`~${usd(c.coldCost)}`)} ${s.muted("(history written again)")}`);
  } else {
    L.push(
      `${s.blue("●")} ${s.bold(s.blue("COLD"))}   ${s.muted(`the cache expired ${ago(Date.now() - st.lastTs - (st.ttl === "1h" ? 3_600_000 : 300_000))} ago`)}`,
    );
    L.push(`  Next message: ${s.accent(s.bold(`~${usd(c.nextCost)}`))} ${s.muted("to re-send the history.")}`);
    L.push(`  ${s.muted(`Warm it would have been ~${usd(c.warmCost)}. For a new task, /clear or a new session is cheaper.`)}`);
  }
  return L;
}

/** Live cache timer for the newest Claude Code session. Reads the end of one local file every few seconds. */
export async function runWatch(opts: { home: string; env: Record<string, string | undefined>; once: boolean; s: Styles }) {
  const { s } = opts;
  let st: SessionState | null = null;
  let lastRead = 0;
  const refresh = () => {
    const file = latestClaudeSession({ home: opts.home, env: opts.env });
    st = file ? readSessionState(file) : null;
    lastRead = Date.now();
  };
  refresh();
  const draw = () => renderWatch(st, st ? cacheStatus(st) : null, s);
  if (opts.once || !process.stdout.isTTY) {
    console.log(draw().join("\n"));
    return;
  }
  let prev = 0;
  const tick = () => {
    if (Date.now() - lastRead > 3000) refresh();
    const lines = draw();
    if (prev) process.stdout.write(`\x1b[${prev}A`);
    for (const l of lines) process.stdout.write(`\x1b[2K${l}\n`);
    prev = lines.length;
  };
  process.stdout.write("\x1b[?25l");
  const restore = () => {
    process.stdout.write("\x1b[?25h\n");
    process.exit(0);
  };
  process.on("SIGINT", restore);
  process.on("SIGTERM", restore);
  console.log(s.muted("Ctrl+C to stop. Updates every second."));
  tick();
  setInterval(tick, 1000);
  await new Promise(() => {});
}

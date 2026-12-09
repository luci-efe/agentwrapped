import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { relative, resolve, sep } from "node:path";
import { parseArgs } from "node:util";
import {
  AGENT_LABEL,
  AGENTS,
  type Agent,
  type AnalyzeOptions,
  analyze,
  demoDataset,
  loadDataset,
  plural,
  resolvePlan,
  shareDollars,
  type WrappedReport,
} from "@agentwrapped/core";
import { splitShareArg } from "./args";
import { renderHtml } from "./html";
import type { ShareState } from "./story/app";
import { hasStory } from "./story/slides";
import { colorLevel } from "./story/theme";
import { colorOn, styles } from "./style";
import { PRIVACY_LINE, renderTerminal } from "./terminal";
import { runWatch } from "./watch";

const VERSION = "0.2.0";
const HELP = `Usage: npx ai-agent-wrapped [watch] [options]

Your year with coding agents, from the logs on this machine.

Commands
  (default)           The story in your terminal: page with → and ←, q to quit.
                      Piped or --plain: a static summary, roast and cut list.
  watch               Live: is your Claude Code cache warm, and what will the next message cost

Options
  --year <yyyy|all>   Year to wrap (default: this year)
  --agent <list>      claude, codex, cursor, gemini, opencode, grok, pi, omp (default: all)
  --plan <plan>       What you pay flat, to set against API prices: max200, max100, pro, plus,
                      chatgpt-pro, cursor-pro, a comma list ("max200,plus") or a monthly figure ("$150")
  --humans-only       Leave out sessions started by scripts, SDKs and bots
  --share [dir]       Folder for the share PNG deck (default: ~/Desktop/agent-wrapped-<year>);
                      copies the story card to the clipboard on macOS
  --no-share          Skip saving share PNGs
  --json              Print the report as JSON
  --open              Write a self-contained HTML card and open it
  --out <file>        Where --open writes the HTML (default: ./agentwrapped-card-<year>.html)
  --redact            Hide prompt text from the report and the cards
  --demo              Use built-in synthetic data instead of your logs
  --tz <zone>         Time zone for hours and days (default: this machine's)
  --plain             Static summary instead of the story
  --no-motion         Story without count-up or staggered lines
  --no-color          Plain output, no colour (also NO_COLOR=1)
  --once              watch: print once and exit
  -v, --version       Print the version
  -h, --help          Show this help

Story keys: → l space enter next, ← h back, s save share images, r replay, q esc quit.
`;

async function main() {
  const { values, positionals } = parseArgs({
    args: splitShareArg(process.argv.slice(2)),
    allowPositionals: true,
    options: {
      plan: { type: "string" },
      "humans-only": { type: "boolean" },
      share: { type: "boolean" },
      "no-share": { type: "boolean" },
      "share-dir": { type: "string" },
      plain: { type: "boolean" },
      "no-motion": { type: "boolean" },
      year: { type: "string" },
      agent: { type: "string" },
      json: { type: "boolean" },
      open: { type: "boolean" },
      out: { type: "string" },
      redact: { type: "boolean" },
      demo: { type: "boolean" },
      tz: { type: "string" },
      once: { type: "boolean" },
      "no-color": { type: "boolean" },
      version: { type: "boolean", short: "v" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help) return void process.stdout.write(HELP);
  if (values.version) return void console.log(VERSION);

  const env = process.env as Record<string, string | undefined>;
  const home = env.AGENTWRAPPED_HOME || homedir();
  const s = styles(!values["no-color"] && colorOn(values.json ? process.stderr : process.stdout));
  const cmd = positionals[0];
  if (cmd && cmd !== "wrap" && cmd !== "watch") throw new UsageError(`Unknown command "${cmd}". Try --help.`);
  // The privacy promise comes first, once the input is valid. With --json it goes to stderr so stdout stays valid JSON.
  const promise = () => (values.json ? console.error : console.log)(s.muted(PRIVACY_LINE));
  if (cmd === "watch") {
    promise();
    return runWatch({ home, env, once: !!values.once, s });
  }

  const agents = values.agent !== undefined ? values.agent.split(",").map((a) => a.trim().toLowerCase()) : [...AGENTS];
  const bad = agents.filter((a) => !(AGENTS as readonly string[]).includes(a));
  if (bad.length) throw new UsageError(`Unknown agent "${bad[0]}". Use ${AGENTS.join(", ")}.`);
  const yearArg = values.year ?? String(new Date().getFullYear());
  const year = yearArg === "all" ? null : Number(yearArg);
  if (year !== null && !(Number.isInteger(year) && year > 2000 && year < 3000))
    throw new UsageError(`--year must be a year like 2026, or "all".`);
  if (values.tz) {
    try {
      new Intl.DateTimeFormat("en", { timeZone: values.tz });
    } catch {
      throw new UsageError(`Unknown time zone "${values.tz}".`);
    }
  }
  if (values.plan !== undefined && !resolvePlan(values.plan))
    throw new UsageError(
      `Unknown plan "${values.plan}". Use max200, max100, pro, plus, chatgpt-pro, cursor-pro, a comma list like "max200,plus", or a monthly figure like "$150".`,
    );
  if (values["share-dir"] !== undefined && !values["share-dir"].trim()) throw new UsageError("--share needs a folder name, or nothing.");

  promise();
  const extra = { plan: values.plan, humansOnly: !!values["humans-only"] || undefined };
  let report: WrappedReport;
  if (values.demo) {
    const y = year ?? new Date().getFullYear();
    const opts: AnalyzeOptions = { year: y, timeZone: "UTC", now: new Date(Date.UTC(y, 11, 8)), redact: !!values.redact, ...extra };
    report = analyze(demoDataset(y), opts);
    if (values.redact && report.topPrompt) report = { ...report, topPrompt: { ...report.topPrompt, text: "[hidden]" } };
    if (values.agent !== undefined || yearArg === "all")
      console.error(s.muted("  --demo uses one fixed sample year; --agent and --year all don't change it."));
  } else {
    const progress = makeProgress();
    const since = year === null ? undefined : new Date(year, 0, 1).getTime() - 86_400_000 * 2;
    const ds = await loadDataset({ home, env, since, agents: agents as Agent[], onProgress: progress.update });
    progress.done();
    report = analyze(ds, { year, agents: agents as Agent[], timeZone: values.tz, redact: !!values.redact, ...extra });
  }

  if (values.json) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    return;
  }

  const redact = !!values.redact;
  const shareDir = values["share-dir"];
  const shouldShare = !values["no-share"];
  let lastShare: ShareResult | null = null;
  const save = async () => {
    const mod = await loadShare();
    const res = await mod.writeShareImages(report, { dir: shareDir, home, redact });
    lastShare = res;
    return { ...res, dir: res.files[0] ? displayDir(res.files[0]) : "" };
  };

  // The story needs a real terminal on both ends and colour; everything else gets the static summary.
  const level = colorLevel(process.stdout, env);
  const interactive =
    !!process.stdout.isTTY && !!process.stdin.isTTY && !values.plain && !values["no-color"] && level > 0 && hasStory(report);
  if (interactive) {
    let initial: ShareState | undefined;
    if (shouldShare) {
      try {
        const shared = await save();
        initial = shared.files.length ? { status: "done", files: shared.files, dir: shared.dir } : { status: "empty" };
      } catch (e) {
        initial = { status: "error", message: errorLine(e) };
      }
    }
    const motion = !values["no-motion"] && !env.CI;
    const { runStory } = await import("./story/run");
    const final = await runStory(report, { level, motion, redact, initialShare: initial, onShare: save });
    console.log(closingLine(report, s));
    if (final.status === "done") printSaved(final.files, s);
    else if (final.status === "error") console.log(`  ${s.muted(`Could not save share images: ${final.message}`)}`);
    if (lastShare && final.status === "done") printCaption(lastShare, s);
  } else {
    console.log(renderTerminal(report, s, process.stdout.columns || 80, redact));
    if (shouldShare) {
      try {
        const res = await save();
        if (res.files.length) {
          printSaved(res.files, s);
          printCaption(res, s);
        } else if (values.share) {
          console.log(`  ${s.muted("Nothing to put on a card yet, so no images were saved.")}`);
        }
      } catch (e) {
        if (values.share) {
          console.error(`agentwrapped: could not save share images. ${errorLine(e)}`);
          process.exitCode = 1;
        } else {
          console.error(`  ${s.muted(`Could not save share images: ${errorLine(e)}`)}`);
        }
      }
    }
  }
  if (values.open) {
    let fontCss = "";
    try {
      fontCss = (await import("./fonts.gen")).FONT_CSS;
    } catch {
      /* fonts not generated: the card falls back to system fonts */
    }
    const file = resolve(values.out ?? `agentwrapped-card-${year ?? "all"}.html`);
    writeFileSync(file, renderHtml(report, fontCss));
    console.log(`  Card written to ${file}`);
    openFile(file);
  }
}

interface ShareModule {
  writeShareImages(
    report: WrappedReport,
    opts: { dir?: string; home?: string; redact?: boolean; open?: boolean },
  ): Promise<{ files: string[]; caption: string; links: { x: string; linkedin: string }; clipboard?: string | null }>;
}

/** The share renderer loads the native rasterizer, so it is only imported when someone asks for images. */
async function loadShare(): Promise<ShareModule> {
  const mod = (await import("./share")) as Partial<ShareModule>;
  if (typeof mod.writeShareImages !== "function") throw new Error("share images are not available in this build.");
  return mod as ShareModule;
}

function errorLine(e: unknown): string {
  return (e instanceof Error ? e.message : String(e)).split("\n")[0];
}

/** "./agent-wrapped/" inside the current folder, "~/Desktop/" under home, else the absolute folder. */
function displayDir(file: string): string {
  const dir = resolve(file, "..");
  const rel = relative(process.cwd(), dir);
  if (rel === "") return `.${sep}`;
  if (!rel.startsWith("..") && !rel.startsWith(sep)) return `.${sep}${rel}${sep}`;
  const home = homedir();
  if (dir.startsWith(home + sep)) return `~${dir.slice(home.length)}${sep}`;
  return `${dir}${sep}`;
}

function closingLine(r: WrappedReport, s: ReturnType<typeof styles>): string {
  const bits: string[] = [];
  if (r.totals.cost > 0) bits.push(`${shareDollars(r.totals.cost)} at API prices`);
  if (r.totals.turns > 0) bits.push(`${r.totals.turns.toLocaleString("en-US")} ${plural(r.totals.turns, "turn")}`);
  const head = `  ${s.bold(`Agent Wrapped${r.year ? ` ${r.year}` : ""}`)}${bits.length ? s.muted(`: ${bits.join(", ")}.`) : ""}`;
  return `${head}\n  ${s.muted("--plain prints the full summary and cut list. --no-share skips saving PNGs.")}`;
}

function printSaved(files: string[], s: ReturnType<typeof styles>) {
  console.log("");
  console.log(`  ${s.bold(`Saved ${files.length} ${files.length === 1 ? "card" : "cards"}`)}`);
  for (const f of files) console.log(`  ${s.muted("·")} ${f}`);
}

type ShareResult = Awaited<ReturnType<ShareModule["writeShareImages"]>>;

function printCaption(res: ShareResult, s: ReturnType<typeof styles>) {
  if (res.clipboard) console.log(`  ${s.muted("The story card is on your clipboard.")}`);
  if (res.caption) {
    console.log("");
    console.log(`  ${s.muted("Caption")}`);
    for (const line of res.caption.split("\n")) console.log(`  ${line}`);
  }
  if (res.links?.x) console.log(`\n  ${s.muted("Post on X:")} ${res.links.x}`);
  if (res.links?.linkedin) console.log(`  ${s.muted("Post on LinkedIn:")} ${res.links.linkedin}`);
  console.log("");
}

class UsageError extends Error {}

function makeProgress() {
  const tty = process.stderr.isTTY;
  const names = AGENT_LABEL;
  let last = 0;
  return {
    update(agent: keyof typeof names, done: number, total: number) {
      if (!tty) return;
      const now = Date.now();
      if (now - last < 80 && done + 1 < total) return;
      last = now;
      process.stderr.write(`\r\x1b[2K  Reading ${names[agent]} logs… ${done + 1}/${total}`);
    },
    done() {
      if (tty) process.stderr.write("\r\x1b[2K");
    },
  };
}

function openFile(file: string) {
  const [cmd, args] =
    process.platform === "darwin"
      ? ["open", [file]]
      : process.platform === "win32"
        ? ["cmd", ["/c", "start", "", file]]
        : ["xdg-open", [file]];
  try {
    const child = spawn(cmd, args as string[], { stdio: "ignore", detached: true });
    child.on("error", () => console.log("  Couldn't open a browser. Open the file above yourself."));
    child.unref();
  } catch {
    /* no opener: the path is printed above */
  }
}

main().catch((e) => {
  if (e instanceof UsageError || (e?.code ?? "").startsWith("ERR_PARSE_ARGS_")) {
    let msg = String(e.message)
      .replace(/\. To specify a positional argument.*$/s, "")
      .trim();
    if (!msg.includes("--help")) msg = `${msg.replace(/\.$/, "")}. Try --help.`;
    console.error(`agentwrapped: ${msg}`);
    process.exit(2);
  }
  console.error(`agentwrapped: something went wrong. ${e?.message ?? e}`);
  process.exit(1);
});

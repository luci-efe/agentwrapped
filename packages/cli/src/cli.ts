import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { AGENTS, type Agent, analyze, demoReport, loadDataset } from "@agentwrapped/core";
import { renderHtml } from "./html";
import { colorOn, styles } from "./style";
import { PRIVACY_LINE, renderTerminal } from "./terminal";
import { runWatch } from "./watch";

const VERSION = "0.1.0";
const HELP = `Usage: agentwrapped [watch] [options]

Your year with coding agents, from the logs on this machine.

Commands
  (default)          Terminal summary, roast and cut list
  watch              Live: is your Claude Code cache warm, and what will the next message cost

Options
  --year <yyyy|all>  Year to wrap (default: this year)
  --agent <list>     claude, codex, cursor, gemini, opencode (comma separated, default: all)
  --json             Print the report as JSON (drop it on the web card page)
  --open             Write a self-contained HTML card and open it
  --out <file>       Where --open writes the HTML (default: ./agentwrapped-card-<year>.html)
  --redact           Hide prompt text from the report
  --demo             Use built-in synthetic data instead of your logs
  --tz <zone>        Time zone for hours and days (default: this machine's)
  --once             watch: print once and exit
  --no-color         Plain output
  -v, --version      Print the version
  -h, --help         Show this help
`;

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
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
  if (bad.length) throw new UsageError(`Unknown agent "${bad[0]}". Use claude, codex, cursor, gemini or opencode.`);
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

  promise();
  let report: ReturnType<typeof analyze>;
  if (values.demo) {
    report = demoReport(year ?? new Date().getFullYear());
    if (values.redact && report.topPrompt) report = { ...report, topPrompt: { ...report.topPrompt, text: "[hidden]" } };
    if (values.agent !== undefined || yearArg === "all")
      console.error(s.muted("  --demo uses one fixed sample year; --agent and --year all don't change it."));
  } else {
    const progress = makeProgress();
    const since = year === null ? undefined : new Date(year, 0, 1).getTime() - 86_400_000 * 2;
    const ds = await loadDataset({ home, env, since, agents: agents as Agent[], onProgress: progress.update });
    progress.done();
    report = analyze(ds, { year, agents: agents as Agent[], timeZone: values.tz, redact: !!values.redact });
  }

  if (values.json) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    return;
  }
  console.log(renderTerminal(report, s, process.stdout.columns || 80));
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

class UsageError extends Error {}

function makeProgress() {
  const tty = process.stderr.isTTY;
  const names = { claude: "Claude Code", codex: "Codex", cursor: "Cursor", gemini: "Gemini CLI", opencode: "OpenCode" } as const;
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

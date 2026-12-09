<p align="left">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/luci-efe/agentwrapped/main/apps/web/public/logo-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/luci-efe/agentwrapped/main/apps/web/public/logo-light.png" />
    <img src="https://raw.githubusercontent.com/luci-efe/agentwrapped/main/apps/web/public/logo-light.png" alt="Agent Wrapped" height="48" />
  </picture>
</p>

**Your year with coding agents, straight in your terminal.** An interactive Wrapped story, a full deck of shareable PNG cards, and a concrete cut list of what to stop paying for.

**100% local.** Reads the logs already on your machine. No network calls, no API key, no telemetry.

[wrapped.agenticengineering.agency](https://wrapped.agenticengineering.agency)

<p align="center">
  <img src="https://raw.githubusercontent.com/luci-efe/agentwrapped/main/apps/web/public/terminal/story.gif" alt="Agent Wrapped interactive terminal story" width="760" />
</p>

## Quick start (nothing to install)

Run one command with whichever package manager you already have:

```sh
# npm (Node 22+)
npx ai-agent-wrapped

# Bun
bunx ai-agent-wrapped

# pnpm
pnpm dlx ai-agent-wrapped

# Yarn (2+)
yarn dlx ai-agent-wrapped
```

It automatically scans your local logs from **Claude Code, Codex, Cursor, Gemini CLI, OpenCode, Grok CLI, pi, and oh-my-pi (`omp`)**, opens the interactive terminal story, and saves a ready-to-post PNG card deck to `~/Desktop/agent-wrapped-2026/`.

## What you get

- **Interactive terminal story** — page through with arrow keys: total tokens, turns, top agents & models, busiest hours, streaks, automated runs, a roast, and your cut list.
- **Full shareable PNG deck (saved by default)** — 15 high-contrast, print-sharp cards saved straight to your Desktop (every card in **Story `1080×1920`**, **X & LinkedIn Wide `1200×675`**, and **Square `1080×1080`**):
  - **The Verdict (Your Archetype)** — 12 data-driven archetypes (_The Conductor_, _The Arbitrageur_, _The Night Shift_, _The Early Commit_, _The Polyglot_, _The Marathoner_, _The Weekend Shipper_, _The Regular_, _The Sprinter_, _The Juggler_, _The Loyalist_, _The Steady Hand_), each with its own palette, optional runner-up side label (e.g. `+ After Hours`, `+ 3 am Epic`), and rare stamps (`$X IN A DAY`, `SAID IT N×`, `DAY ONE`, `ONE-MODEL`, `CACHE BURNER`)
  - **Your Stack** — top agents and top models ranked by spend and turns
  - **Your Rhythm** — 24-hour radial clock, 7-day bar chart, best streak, and longest run
  - **The Cut List** — total dollars left on the table and your top 4 concrete fixes
  - **Highlights & Receipts** — total tokens, most-used prompt spotlight, and the roast
- **The cut list** — what to stop paying for, each line with an API-price dollar figure and one concrete action.
- **Live cache timer (`watch`)** — tells you whether your Claude Code prompt cache is still warm and what your next message will cost.

## Share card deck

<p align="center">
  <img src="https://raw.githubusercontent.com/luci-efe/agentwrapped/main/docs/share/sample-arbitrageur-story.png" alt="Archetype card" width="180" />
  <img src="https://raw.githubusercontent.com/luci-efe/agentwrapped/main/docs/share/agent-wrapped-2026-stack-story.png" alt="Your Stack card" width="180" />
  <img src="https://raw.githubusercontent.com/luci-efe/agentwrapped/main/docs/share/agent-wrapped-2026-rhythm-story.png" alt="Your Rhythm card" width="180" />
  <img src="https://raw.githubusercontent.com/luci-efe/agentwrapped/main/docs/share/agent-wrapped-2026-cutlist-story.png" alt="The Cut List card" width="180" />
  <img src="https://raw.githubusercontent.com/luci-efe/agentwrapped/main/docs/share/agent-wrapped-2026-highlights-story.png" alt="Highlights card" width="180" />
</p>

<p align="center">
  <img src="https://raw.githubusercontent.com/luci-efe/agentwrapped/main/docs/share/sample-night-wide.png" alt="Wide X and LinkedIn card" width="520" />
  <img src="https://raw.githubusercontent.com/luci-efe/agentwrapped/main/docs/share/agent-wrapped-2026-square.png" alt="Square card" width="292" />
</p>

## Inside the terminal

<p align="center">
  <img src="https://raw.githubusercontent.com/luci-efe/agentwrapped/main/apps/web/public/terminal/slide-volume.png" alt="Volume slide" width="420" />
  <img src="https://raw.githubusercontent.com/luci-efe/agentwrapped/main/apps/web/public/terminal/slide-agents.png" alt="Agents slide" width="420" />
  <img src="https://raw.githubusercontent.com/luci-efe/agentwrapped/main/apps/web/public/terminal/slide-money.png" alt="Money slide" width="420" />
  <img src="https://raw.githubusercontent.com/luci-efe/agentwrapped/main/apps/web/public/terminal/slide-card.png" alt="Final card slide" width="420" />
</p>

## Common flags

```sh
npx ai-agent-wrapped --plan max200        # compare API value against your flat plan
npx ai-agent-wrapped --humans-only        # exclude sessions started by scripts, SDKs and bots
npx ai-agent-wrapped --redact             # hide prompt text from terminal output and cards
npx ai-agent-wrapped --share ./my-cards   # save the PNG deck to a custom folder (copies story card to clipboard on macOS)
npx ai-agent-wrapped --no-share           # skip saving PNG cards
npx ai-agent-wrapped --plain              # static summary instead of the interactive story
npx ai-agent-wrapped --json > wrapped.json
npx ai-agent-wrapped --open               # write a self-contained HTML card and open it
npx ai-agent-wrapped --demo               # preview on synthetic data without reading your logs
npx ai-agent-wrapped watch                # live Claude Code prompt-cache timer
```

More options: `--year <yyyy|all>`, `--agent <list>`, `--tz <zone>`, `--no-motion`, `--no-color`, `--once` (for `watch`), `-h, --help`, `-v, --version`.

## What the cut list checks

| Line                       | What it measures                                                                            |
| -------------------------- | ------------------------------------------------------------------------------------------- |
| Sessions to close          | Turns that kept re-reading more than 100k tokens of history long after the task             |
| Cache cliffs               | Coming back after the prompt cache expired (5 min or 1 h) and paying to re-send the context |
| Priciest model             | Short-output turns on the most expensive model, repriced on the next tier down              |
| Setup re-read every turn   | Tool schemas, MCP and skill metadata re-read on every turn; MCP servers never called        |
| Polling finished subagents | `TaskOutput` / `BashOutput` style polls after the subagent had already finished             |
| Skills never used          | Installed skills whose descriptions load every session but were never invoked               |

Dollars are estimates at API list prices from the [LiteLLM price list](https://github.com/BerriAI/litellm/blob/main/model_prices_and_context_window.json), snapshot dated in `packages/core/src/prices.json` (`bun scripts/update-prices.ts` refreshes it). On a subscription you paid a flat fee; the dollars show what the same usage costs on the API.

## Supported agents

| Agent            | Where it reads                                                     | What it counts                                    |
| ---------------- | ------------------------------------------------------------------ | ------------------------------------------------- |
| Claude Code      | `~/.claude/projects/**/*.jsonl`                                    | tokens, cost, sessions, prompts, tools            |
| Codex            | `~/.codex/sessions`, `archived_sessions` (`.jsonl`, `.zst`, `.gz`) | tokens, cost, sessions, prompts, tools            |
| Cursor           | `ai-code-tracking.db`, `state.vscdb`                               | conversations and models only (no tokens on disk) |
| Gemini CLI       | `~/.gemini/tmp/*/chats/*.jsonl`                                    | tokens, cost, sessions, prompts, tools            |
| OpenCode         | `~/.local/share/opencode/opencode.db`                              | tokens, cost, sessions, prompts, tools            |
| Grok CLI         | `~/.grok/sessions` / chat logs                                     | tokens, cost, sessions, prompts                   |
| pi               | `~/.pi/agent/sessions/**/*.jsonl`                                  | tokens, cost, sessions, prompts, tools            |
| oh-my-pi (`omp`) | `~/.omp/agent/sessions/**/*.jsonl`                                 | tokens, cost, sessions, prompts, tools            |

Details on every log format: [docs/LOG_FORMATS.md](https://github.com/luci-efe/agentwrapped/blob/main/docs/LOG_FORMATS.md).

## Privacy

Your agent logs contain prompts, code, and sometimes secrets. Agent Wrapped makes **zero** network requests, sends no telemetry, requires no account, and never uploads a single byte. By default, your most-repeated prompt can appear in terminal output and the Highlights card with detected keys, emails, URLs, and home paths scrubbed (`•••`). Pass `--redact` to hide all prompt text completely from terminal output, JSON, and share cards.

## Develop

```sh
bun install
bun test packages     # engine and CLI tests, synthetic fixtures only
bun run build:cli     # builds packages/cli/dist/cli.js
bun run build:web     # builds apps/web landing page
bun run typecheck
bun run lint
bun run check:staged  # run before every commit: blocks secrets, .env, logs, node_modules
```

Layout: `packages/core` (parsers, pricing, analysis, roast, share card SVGs), `packages/cli` (Ink story, PNG renderer, `watch`), `apps/web` (landing page for Cloudflare Workers), `docs/`.

MIT License. See [LICENSE](https://github.com/luci-efe/agentwrapped/blob/main/LICENSE).

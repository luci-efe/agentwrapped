# Agent Wrapped

Your year with coding agents, straight in your terminal: a shareable Wrapped story, PNG cards for social media, and a cut list you can act on.

One command reads your local logs from Claude Code, Codex, Cursor, Gemini CLI, OpenCode, Grok CLI, pi, and oh-my-pi (`omp`) and gives you:

- an **interactive terminal story** (paged with arrow keys) covering tokens, turns, models, busiest hours, streaks, automated runs, and a roast;
- **share cards** (`--share`): three local PNGs sized for stories (`1080×1920`), X and LinkedIn (`1200×675`), and square (`1080×1080`), plus a ready-to-paste caption;
- a **cut list**: what to stop paying for, each line with a dollar figure and one concrete action;
- a **live cache timer** (`watch`): whether your Claude Code prompt cache is still warm and what the next message will cost.

Nothing leaves your machine. No network calls, no API key, no telemetry.

[wrapped.agenticengineering.agency](https://wrapped.agenticengineering.agency)

## Quick start

```sh
npx agent-wrapped
```

Or with Bun:

```sh
bunx agent-wrapped
```

Requires Node 22+ or Bun.

## Common flags

```sh
npx agent-wrapped --share              # save story, wide and square PNGs + caption
npx agent-wrapped --plan max200        # compare API value against your flat plan
npx agent-wrapped --humans-only        # exclude sessions started by scripts, SDKs and bots
npx agent-wrapped --redact             # hide prompt text from output and cards
npx agent-wrapped --plain              # static summary instead of interactive story
npx agent-wrapped --json > wrapped.json
npx agent-wrapped --open               # write a self-contained HTML card and open it
npx agent-wrapped --demo               # run on synthetic data without reading your logs
npx agent-wrapped watch                # live Claude Code cache timer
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

What is read, and how: [docs/LOG_FORMATS.md](docs/LOG_FORMATS.md).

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

Layout: `packages/core` (parsers, pricing, analysis, roast, share card SVG), `packages/cli` (Ink story, PNG renderer, `watch`), `apps/web` (landing page for Cloudflare Workers), `docs/`.

MIT License. See [LICENSE](LICENSE).

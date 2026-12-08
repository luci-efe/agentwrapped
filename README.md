# Agent Wrapped

Your year with coding agents, as a card you can share and a cut list you can act on.

One command reads your local Claude Code, Codex, Cursor, Gemini CLI and OpenCode logs and gives you:

- a **year card** (1080×1350 and 1200×630): estimated spend, tokens, busiest hours, longest session, top model, a roast;
- a **cut list**: what to stop paying for, each line with a dollar figure and one action, or a plain "can't measure this".

Nothing leaves your machine. No network calls, no API key, no telemetry. The first line the CLI prints says so.

![Landing page with the demo card (synthetic data)](screenshots/landing-1440.png)

![Card page with the demo report (synthetic data)](screenshots/card-demo-1440.png)

> **Working name.** The npm package is `agent-wrapped` for now; the command it installs is `agentwrapped`. The final name is not chosen and nothing is on npm yet, so use the local build below. The name lives in `packages/core/src/name.ts` (plus `packages/cli/package.json`, kept in sync by a test).

## Use it (local build)

```sh
bun install
bun run build:cli
node packages/cli/dist/cli.js              # this year, all agents
node packages/cli/dist/cli.js --demo       # synthetic data, touches no logs
node packages/cli/dist/cli.js --json > wrapped.json
node packages/cli/dist/cli.js --open       # self-contained HTML card with PNG export
node packages/cli/dist/cli.js watch        # is the Claude Code cache warm, and what will the next message cost
```

Options: `--year <yyyy|all>`, `--agent claude,codex,cursor,gemini,opencode`, `--redact` (leave prompt text out), `--tz <zone>`, `--no-color`. Runs on Node 22+ and Bun; `npx ./agent-wrapped-0.1.0.tgz` works from `npm pack`.

## What the cut list checks

| Line | What it measures |
|---|---|
| Sessions to close | Turns that kept re-reading more than 100k tokens of history long after the task |
| Cache cliffs | Coming back after the prompt cache expired (5 min or 1 h) and paying to re-send the context |
| Priciest model | Short-output turns on the most expensive model, repriced on the next tier down |
| Setup re-read every turn | Tool schemas, MCP and skill metadata re-read on every turn; MCP servers never called |
| Polling finished subagents | `TaskOutput` / `BashOutput` style polls after the subagent had already finished |
| Skills never used | Installed skills whose descriptions load every session but were never invoked |

Dollars are estimates at API list prices from the [LiteLLM price list](https://github.com/BerriAI/litellm/blob/main/model_prices_and_context_window.json), snapshot dated in `packages/core/src/prices.json` (`bun scripts/update-prices.ts` refreshes it). On a subscription you paid a flat fee; the dollars show what the same usage costs on the API.

## Supported agents

| Agent | Where it reads | What it counts |
|---|---|---|
| Claude Code | `~/.claude/projects/**/*.jsonl` | tokens, cost, sessions, prompts, tools |
| Codex | `~/.codex/sessions`, `archived_sessions` (`.jsonl`, `.zst`, `.gz`) | tokens, cost, sessions, prompts, tools |
| Cursor | `ai-code-tracking.db`, `state.vscdb` | conversations and models only (no tokens on disk) |
| Gemini CLI | `~/.gemini/tmp/*/chats/*.jsonl` | tokens, sessions, prompts, tools; cost shows $0 until Gemini prices are added |
| OpenCode | `~/.local/share/opencode/opencode.db` | tokens, cost, sessions, prompts, tools |

Not supported yet (format not verified on real files): Aider, GitHub Copilot CLI.

What is read, and how: [docs/LOG_FORMATS.md](docs/LOG_FORMATS.md).

## Web card

`apps/web` is a TanStack Start site (Cloudflare Workers target): a landing page with a live demo card, and `/card`, where you drop `wrapped.json` and export PNGs. The file is parsed and drawn in the browser; nothing is uploaded.

```sh
bun run build:web
cd apps/web && bun run preview   # http://localhost:4173
```

## Develop

```sh
bun test packages     # engine and CLI tests, synthetic fixtures only
bun run typecheck
bun run lint
bun run check:staged  # run before every commit: blocks secrets, .env, logs, node_modules
```

Layout: `packages/core` (parsers, pricing, analysis, roast, card SVG), `packages/cli`, `apps/web`, `docs/`, `screenshots/` (synthetic data only).

MIT.

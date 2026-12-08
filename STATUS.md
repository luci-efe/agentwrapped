# Status

Updated 2026-12-08.

## Verified

- **Tests:** `bun test packages` passes, 34 tests (core 25, cli 9). Fixtures are synthetic.
- **Typecheck and lint:** `bun run typecheck` and `bun run lint` are clean. In `apps/web`, `bunx biome check .` is clean too. Root `overrides` pins `@types/node` to ^22 so the CLI and the web app load one copy.
- **CLI on fixtures:** with `AGENTWRAPPED_HOME` set to the synthetic home from `packages/cli/test/fixture.ts`, `node packages/cli/dist/cli.js --year all` prints $3.29, 42 turns, 2 sessions. `--demo` prints the $1,707 demo year.
- **CLI on this Mac's real logs:** runs. Only totals were reported.
  - Claude Code + Codex: $6,359, 119,540 turns, 497 sessions, 21.5B tokens.
  - Takes about 49 s and 1.4 GB RSS, mostly from Codex rollouts.
- **npx:** `npm pack` followed by `npx ./agent-wrapped-0.1.0.tgz --version` and `--demo` works.
- **`watch --once` on real logs:** shows the model, context size, cache TTL, warm or cold, and the next-message cost.
- **`--open` HTML card:** renders in a browser with no network requests (CSP `default-src 'none'`). Both PNG exports produce blobs of the right size.
- **Web app:** `bun run build` (vite build + tsc) passes, and `bun run preview` serves `/` and `/card` on workerd locally.
- **Web, checked in the browser:**
  - `/card` error state works for invalid JSON and for valid JSON with the wrong shape.
  - Demo export downloads `agentwrapped-2026-1080x1350.png` (1080×1350) and `agentwrapped-2026-1200x630.png` (1200×630), checked by decoding the blobs.
  - Portrait/landscape tabs sync to the URL.
  - Keyboard focus is visible.
- **Screenshots in `screenshots/`:** taken from the running app with synthetic data at 1440 and 390, using headless Chromium with reduced motion.
  - landing-1440 (+ full)
  - landing-390 (+ full)
  - card-empty-1440 and card-empty-390
  - card-demo-1440, card-demo-landscape-1440 and card-demo-390

## Implemented, not verified

- `wrangler deploy --dry-run` (`bun run check:worker` in apps/web) was never run. Deploy is out of scope.
- Windows and Linux paths (`%APPDATA%`, XDG) are coded but untested.
- No screenshot of the error and loading states. The error state was checked in the browser only.
- Light theme is not reviewed. The product is dark-first.
- Drag and drop of a real file was not exercised; paste and the demo path were.

## Can't be measured from local logs

- **Cursor:** no token counts on disk, only conversations and models.
- **Codex skill use:** not logged, so "Skills never used" covers Claude Code only.
- **Polling finished subagents:** only counted where `TaskOutput` / `AgentOutputTool` / `BashOutput` show up in the log.
- **Long-context price tiers:** the base rate is used.
- **Overlap:** "Setup re-read" and "Skills never used" may overlap a little.

## Open decisions (Fernando)

1. **npm name.** Working name: package `agent-wrapped`, command `agentwrapped`. It is set in `packages/core/src/name.ts` and `packages/cli/package.json`, and a test keeps the two in sync. Nothing is claimed or published.
   Registry check, 2026-12-08:
   - `agentwrapped`: taken, by maintainer `experience-team`, created 2026-06-24. Same idea, but it uploads a recap for a share link.
   - `agentwrapped-cli`: taken, by `ilconcetto.org`, created 2026-12-04. It is "a local, offline year in review for AI coding agents".
   - `wrapped-agents`: taken, by `leonardodaviti`, created 2026-12-04. It covers 8 agents and runs locally.
   - `agent-wrapped`: free.
   - `agentswrapped`: free.
2. **Codex parse cost.** About 49 s and 1.4 GB RSS on 383 MB of rollouts. Streaming with head-only line filtering would cut it.
3. **Bot-driven sessions.** Codex sessions run by bots inflate "Longest session". Options: exclude sessions with no user prompts, or keep them as they are.
4. **Prices.** API list prices are labelled "estimated". Subscription users may want a "you paid $X flat" line.
5. **Menu-bar app** for `watch`: a documented follow-up, not built.
6. **Before any publish:** `private: true` in packages/cli/package.json has to go.

## Git

- `main`: scaffold.
- PR #1 `feature/core-engine`.
- PR #2 `feature/cli` (stacks on #1).
- PR #3 `feature/web` (stacks on #2).

Nothing is merged by a bot.

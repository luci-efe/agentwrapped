# Status

Updated 2026-12-08.

## Archetype scoring v2 (branch feat/archetype-scoring-v2, local only, not pushed)

- **Scoring:** each archetype scores signal / threshold; the winner needs 1 or more, else Steady Hand. Marathoner uses the windowed longest session (Fernando's 2026: 24.0 h, was 107.9 h). 12 archetypes; Regular, Juggler and Loyalist are new.
- **Sub-archetype (side):** the runner-up at 0.8 or more becomes "+ Side" (Repo Hopper, After Hours, ...). Four named combos: Never Logged Off, 3 am Epic, No Days Off, Agent Orchestra. Never Steady, Loyalist or Arbitrageur.
- **Stamps:** Big Day, Broken Record (off with --redact), Day One, One-Model, Cache Burner. Big days of $10,000 or more read "$12K IN A DAY".
- **Copy and palette:** the design's lines and hex values from `docs/archetype-v2-design.md`, a variant picked per user, each 84 chars or less. Polyglot gets the 3-tone share ring.
- **Fernando's real 2026 (aggregates only):** The Marathoner + Repo Hopper, no stamp (cache share 0.948, under Cache Burner's 0.97).
- **Synthetic spread (2,000 profiles):** Steady about 24%, Loyalist about 13%, the rest 4-8%; side or stamp on 66%; every stamp under 15%. Stamp rates rest on assumed, not measured, distributions.
- **Verified (first pass):** 197 tests pass; typecheck, lint, build:cli and build:web pass. All 12 archetypes rendered to PNG on story, wide and square with side, stamp and ring, checked by eye: no overlaps.
- **Deviations from the design:** side threshold 0.8 (not 1) for variety; stamp text can shrink to 22-24px (under the floor) with tighter padding and a wider box on story and square, because the 75% font width is not available in the renderer; stamp spots moved to clear the dial marks; on wide, the Polyglot stamp moves up to clear the ring; no 400 ms pacing in the terminal reveal.
- **Rework, 7 QA fixes (2026-12-08):**
  - Story with a side: dial, hero and stats move down 32px. Sentence to "12a" is now 44px (was about 8).
  - Story Polyglot: dial moves 20px for the ring, hero and stats move 32px. Sentence to "12a" 65px, "12p" to hero 34px.
  - Story Polyglot stamp: CACHE BURNER sits 35.5px from the ring (needs 32).
  - Stamps are placed by measured geometry: the rotated box keeps 24px from every edge and 32px (story) or 16px (wide, square) from every text, the dial and the ring, else it shrinks (floor 22px on wide, 24px elsewhere) or takes a fallback spot. Wide fallback is bottom centre beside the hero label; wide ONE-MODEL stays top right, 26px from the top edge, 28px from "12a".
  - Story footer may drop from y 1624 to 1660 (the design's spot) when a side, ring and plan badge all show; only then the hero shrinks (184 to 145px in the worst case). Footer bottom 1664, inside the 1680 safe zone.
  - Cache Burner at 0.97 (side threshold stays 0.8). ONE-MODEL needs 10 or more turns.
  - Singular counts: "1 day active", "1 session", "1 turn", "1 day" on cards, deck, terminal, closing line and caption.
- **Rework verified:** 209 tests pass (13 new: thresholds, singular labels, story spacing, stamp edge and clearance on all three sizes); typecheck, lint, build:cli, build:web pass. About 20 synthetic cards rendered and measured by rasterizing parts of each card; story with side, story Polyglot with side and stamp, wide standard with stamp and wide Polyglot with stamp checked by eye.
- **Not done:** review by QW Crítico and QW Diseño, including the new wide bottom-centre stamp spot.

## Multi-agent sprint (2026-12-08, 13:20-13:55)

- **Agents:** Claude Code, Codex, Cursor, Gemini CLI, OpenCode. Aider and Copilot CLI are not supported yet: no real files here and format not verified.
- **OpenCode** (new): reads `opencode.db` read-only. On this Mac 5,977 turns, 31.6M input, 5.26M output, 1.19B cache read, 467 sessions; every number matches a separate raw SQL count. Our pricing gives $1,483; OpenCode's own recorded cost is $1,355.
- **Gemini CLI** (new): fields from the real session file plus the installed CLI's chat recorder. The only real file here has no token rows, so token mapping is tested on synthetic data only. No Gemini prices yet, so cost shows $0.
- **Codex streaming:** files are read 1 MB at a time and only the first 512 bytes of each line are checked before decoding. Codex-only run on real logs: CPU 47 s to 26 s, peak memory 792 MB to 380 MB (wall time not comparable: other scans ran at the same time). Test proves the new reader returns the same rows as the old one, including huge, truncated and malformed lines. On the real logs, the old and new CLI give byte-identical `--agent codex --json` output (generatedAt removed).
- **Cross-checks on real logs:** Codex report 19,542,332,394 tokens vs independent raw count 19,542,618,630 (0.0015% apart, forked-thread replays deduped). Claude Code report 9,002 turns vs 8,987 unique raw responses; token totals not compared yet.
- **Combined card on real logs (`--year all`):** $7,901, 126,996 turns, 569 sessions, 23.05B tokens. Split: Claude Code 9,002 turns / $961, Codex 112,017 / $5,457, OpenCode 5,977 / $1,483, Gemini CLI 1 session, Cursor 0.
- **QA round 2, done after 13:55:** Claude Code logs are streamed too (Claude-only real run: peak memory 377 MB to 199 MB, CPU 3.7 s to 3.2 s; every section of the output identical except "unused skills", which now also sees symlinked skill folders: 1,515 to 1,517). walk() follows symlinks once each, so loops and broken links are safe. An empty CODEX_HOME counts as unset. CLI: the privacy line prints only after the input is valid; `--demo --redact` hides the prompt; `--demo` says that `--agent` and `--year all` don't change the sample; unknown options get a short message and exit 2.
- **Still open:** .zst files are still decompressed whole per file (as a buffer now, so the 512 MiB string limit is gone, but one huge file still sits in memory); Gemini prompts in logs.json; Antigravity, Pi, Zed and Copilot formats not verified.
- **Tests:** 46 pass (was 36).

## Verified

- **Tests:** `bun test` at the repo root passes all 36 tests (core 26, CLI 9, web 1). Fixtures are synthetic.
- **Typecheck and lint:** `bun run typecheck` and `bun run lint` pass at the root and in `apps/web`. Biome still reports advisory notices. Root `overrides` pins `@types/node` to ^22 so the CLI and the web app load one copy.
- **CLI on fixtures:** with `AGENTWRAPPED_HOME` set to the synthetic home from `packages/cli/test/fixture.ts`, `node packages/cli/dist/cli.js --year all` prints $3.29, 42 turns, 2 sessions. `--demo` prints the $1,707 demo year.
- **CLI on this Mac's real logs:** runs. Only totals were reported.
  - Claude Code + Codex: $6,359, 119,540 turns, 497 sessions, 21.5B tokens.
  - Takes about 49 s and 1.4 GB RSS, mostly from Codex rollouts.
- **npx:** `npm pack` followed by `npx ./agent-wrapped-0.1.0.tgz --version` and `--demo` works.
- **`watch --once` on real logs:** shows the model, context size, cache TTL, warm or cold, and the next-message cost.
- **`--open` HTML card:** renders in a browser with no network requests (CSP `default-src 'none'`). Both PNG exports produce blobs of the right size.
- **Web app:** `bun run build` (vite build + tsc) passes, and `bun run preview` serves `/` and `/card` on workerd locally.
- **Workers:** `WRANGLER_SEND_METRICS=false bun run check:worker` in `apps/web` completed the dry run. The bundle was 335.79 KiB gzip.
- **Web, checked in the browser:**
  - The landing page lists the supported local log formats and Cursor’s limits directly, replacing the private documentation link.
  - Light theme was reviewed on the landing page and populated card at 1280px. `bun run contrast` passes in both themes. Screenshots are in `out/release-qa/`.
  - A synthetic JSON file from disk rendered a card through the browser’s drop handler using simulated `dragover` and `drop` events. A native Finder drag still needs a separate check.
  - `/card` error state works for invalid JSON and for valid JSON with the wrong shape.
  - Demo export downloads `agentwrapped-2026-1080x1350.png` (1080×1350) and `agentwrapped-2026-1200x630.png` (1200×630), checked by decoding the blobs.
  - Portrait/landscape tabs sync to the URL.
  - Keyboard focus is visible.
- **Screenshots in `screenshots/`:** taken from the running app with synthetic data at 1440 and 390, using headless Chromium with reduced motion.
  - landing-1440 (+ full)
  - landing-390 (+ full)
  - card-empty-1440 and card-empty-390
  - card-demo-1440, card-demo-landscape-1440 and card-demo-390

## Review round (2026-12-08)

QW Crítico (QA, report in `../qa/agentwrapped.md`) and QW Diseño (design review) reviewed the web app, the card and the CLI. Fixed and checked:

- Paste box: capped at 16rem with its own scroll; the 5 MB guard now covers pasted text; paste errors scroll into view and set `aria-invalid` and `aria-describedby`. Checked in the browser: a partial report and a 6.3 MB paste both show the error, textarea stays 256px.
- `validateReport` rejects partial reports (missing sessions, active days, busiest, streak, agents, models, longest session) instead of drawing NaN. New test with the QA payload.
- `apps/web` contrast test expected the wrong preset; fixed.
- `/card` at 320px: tabs show "Portrait" / "Landscape" only below `sm`; no horizontal overflow in a 320px screenshot.
- Nav keeps its active state with search params; "Use another file" clears `?size`.
- CLI: a missing option value and `--agent ""` exit 2 with a usage error. `--open` buttons say which size they download.
- Hero motion 300 ms (was 500).
- Card redesign per QW Diseño: text floor 26px portrait and 22px landscape; one row of three facts (busiest hour, streak, top model) instead of a 2×2 grid; sans labels in sentence case, mono only for the command; dollars in sans 800 with tabular numbers; hanging quote mark; a number and the next word never split across lines. Rendered at 1080×1350 and 1200×630 with the longest demo roast line, no overflow.
- Accent removed from "itemized." and from cut-list dollars; landing dollars use `usd()`.

Deferred (small, not blocking):

- `--demo` ignores `--redact`, `--agent` and `--year all`.
- The privacy banner prints before usage errors.
- `/card?demo=true` shows the empty state for a frame before hydrating.
- `--open` HTML: no feedback after download, object URL not revoked.
- Landing spacing and layout polish from the design review (section padding, hero column order on 390, one cut-list layout, Web Share button).

## Implemented, not verified

- Windows and Linux paths (`%APPDATA%`, XDG) are coded but untested.
- No screenshot of the error and loading states. The error state was checked in the browser only.
- Mobile light theme was not visually reviewed in this follow-up.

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
2. **Codex parse cost.** Streaming is in (see sprint notes). The sessions folder is now 3 GB, not 383 MB.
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

## Story mode (feature/wrapped-ui, PR #4)

Updated 2026-12-08 14:10 by QW Diseño. Branch from `feature/web`, PR #4 into it, not merged.

- **Built:** `/story` and `/story?demo=true`. 26 slides in 8 chapters (Opening, Volume, Agents, Time, Words, Money, Roast, Wrap). Tap (left third back), swipe, arrow keys, Space to pause, progress bars, per-chapter colour themes with moving flat shapes. `?at=N` opens slide N paused (for reviews).
- **Scenes:** first session, tease then reveal, a number that climbs in 3 stages with a changing reaction label, countdowns #5 to #1 (models, cut list), a card pack that opens into flip cards, an hour scrubber, biggest month, top prompt, repos and languages, roasts, sign-off, hub with the share card (portrait or landscape), Download PNG and Replay. Header and footer are hidden on `/story`.
- **Card:** `packages/core/src/card.ts` fixes the number overlap and shows one "Biggest cut" line.
- **Reduced motion:** no auto-advance, no animation, the climbing number shows its last stage, cards flip without rotation.
- **Checked:** screenshots of all 26 slides at 390 wide and several at 1280, demo data; the pack opens and flips; `/card?demo=true` still answers 200. `tsc` and Biome pass on the changed files; core tests 26 pass.
- **Demo only until the engine has the field:** first session (date, time, agent, first prompt), turns per month plus the biggest session in the biggest month, repo count, top repo share, languages by turns. Real reports skip these scenes.
- **Not verified:** PNG download clicked from the story hub (same component as `/card`), reduced motion in a browser, a real phone, 60 fps on a phone.
- **Left:** card pack stat formats are mixed (12.1k next to 5,925); the hub's card frame is wider than the card on phones; no Web Share button yet.

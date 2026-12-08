# Landing page direction: wrapped.agenticengineering.agency

The page has one job: get someone to run the command in under 10 seconds, and make them want to before they do. The cards sell it, so lead with them.

## Above the fold

- **Eyebrow:** "Agent Wrapped 2026" in muted text, with the year in raspberry.
- **Headline:** "Your year with coding agents, wrapped." Set it in Bricolage Grotesque 800 at 75% width, clamp(3rem, 8vw, 7rem), tight leading, ink on the product dark.
- **Sub:** "Turns, tokens, what it would have cost at API prices, and what to cut. Read from your local logs. Nothing leaves your machine."
- **Command block:**
  - Show `npx agent-wrapped` in Geist Mono on a raised panel, with a Copy button that confirms "Copied".
  - Under it, in small muted text: "Needs Node 22. Works offline. No API key."
- **To the right on desktop, under the copy on mobile:** a fan of three sample story cards (Night Shift, Conductor, Early Commit), slightly rotated (-6°, 0°, 5°) and overlapping.
  - On hover or focus, the hovered card lifts.
  - With reduced motion, show them flat in a row.

## Below

1. **"Which one are you?":** the eight archetypes as small square cards in a horizontal scroller. Each has its theme colour, its name and its rule in one line, for example "30% of your turns after 10 pm". This is the shareable hook. People run the command to find out.
2. **"What it reads":**
   - The agent names as text chips: Claude Code, Codex, Cursor, Gemini CLI, OpenCode, Grok CLI, pi, oh-my-pi.
   - One line each on where the logs live. Link to docs/LOG_FORMATS.md.
3. **"Nothing leaves your machine":**
   - Three short facts: no network calls, no telemetry, no account.
   - A link to the source.
4. **"The cut list":** one wide sample card, then the three biggest cut-list lines from the demo, with dollar figures.
5. **Footer:** the command again, the GitHub link, the license, and "Prices from LiteLLM, snapshot {date}".

## Rules

- Use demo data only. Every sample card is rendered from `design/cards/render.ts`, which is synthetic. Never show real project names, paths or prompts.
- Serve the sample cards as PNG with alt text: the card's aria-label (archetype, line, cost, peak hour).
- The page uses one accent, raspberry. The sample cards bring the other colours. Keep the page itself dark and quiet so the cards pop.
- Social share image: `samples/wide-night-shift.png`, re-rendered as 1200x630 for og:image when the page is built.
- Use real keyboard focus, AA contrast, and reduced motion everywhere.
- The existing `apps/web` landing (TanStack Start) is the place to build this. Its /story and /card routes already use the same type.

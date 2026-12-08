# Share cards

There are three sizes, seven colour themes and eight archetypes. Each card shows one person's year as an image worth posting.

| Size | px | Where it goes |
|---|---|---|
| story | 1080x1920 | Instagram and WhatsApp stories, TikTok |
| wide | 1200x675 | X and LinkedIn posts |
| square | 1080x1080 | Instagram feed, Slack, Discord |

## Files

- `share-card.ts`: `renderShareCard(report, { size, fontCss, run })` returns a self-contained SVG string. It is pure string work, with no DOM and no network.
- `personas.ts`: `pickPersona(report)`, `signals(report)` and `THEMES`.
- `fonts.ts`: `cardFontCss()` returns @font-face rules with the woff2 inlined, for rendering to PNG.
- `render.ts`: renders the samples with synthetic data to `samples/` as SVG, HTML and PNG. Run it with `bun design/cards/render.ts`.
- `samples/`: 7 story PNGs (one per theme), 3 wide and 3 square, plus `_sheet.png`, which shows them all.

## What each card shows

All sizes show:
- "Agent Wrapped {year}", with the year in the theme's pop colour.
- The agents used, or "N agents" when there are 3 or more.
- The archetype: "The" as a pop-coloured kicker, then the name in Bricolage Grotesque 800 at 75% width (the condensed cut), one word per line.
- The persona line: one dry sentence.
- **The clock.** This is the signature graphic. It has 24 spokes, with midnight at the top and the hours running clockwise. Each spoke's length is that hour's turns. The busiest hour is drawn in the pop colour, and the peak hour is written in the centre. Everyone's clock has a different shape, so no two cards look alike.
- "Your tokens, at API prices", then the dollar figure in the condensed cut.
- A tilted pill badge in the pop colour:
  - With a plan and a ratio of 1.5 or more: "{ratio}× what you paid".
  - With a ratio of 1 or more: "Plan paid for itself".
  - Otherwise: "Paid $X flat".
  - With no plan: "{tokens} tokens".

Per size:
- **story** adds a stats row (Turns, Top model, Streak) and a footer with the run command in a pill and "Made offline".
- **wide** puts the text on the left and the clock on the right, with the run command bottom right.
- **square** puts the archetype on top, the number and badge bottom left, the clock bottom right, and the command pill.

Never show:
- Project names, paths or prompt text. The top prompt stays in the terminal and the web story only.
- Anything that has no field in the report.

## Archetypes

`pickPersona` takes the first rule that matches, rarest first.

| Archetype | Rule | Theme |
|---|---|---|
| The Conductor | automated turns 35% or more | fleet (cobalt and yellow) |
| The Arbitrageur | API-price cost 5× or more of the plan paid | overclock (raspberry field) |
| The Night Shift | 30% or more of turns from 10 pm to 4 am, or peak hour 10 pm to 3 am | nocturne (ink violet and lime) |
| The Early Commit | 22% or more of turns from 5 am to 9 am, or peak hour 5 am to 8 am | daybreak (cream and burnt orange) |
| The Polyglot | 3 or more agents with turns | fleet |
| The Marathoner | longest session 6h or more | trail (deep green and orange) |
| The Weekend Shipper | 30% or more of turns on Saturday and Sunday | sunday (sunflower and violet) |
| The Steady Hand | everything else | studio (product dark and raspberry) |

The ratio is `totals.cost / plan.paid`, computed in `signals()`, so the picker does not depend on `plan.ratio`.

## Colour

Each theme has six roles: bg, ink, muted, pop, onPop and shape. The contrast checks:
- ink on bg is 5.7:1 or better (overclock is the lowest; all its ink text is 34px or larger).
- muted on bg is 4.6:1 or better.
- onPop on pop is 4.9:1 or better.
- pop on bg is 3.2:1 or better. Pop is used only for large text and marks.

`shape` is decorative, at 1.3 to 1.8:1. The clock is never the only place a value appears, because the peak hour is printed in its centre.

The product UI keeps its one accent, raspberry. The cards are the exception on purpose: each archetype is its own colour, so a feed full of cards is varied and recognisable. The studio theme is the product colour.

## Type

- Bricolage Grotesque, a variable font with weight 200 to 800 and width 75 to 100%. Use the Fontsource "standard" file, `bricolage-grotesque-latin-standard-normal.woff2`, because the wght-only file has no width axis and the condensed cut would fall back to the normal width.
- Geist Mono, for the run command only.
- Both are SIL OFL 1.1 and free for commercial use. They are bundled, with no network.
- Numbers use the condensed 800 cut with tabular figures.

## Rendering to PNG, offline

- The SVG renders correctly in Chromium, including inside the CLI's `--open` HTML page. That page can draw it to a canvas and offer "Download PNG" with no network, as the web card already does.
- The samples were made with a local headless Chromium. See `render.ts`.
- If the CLI writes PNGs directly, resvg (MPL-2.0) can render the SVG. Load the two font files into its font database rather than relying on `@font-face`, because resvg ignores CSS fonts. Check `font-stretch` support before relying on it. If it isn't supported, ship a static condensed instance.

## For the CLI (QW Wrapped)

1. Copy `share-card.ts` and `personas.ts` into `packages/core/src/` and fix the three relative imports.
2. Export `renderShareCard`, `SHARE_SIZES`, `pickPersona` and `THEMES`.
3. In `scripts/gen-fonts.ts`, switch Bricolage to the standard file and declare `font-stretch:75% 100%`. Also rename the families to 'Bricolage Grotesque' and 'Geist Mono', or keep the old names and change the two constants at the top of `share-card.ts`.
4. `RUN` in `core/src/name.ts` still says `bunx agent-wrapped`. The samples print `npx agent-wrapped` to match the npm release, so change RUN when the package name is final.
5. Add `--card story|wide|square|all`, writing `agent-wrapped-{year}-{size}.png`.

## Not done yet

- No animated variant (GIF or MP4). Static PNG first.
- Per-agent logos were left out on purpose: agent names are text. If logos are added later, use svgl.app files only to name the agent, and check each brand's usage terms first.
- The ratio rule assumes `plan.paid` covers the same months as the report.

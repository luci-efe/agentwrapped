# Terminal look: the Ink slides

The terminal version of the year in review. The share cards (design/cards/SPEC.md) are the payoff. The terminal stays calm and dark, using the product raspberry, until the archetype slide. That slide switches to the persona's colour, so the reveal matches the PNG the person is about to post.

Code: `design/terminal/theme.ts` holds the palette, the gradient helper, a three-row number face and the timings. It has no dependencies.

## Palette

| Role | Truecolor | 256 | Use |
|---|---|---|---|
| accent | #ff5c82 | 204 | Progress, the one highlighted value per slide, bar fill |
| warm | #ffb347 | 215 | Second gradient stop only |
| ink | #f7f0f0 | 255 | Prefer the terminal's default foreground |
| muted | #b3a7a9 | 249 | Labels, units, fine print |
| dim | #5c5054 | 240 | Empty bar cells, rules, the hint line |
| good | #5ec98c | 78 | The "→" in the cut list only |
| persona pop | per theme | n/a | The archetype slide and the closing line only |

- Never set a background colour, because terminal themes vary.
- Honour NO_COLOR, FORCE_COLOR and non-TTY output. Without colour, emphasis is bold and plain text.
- On terminals without truecolor (COLORTERM is not truecolor or 24bit), fall back to the 256 column.

## Gradient

- Use one per slide at most, on the title line or the big number. Go accent to warm, per character, with `gradient()`.
- Never put a gradient on body copy. Never use rainbow.

## Type and boxes

- Big numbers use `big()`: three rows of half blocks, our own glyphs. Don't use figlet or cfonts, because cfonts is GPL-3.0. The number face covers digits, $ , . k M B % × and h. Keep big strings to 7 characters or fewer.
- Slide frame:
  - Use Ink `<Box borderStyle="round" borderColor="#5c5054" paddingX={3} paddingY={1}>`.
  - Make it 64 columns wide, or the terminal width minus 4 when that is narrower.
  - Centre it vertically when the terminal has 24 or more rows.
- The top line holds the chapter label in muted lowercase, left, and the slide counter `07/14` in dim, right.
- The bottom line is a dim hint: `space next · ← back · q quit`. Hide it after the third slide.
- Draw bars with `█` for filled cells and `░` in dim for empty ones. Draw the clock row with `▁▂▃▄▅▆▇█`, 24 cells, with the peak cell in accent.

## Pacing

These are in `PACE`, in milliseconds.
- **Slide auto-advance:** 2600. Any key moves on at once. The archetype slide and the last slide never auto-advance.
- **Line enter:** 180. Step the colour from dim to full in 4 frames, with a 90 stagger between lines.
- **Count-up for big numbers:** 700, ease-out, 30 fps.
- **Bars:** 500, growing left to right.
- **Before the archetype:** a 1200 hold on an empty frame with only `...` blinking in dim.

Turn all animation off, and print the static summary that `renderTerminal` already gives, when any of these is true:
- `--no-anim` is set.
- CI is set.
- Output is not a TTY.
- The terminal is under 60 columns.

## Slides and one-line copy

Each slide shows one big thing and one line. In the copy below, `{}` marks a value from the report.

| # | Chapter | Big thing | Line |
|---|---|---|---|
| 1 | intro | `Agent Wrapped 2026`, in the gradient | Reading your logs. Nothing leaves this machine. Agents tick in as they are found: `✓ Claude Code  ✓ Codex  · Cursor not found` |
| 2 | volume | `big(compact(turns))` | turns with your agents this year. That's a lot of "continue". |
| 3 | volume | `big(compact(tokens))` | tokens. Most of them were the same context, read again. |
| 4 | agents | split bar per agent | {Top agent} did {pct}% of the talking. |
| 5 | agents | `big(pct automated)` | of turns ran without you. Your agents kept their own hours. Skip this slide when automated is under 5%. |
| 6 | models | top 5 model bars | {Model} was your go-to. {n} turns. |
| 7 | time | 24-cell clock row | Peak hour: {4 PM}. {Weekday}s were the busiest. |
| 8 | time | `big("7.5h")` | in one sitting, on {Mar 17}. The agent never asked for a break. |
| 9 | time | `big(streak)` | days in a row, {Jun 29} to {Jul 18}. |
| 10 | words | the top prompt in quotes | You typed it {1,178} times. At some point that's a prayer. |
| 11 | money | `big(usd(cost))` | at API prices. You paid {$1,100} flat: {3.6}× back. Without a plan: drop the second sentence. |
| 12 | money | cut list, top 3, dollars in accent | Here is what to cut. → one action each, in good. |
| 13 | reveal | `The` in muted, then the name in persona pop, bold | {persona line} |
| 14 | outro | the card path | Saved ./agent-wrapped-2026-story.png (and wide, square). Post it. Then tell a friend: `npx agent-wrapped` |

## Voice

- Dry, specific and short. Tease the habit, never the person.
- Use numbers over adjectives. Use no exclamation marks and no emoji.
- One sentence per line. When a line needs a second sentence, the second is the joke.
- Write sentence case everywhere, except the title line.

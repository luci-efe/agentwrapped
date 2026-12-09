# Archetypes v2: palettes, copy and modifiers

Design spec for the share-card archetype rebalance. Fernando approved it on 2026-12-08.

Scope:
- This file covers what each archetype looks like and says.
- The scoring engine in `packages/core/src/share-card.ts` is QW Wrapped's. Section 1 only restates the scores this design assumes, so the two stay in step.

Goal: two people should rarely get the same card. Three things make each card more personal:
- a winner picked by score,
- a second archetype shown as a modifier,
- a rare stamp,
- and copy that quotes the person's own numbers.

---

## 1. Archetypes and scores (reference for the engine)

Each archetype gets a score of signal ÷ threshold:
- A score of 1.0 means the person just qualifies.
- Scores are capped at 3.0, so a 40× plan ratio can't drown everything else.
- The highest score wins. Ties go to the earlier row in this table.
- When no score reaches 1.0, the result is The Steady Hand.

| # | id | Name | Signal (from `WrappedReport`) | Qualifies at | Score |
|---|---|---|---|---|---|
| 1 | conductor | The Conductor | `automated.turns / totals.turns`, 0 with `humansOnly` | 0.35 | share / 0.35 |
| 2 | arbitrageur | The Arbitrageur | `totals.cost / plan.paid` (needs a plan) | 5 | ratio / 5 |
| 3 | night-shift | The Night Shift | share of `hours` 22 to 3 | 0.30, or peak hour 22 to 3 | max(share / 0.30, 1.0 if peak 22 to 3) |
| 4 | early-commit | The Early Commit | share of `hours` 5 to 8 | 0.22, or peak hour 5 to 8 | max(share / 0.22, 1.0 if peak 5 to 8) |
| 5 | sprinter | The Sprinter | `max(months.turns) / sum(months.turns)`; needs 4 or more months with turns | 0.25 | share / 0.25 |
| 6 | regular | The Regular | `streak.days` | 30 | days / 30 |
| 7 | polyglot | The Polyglot | effective agents = 1 / Σ(share²) over agents with turns; needs 3 agents at 10% or more each | 2.5 | effective / 2.5 |
| 8 | marathoner | The Marathoner | `longestSession.activeHours` | 6 | hours / 6 |
| 9 | juggler | The Juggler | `repos.count` | 8 | count / 8 |
| 10 | weekend | The Weekend Shipper | (Sat + Sun) / week, from `weekdays` | 0.30 | share / 0.30 |
| 11 | loyalist | The Loyalist | top agent's share of turns; needs 200 or more turns | 0.90 | share / 0.90 (tops out near 1.11) |
| 12 | steady | The Steady Hand | none | fallback | n/a |

Why these numbers:
- The Polyglot used to fire on one turn in each of three tools. Effective agents counts how much each tool is used, so a tool tried once barely moves it. Three tools at 40/33/27 give about 2.9; three at 90/5/5 give about 1.2.
- The Loyalist can score at most about 1.11, so it only wins when nothing else stands out. It catches single-tool users who used to fall through to The Steady Hand.
- The Sprinter needs four active months. Without that guard, anyone who started in November would win it.
- Spread target: before launch, run the picker over the synthetic profiles and the testers' reports. No archetype should take more than about 25% of results. Thresholds are first guesses, to be tuned against that run.

---

## 2. Palettes: 12 themes, none shared

Every theme has the same six roles as `ShareTheme` today: `bg`, `ink`, `muted`, `pop`, `onPop` and `shape`. The Polyglot adds one optional field, `ring`.

Six themes are light and six are dark, and the hues spread around the wheel, so a feed of cards looks varied even as thumbnails.
- **Light:** daybreak cream, sunday yellow, almanac mint, switchyard sky, overclock pink, redline orange-red.
- **Dark:** nocturne violet-black, studio near-black, trail forest, vow espresso, prism teal, fleet cobalt.

```ts
export type ShareThemeId =
  | "fleet" | "overclock" | "nocturne" | "daybreak" | "sprint" | "almanac"
  | "prism" | "trail" | "switchyard" | "sunday" | "vow" | "studio";

export interface ShareTheme {
  bg: string; ink: string; muted: string; pop: string; onPop: string; shape: string;
  /** Polyglot only: the top three agents' tones for the share ring around the dial. */
  ring?: [string, string, string];
}

export const SHARE_THEMES: Record<ShareThemeId, ShareTheme> = {
  // Unchanged from the shipped values.
  fleet:      { bg: "#1634e8", ink: "#ffffff", muted: "#cdd4ff", pop: "#ffd43b", onPop: "#101a66", shape: "#0e25b3" }, // Conductor
  overclock:  { bg: "#ff6b8f", ink: "#1a0710", muted: "#3d0a1b", pop: "#3a0ca3", onPop: "#ffffff", shape: "#ff86a5" }, // Arbitrageur
  nocturne:   { bg: "#120f2e", ink: "#f4f1ff", muted: "#aba5d8", pop: "#c8ff3d", onPop: "#120f2e", shape: "#3a3194" }, // Night Shift
  daybreak:   { bg: "#ffefd9", ink: "#23140a", muted: "#6b5243", pop: "#c93508", onPop: "#ffffff", shape: "#f6c49a" }, // Early Commit
  trail:      { bg: "#0c3a2d", ink: "#ebfff5", muted: "#9fcab7", pop: "#ff8a3d", onPop: "#0c3a2d", shape: "#144f3d" }, // Marathoner
  sunday:     { bg: "#ffd84d", ink: "#1b1400", muted: "#5a4700", pop: "#6a1fff", onPop: "#ffffff", shape: "#f2b600" }, // Weekend Shipper
  studio:     { bg: "#161214", ink: "#f7f0f0", muted: "#b3a7a9", pop: "#ff5c82", onPop: "#161214", shape: "#3d2f34" }, // Steady Hand
  // New.
  prism:      { bg: "#0a5560", ink: "#f0fffd", muted: "#a6dcd8", pop: "#ffcf4a", onPop: "#0a3a40", shape: "#0f6e7a",
                ring: ["#ff8fb8", "#9ff0e6", "#c9b6ff"] },                                                            // Polyglot
  almanac:    { bg: "#d3f4de", ink: "#06210f", muted: "#2c5a3c", pop: "#d0241a", onPop: "#ffffff", shape: "#aee6c2" }, // Regular
  sprint:     { bg: "#ff5a1f", ink: "#100200", muted: "#3a1000", pop: "#14147a", onPop: "#ffffff", shape: "#ff7a47" }, // Sprinter
  switchyard: { bg: "#bfe7ff", ink: "#031a2c", muted: "#1f4866", pop: "#c2186b", onPop: "#ffffff", shape: "#94d3f7" }, // Juggler
  vow:        { bg: "#5a3315", ink: "#fff6e8", muted: "#e8cfae", pop: "#ffc53d", onPop: "#3a1f0a", shape: "#74461f" }, // Loyalist
};
```

### Contrast (WCAG 2.x, measured)

| Theme | Archetype | ink/bg | muted/bg | onPop/pop | pop/bg | shape/bg |
|---|---|---|---|---|---|---|
| fleet | Conductor | 7.8 | 5.4 | 10.8 | 5.5 | 1.39 |
| overclock | Arbitrageur | 7.2 | 6.2 | 11.9 | 4.4 | 1.19 |
| nocturne | Night Shift | 16.6 | 8.0 | 15.7 | 15.7 | 1.81 |
| daybreak | Early Commit | 15.8 | 6.4 | 5.3 | 4.7 | 1.40 |
| trail | Marathoner | 12.2 | 7.0 | 5.4 | 5.4 | 1.34 |
| sunday | Weekend Shipper | 13.2 | 6.5 | 6.5 | 4.7 | 1.32 |
| studio | Steady Hand | 16.5 | 8.0 | 6.3 | 6.3 | 1.46 |
| **prism** | Polyglot | 8.2 | 5.6 | 8.4 | 5.8 | 1.42 |
| **almanac** | Regular | 14.4 | 6.7 | 5.3 | 4.5 | 1.19 |
| **sprint** | Sprinter | 6.5 | 5.4 | 14.9 | 4.8 | 1.21 |
| **switchyard** | Juggler | 13.5 | 7.4 | 5.8 | 4.4 | 1.25 |
| **vow** | Loyalist | 10.2 | 7.3 | 9.6 | 6.9 | 1.37 |

The prism ring tones (pink, mint, lilac) on bg measure 4.0, 6.5 and 4.7, all above the 3:1 needed for graphics. None of them is the pop yellow, so the ring never competes with the busiest spoke.

Floors:
- ink 6.5 or better (sprint is the lowest; every ink string is 28px or larger),
- muted 4.5 or better,
- onPop 4.5 or better,
- pop 3.0 or better (pop is used for large text and marks only).
- `shape` is decorative.

### Character of each new theme

- **prism (Polyglot):** a teal field.
  - The dial keeps its spokes in `shape` and `pop`, as every theme does.
  - It adds a **share ring**: a thin ring just outside the dial, split into arcs by the top three agents' turn shares, coloured `ring[0..2]`, with the rest in `shape`.
  - The report has no per-hour split by agent, so the spokes stay a single colour. The ring is the true picture of the split.
  - Ring geometry: radius `dial.r + 16`, stroke 10 (story), 8 (wide, square). Arcs run clockwise from 12 o'clock, with a 3° gap between arcs and round caps.
  - The agent names and percentages go in the aria-label. Copy variant 1 prints them too.
- **almanac (Regular):** a mint wall-calendar page with red pop, like the circle you draw on a date. The busiest spoke and the stamp are red.
- **sprint (Sprinter):** a hot orange-red field with a deep navy pop. It is the loudest light card on purpose: one month burned bright.
- **switchyard (Juggler):** a pale sky field with magenta pop. Cool and busy, like a departures board.
- **vow (Loyalist):** an espresso-leather field with gold pop, like a loyalty card. It is warm and mid-dark, so it doesn't read as another black card next to studio and nocturne.

---

## 3. Copy: 2 or 3 stat-driven lines per archetype

Rules:
- The voice stays as before: dry, specific and short. Tease the habit, never the person. No exclamation marks, no emoji.
- `{…}` marks a report value, formatted with the card's existing helpers (`shareDollars`, `shareCount`, `formatRatio`, `hoursValue`, `shareDate`).
- Percentages are whole numbers. Hours read "1 am" and "4 pm". Months use their full name. Weekdays are plural ("Sundays").
- A variant is **eligible** only when every value in it exists and passes `ok()`.
  - Variants marked *year* need `r.year`. In all-time mode use the line given after "all-time:".
- **Length:** every line, with real values, must stay at 84 characters or fewer, so it fits two story lines at 42px.

### Picking a line deterministically

```ts
const seed = fnv1a32(`${persona.id}:${r.totals.turns}:${r.totals.sessions}:${r.streak.days}`);
const eligible = variants.filter(available);
const line = eligible[seed % eligible.length];
```

- The same report always gives the same line, and two people with the same archetype usually get different lines.
- If the picked line doesn't fit the card, try the other eligible lines, shortest first. After those, try the roast lines, as now. As the last resort, use variant 1.
- **Sentence order changes:** the persona line now goes first on cards, ahead of the roast. It pairs with the name, and it is now personal. Roast lines stay in the terminal and web story, and serve as the card fallback.

### Lines

**The Conductor** (fleet)
1. You didn't write code this year. You ran a fleet. *(all-time: "You didn't write code. You ran a fleet.")*
2. {pct}% of your turns ran while you weren't typing. Middle management suits you.
3. {sessions} sessions started by scripts, not you. You just signed off on them.

**The Arbitrageur** (overclock)
1. Your plan paid for itself {ratio} times over. The house noticed.
2. {cost} at list price, on a {planLabel} plan. Somebody in finance just flinched.
3. {ratio}× back on a flat fee. Best trade you made all year. *(all-time: "…Best trade you ever made.")*

**The Night Shift** (nocturne)
1. Your best ideas showed up after 10 pm. So did your agents.
2. {pct}% of your turns came after 10 pm. The agents don't sleep either.
3. Peak hour: {1 am}. Your agents know your bedtime better than you do.

**The Early Commit** (daybreak)
1. Shipping before the coffee kicked in.
2. {pct}% of your turns landed before 9 am. Standup was a formality.
3. Peak hour: {7 am}. The inbox could wait. The diff could not.

**The Sprinter** (sprint) *(year)*
1. {pct}% of your year happened in {March}. Something was due.
2. {March} alone: {turns} turns. Deadline or obsession, unclear.
3. {March} was {pct}% of the year. The other months were warm-up.

**The Regular** (almanac)
1. {days} days in a row. The streak had a streak.
2. {days} straight days, {Jun 29} to {Jul 28}. Didn't miss one.
3. {activeDays} active days. Showing up was the whole trick.

**The Polyglot** (prism)
1. {A} {a}%, {B} {b}%, {C} {c}%. No favourites, officially.
2. {n} agents, one keyboard. None of them know about the others.
3. You split the work across {n} agents. Each one thinks it's the main one.

Here {A}, {B} and {C} are the top three agents by turns, using `AGENT_LABEL`. Variant 1 must fit in 84 characters, otherwise it isn't eligible.

**The Marathoner** (trail)
1. {h} hours in one sitting. The agent never asked for a break.
2. {h} hours straight on {Mar 17}. Nobody stood up.
3. Longest session: {h} hours. Hydration not logged.

**The Juggler** (switchyard)
1. {n} projects. All of them almost done.
2. {n} projects, and the busiest one got only {top}% of you.
3. {n} repos in rotation. Context switching is a sport.

`{top}` is `repos.topShare` as a percent. Variant 2 is eligible only when `topShare` is under 0.5. Project names never appear.

**The Weekend Shipper** (sunday)
1. Weekdays were for meetings. Saturdays were for shipping.
2. {pct}% of your turns landed on Saturday and Sunday. Rest is a rumour.
3. Busiest day: {Sundays}. The weekend had a backlog.

Variant 3 is eligible only when `busiest.weekday` is 5 or 6.

**The Loyalist** (vow)
1. {pct}% {Agent}. You found the one.
2. {Agent} for {pct}% of your turns. The others never stood a chance.
3. One agent, {turns} turns. Commitment issues: none.

**The Steady Hand** (studio)
1. Same terminal, same hours, all year. Quietly relentless. *(all-time: "Same terminal, same hours. Quietly relentless.")*
2. {activeDays} active days. No spikes, no drama, just merges.
3. Peak hour: {3 pm}. Like a metronome with commit rights.

---

## 4. Modifiers: two tiers on top of the archetype

Each card can carry up to two extras. Neither one repeats the primary archetype.

| Tier | What | Source | Shows on | Look |
|---|---|---|---|---|
| **Side** | The runner-up archetype, renamed as a modifier | The scores from section 1 | Every size | Text in `pop`, prefixed "+ " |
| **Stamp** | One rare badge from signals no archetype uses | Section 4.2 | Every size | A tilted rectangle: `ink` fill, `bg` text, uppercase |

Combinations: 12 primaries × 9 possible sides × 5 stamps, plus "none" in each tier, gives several hundred distinct label sets before the dial and the numbers vary anything.

### 4.1 Side

The side is the second-highest score, when it is 1.0 or more. It follows these rules:
- **The Steady Hand and The Loyalist are never a side.** One is the fallback. The other would turn up on most single-tool cards and become wallpaper.
- **The Arbitrageur is never a side** either: the plan badge already shows the ratio.

| Archetype | Side label |
|---|---|
| conductor | + Bot Wrangler |
| night-shift | + After Hours |
| early-commit | + First Light |
| sprinter | + Crunch Mode |
| regular | + Streak Keeper |
| polyglot | + Multi-Harness |
| marathoner | + Long Haul |
| juggler | + Repo Hopper |
| weekend | + Weekend Crew |

**Named combos.** These pairs replace the side label with a joke that only exists together. Order doesn't matter.

| Primary and runner-up | Side label |
|---|---|
| night-shift + early-commit | + Never Logged Off |
| marathoner + night-shift | + 3 am Epic |
| regular + weekend | + No Days Off |
| conductor + polyglot | + Agent Orchestra |

### 4.2 Stamp

Use the first match in this order (rarest first). If nothing matches, show no stamp.

| Stamp | Trigger | Text (max 16 chars) |
|---|---|---|
| Big Day | `busiest.day.cost` is $50 or more and 8% or more of `totals.cost` | `{$412} IN A DAY` |
| Broken Record | `topPrompt.count` is 150 or more; never with `--redact` | `SAID IT {312}×` |
| Day One | `firstSession.date` falls on Jan 1 to 3 of `r.year` (year mode only) | `DAY ONE` |
| One-Model | `models[0].turnShare` is 0.85 or more, with 10 or more turns | `ONE-MODEL` |
| Cache Burner | `tokens.cacheRead / tokens.total` is 0.97 or more | `CACHE BURNER` |

- The prompt text never appears. Broken Record shows the count only.
- Thresholds are first guesses. Tune them so each stamp hits 15% of cards or fewer, and about half of all cards carry one.
- Cache Burner is the one to watch: cache-heavy agents may make it common, so raise it to 0.97 if it fires on more than a quarter of the test profiles.

### 4.3 Placement

Coordinates use the `LAYOUTS` table in `share-card.ts`.

**Story (1080x1920)**
- **Side:** its own line at `sentence.y` (578). Bricolage 700 at 100% width, 44px, `pop`. The sentence moves down one step (52) and gets 2 lines instead of 3, so its last baseline stays at 682.
- **Stamp:** to the right of the dial, centred at (848, 902) and rotated −8°.
  - Height 56, corner radius 8, padding 24.
  - Text in Bricolage 800 at 75% width, 28px, letter-spacing 0.04em.
  - Max width 256. If the text doesn't fit, drop the stamp.

**Wide (1200x675)**
- **Side:** goes in the kicker row. After "Agent Wrapped 2026" (muted, 28px), leave a 20px gap, then "+ After Hours" in `pop` at 700 weight, 28px. The sentence keeps 2 lines.
  - If the kicker row would pass 604px, drop the side from the row.
- **Stamp:** top right, centred at (1056, 72) and rotated −8°.
  - It overlaps the dial's top edge slightly, like a sticker.
  - Height 44, radius 6, text 24px (the wide floor), max width 220.

**Square (1080x1080)**
- **Side:** in the kicker row, as on wide, at 34px. It must fit within 904px.
- **Stamp:** above the dial's top right, centred at (880, 592) and rotated −8°.
  - Height 52, radius 8, text 28px, max width 240.
  - It must clear the sentence's last baseline (500) by at least 24px. If the sentence takes 2 lines and they collide, drop the stamp.

**On every size**
- The aria-label gets ", plus {side}" and ", stamped {stamp}" after the persona line.
- The plan badge (a pop pill, rotated about +4°) and the stamp (an ink rectangle at −8°) tilt opposite ways and use different fills, so they never read as the same thing.
- The side uses `pop` as text. Measured pop/bg contrast is 4.4 or better on all 12 themes, and the side is always 28px or larger at 700 weight, which counts as large text.

### 4.4 Terminal (Ink) reveal slide

- After the archetype name, show the side as a line in the persona `pop` colour: `+ After Hours`.
- Show the stamp as `[ DAY ONE ]` in bold, inverted (persona `bg` on `ink` in truecolor, plain bold without colour).
- Pacing: the name, then 400 ms, then the side, then 400 ms, then the stamp.

---

## 5. Done when

- [ ] All 12 themes are in `SHARE_THEMES`, and each one renders a story, wide and square card without overlap, checked by eye at 1:1.
- [ ] The prism share ring renders, and the ring tones are only used on the Polyglot card.
- [ ] Each archetype's 2 or 3 lines are in, the selection is deterministic (same report, same line), and every variant fits at real values.
- [ ] Sides and stamps follow 4.1 to 4.3, and the aria-label includes them.
- [ ] A spread check over the synthetic profiles shows no archetype above about 25% and no stamp above about 15%.
- [ ] The test profiles include Fernando's and the other tester's shape: three tools, daytime use. They no longer both land on The Polyglot.

Not yet verified:
- The contrast values above were computed with the WCAG formula, but the new themes have only been seen as swatches. No card has been rendered with them.
- The spread numbers have not been run.

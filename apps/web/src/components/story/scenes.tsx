import { hourLabel, usd, WEEKDAYS, type WrappedReport } from "@agentwrapped/core/browser"
import { type CSSProperties, type ReactNode, useEffect, useId, useState } from "react"
import { cn } from "@/lib/utils"
import type { StoryExtras } from "./extras"

export const AGENT_NAME: Record<string, string> = {
  claude: "Claude Code",
  codex: "Codex",
  cursor: "Cursor",
}

export function useReducedMotion() {
  const [reduced, setReduced] = useState(false)
  useEffect(() => {
    const m = window.matchMedia("(prefers-reduced-motion: reduce)")
    setReduced(m.matches)
    const on = () => setReduced(m.matches)
    m.addEventListener("change", on)
    return () => m.removeEventListener("change", on)
  }, [])
  return reduced
}

/** Counts from `from` to `to` with an ease-out curve. Reduced motion shows the final value. */
export function CountUp({
  to,
  from = 0,
  format,
  ms = 1400,
}: {
  to: number
  from?: number
  format: (n: number) => string
  ms?: number
}) {
  const reduced = useReducedMotion()
  const [v, setV] = useState(reduced ? to : from)
  useEffect(() => {
    if (reduced) {
      setV(to)
      return
    }
    let raf = 0
    const start = performance.now()
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / ms)
      setV(from + (to - from) * (1 - (1 - p) ** 4))
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [to, from, ms, reduced])
  return (
    <span className="tabular-nums">
      <span className="sr-only">{format(to)}</span>
      <span aria-hidden>{format(v)}</span>
    </span>
  )
}

export const int = (n: number) => Math.round(n).toLocaleString("en-US")
/** Whole dollars: the story rounds, the card and cut list keep their own precision. */
const dollars = (n: number) => `$${int(n)}`
export const compact = (n: number) =>
  n >= 1e9
    ? `${(n / 1e9).toFixed(1)}B`
    : n >= 1e6
      ? `${(n / 1e6).toFixed(1)}M`
      : n >= 1e4
        ? `${(n / 1e3).toFixed(1)}k`
        : int(n)
export const dateLabel = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  })
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const MONTHS_LONG = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
]

/* ---------- Scene building blocks ---------- */

/** A question on its own. The next slide answers it. */
function Tease({ kicker, children }: { kicker: string; children: ReactNode }) {
  return (
    <>
      <p className="story-kicker s-1">{kicker}</p>
      <h2 className="story-display s-2">{children}</h2>
    </>
  )
}

/** A giant numeral and one line under it. */
function Reveal({
  lead,
  value,
  format,
  unit,
  quip,
  xl,
}: {
  lead: string
  value: number
  format: (n: number) => string
  unit?: string
  quip?: ReactNode
  xl?: boolean
}) {
  return (
    <>
      <p className="story-lede s-1">{lead}</p>
      <p className={cn("story-number s-2", xl && "story-number-xl")}>
        <CountUp to={value} format={format} />
      </p>
      {unit ? <p className="story-headline s-3">{unit}</p> : null}
      {quip ? <p className="story-lede s-4">{quip}</p> : null}
    </>
  )
}

/**
 * One headline number that climbs in stages, with a reaction label that changes at each stage.
 * Reduced motion shows the last stage and lists the others as text.
 */
function Escalate({ stages }: { stages: { value: number; label: string; reaction: string }[] }) {
  const reduced = useReducedMotion()
  const [n, setN] = useState(reduced ? stages.length - 1 : 0)
  useEffect(() => {
    if (reduced) {
      setN(stages.length - 1)
      return
    }
    if (n >= stages.length - 1) return
    const t = setTimeout(() => setN((x) => x + 1), 2000)
    return () => clearTimeout(t)
  }, [n, reduced, stages.length])
  const s = stages[n]
  const prev = n > 0 ? stages[n - 1].value : 0
  return (
    <>
      <p className="story-lede s-1">This year, you and your agents traded</p>
      <p className="story-number story-number-xl s-2" aria-live="polite">
        <CountUp key={n} from={prev} to={s.value} format={compact} ms={1100} />
      </p>
      <p key={`l${n}`} className="story-headline story-swap">
        {s.label}
      </p>
      <p key={`r${n}`} className="story-reaction story-swap" data-stage={n}>
        {s.reaction}
      </p>
      <ol className="story-steps" aria-label="Stages">
        {stages.map((x, k) => (
          <li key={x.label} data-on={k <= n || undefined}>
            <span className="sr-only">
              {int(x.value)} {x.label}
            </span>
          </li>
        ))}
      </ol>
    </>
  )
}

/** Countdown from #5 to #1: the last one in is the biggest. */
function Countdown({
  title,
  items,
}: {
  title: ReactNode
  items: { label: ReactNode; value: ReactNode; note?: ReactNode }[]
}) {
  const n = items.length
  return (
    <>
      <h2 className="story-headline s-1">{title}</h2>
      <ol className="story-countdown">
        {[...items].reverse().map((it, k) => {
          const rank = n - k
          return (
            <li
              key={rank}
              data-top={rank === 1 || undefined}
              style={{ "--d": `${300 + k * 600}ms` } as CSSProperties}
            >
              <span className="story-rank">#{rank}</span>
              <span className="story-count-label">
                {it.label}
                {it.note ? <span className="story-count-note">{it.note}</span> : null}
              </span>
              <span className="story-count-value tabular-nums">{it.value}</span>
            </li>
          )
        })}
      </ol>
    </>
  )
}

type PackCard = { kicker: string; title: string; stat: string; line: string; hue: number }

/** A sealed pack that opens into cards; tap a card to flip it. Rows scroll sideways on phones. */
function Pack({ cards }: { cards: PackCard[] }) {
  const [open, setOpen] = useState(false)
  const [flipped, setFlipped] = useState<Set<number>>(new Set())
  const id = useId()
  const flip = (k: number) =>
    setFlipped((f) => {
      const next = new Set(f)
      next.has(k) ? next.delete(k) : next.add(k)
      return next
    })
  return (
    <>
      <p className="story-lede s-1">Your collection</p>
      <h2 className="story-headline s-2">
        {open ? `${cards.length} cards. Tap each one.` : "You earned a pack."}
      </h2>
      {open ? (
        <ul className="story-pack-row" data-no-nav aria-label="Cards" id={id}>
          {cards.map((c, k) => (
            <li key={c.title} style={{ "--d": `${k * 120}ms`, "--h": c.hue } as CSSProperties}>
              <button
                type="button"
                className="story-flip"
                aria-pressed={flipped.has(k)}
                onClick={() => flip(k)}
                aria-label={
                  flipped.has(k)
                    ? `${c.title}: ${c.stat}, ${c.line}`
                    : `Flip card ${k + 1}: ${c.kicker}`
                }
              >
                <span className="story-flip-inner">
                  <span className="story-flip-face story-flip-back" aria-hidden>
                    <span className="story-flip-mark">{k + 1}</span>
                    <span className="story-flip-kicker">{c.kicker}</span>
                  </span>
                  <span className="story-flip-face story-flip-front" aria-hidden>
                    <span className="story-flip-kicker">{c.kicker}</span>
                    <span className="story-flip-title">{c.title}</span>
                    <span className="story-flip-stat tabular-nums">{c.stat}</span>
                    <span className="story-flip-line">{c.line}</span>
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <button type="button" className="story-pack s-3" onClick={() => setOpen(true)} data-no-nav>
          <span className="story-pack-band" aria-hidden />
          <span className="story-pack-label">Open the pack</span>
          <span className="story-pack-count" aria-hidden>
            {cards.length} cards
          </span>
        </button>
      )}
    </>
  )
}

function hourQuip(h: number) {
  if (h <= 4) return "The 2 AM shift. Nobody else is reviewing this."
  if (h <= 8) return "Early. The agent did not need coffee."
  if (h <= 11) return "Morning push."
  if (h <= 13) return "Lunch happened at the keyboard."
  if (h <= 17) return "Peak hours. This is when the bills grow."
  if (h <= 21) return "Overtime, with company."
  return "One more prompt before bed."
}

/** Drag across the day: every hour's turns, with a line for each part of the day. */
function HourScrubber({ hours, start }: { hours: number[]; start: number }) {
  const [h, setH] = useState(start)
  const max = Math.max(...hours, 1)
  const id = useId()
  return (
    <>
      <p className="story-lede s-1">Drag across your day</p>
      <h2 className="story-display s-2 tabular-nums">
        {hourLabel(h)}
        <span className="story-display-sub">{int(hours[h])} turns</span>
      </h2>
      <p className="story-lede story-swap" key={h}>
        {hourQuip(h)}
      </p>
      <div className="story-scrub s-3" data-no-nav>
        <div className="story-scrub-bars" aria-hidden>
          {hours.map((v, k) => (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: fixed 24-hour axis
              key={k}
              data-on={k === h || undefined}
              style={{ "--v": Math.max(v / max, 0.03), "--d": `${k * 25}ms` } as CSSProperties}
            />
          ))}
        </div>
        <label htmlFor={id} className="sr-only">
          Hour of day
        </label>
        <input
          id={id}
          type="range"
          min={0}
          max={23}
          step={1}
          value={h}
          onChange={(e) => setH(Number(e.target.value))}
          aria-valuetext={`${hourLabel(h)}, ${int(hours[h])} turns`}
          className="story-range"
        />
        <div className="story-scrub-axis" aria-hidden>
          <span>12 AM</span>
          <span>6 AM</span>
          <span>12 PM</span>
          <span>6 PM</span>
          <span>11 PM</span>
        </div>
      </div>
    </>
  )
}

function Bars({
  items,
  label,
}: {
  items: { name: string; share: number; value: string }[]
  label: string
}) {
  return (
    <ul className="story-bars s-3" aria-label={label}>
      {items.map((a, k) => (
        <li
          key={a.name}
          style={{ "--d": `${500 + k * 120}ms`, "--v": Math.max(a.share, 0.02) } as CSSProperties}
        >
          <span className="story-bar-label">
            <span>{a.name}</span>
            <span className="tabular-nums">{a.value}</span>
          </span>
          <span className="story-bar-track">
            <span className="story-bar-fill" />
          </span>
        </li>
      ))}
    </ul>
  )
}

/* ---------- The arc ---------- */

export type Chapter =
  | "Opening"
  | "Volume"
  | "Agents"
  | "Time"
  | "Words"
  | "Money"
  | "Roast"
  | "Wrap"
export type Slide = {
  id: string
  chapter: Chapter
  theme: string
  /** How long before it moves on by itself. `hold` slides wait for the person. */
  ms?: number
  hold?: boolean
  body?: () => ReactNode
}

export function buildSlides(r: WrappedReport, x: StoryExtras): Slide[] {
  const year = r.year ?? new Date(r.generatedAt).getFullYear()
  const agents = r.agents.filter((a) => a.found && a.turns > 0).sort((a, b) => b.turns - a.turns)
  const totalTurns = agents.reduce((s, a) => s + a.turns, 0) || 1
  const top = agents[0]
  const cuts = r.cutListAll.filter((c) => c.dollars != null && c.dollars > 0).slice(0, 5)
  const cutSum = cuts.reduce((s, c) => s + (c.dollars ?? 0), 0)
  const S: Slide[] = []
  const add = (s: Slide) => S.push(s)

  // Opening
  add({
    id: "intro",
    chapter: "Opening",
    theme: "ink",
    ms: 4500,
    body: () => (
      <>
        <p className="story-kicker s-1">Agent Wrapped {year}</p>
        <h1 className="story-display story-display-hero s-2">
          A year of
          <br />
          asking nicely.
        </h1>
        <p className="story-lede s-3">Tap or press → to start. Nothing left this device.</p>
      </>
    ),
  })
  if (x.firstSession) {
    const f = x.firstSession
    add({
      id: "first",
      chapter: "Opening",
      theme: "ink",
      body: () => (
        <>
          <p className="story-lede s-1">It started on</p>
          <h2 className="story-display s-2">
            {dateLabel(f.date)}, {f.time}
          </h2>
          <p className="story-lede s-3">You opened {AGENT_NAME[f.agent]} and typed:</p>
          <p className="story-prompt s-4">{f.prompt}</p>
        </>
      ),
    })
  }

  // Volume
  add({
    id: "volume-tease",
    chapter: "Volume",
    theme: "berry",
    ms: 3200,
    body: () => <Tease kicker="Chapter one">How much did you lean on them?</Tease>,
  })
  add({
    id: "volume",
    chapter: "Volume",
    theme: "berry",
    ms: 8000,
    body: () => (
      <Escalate
        stages={[
          { value: r.totals.prompts, label: "prompts from you.", reaction: "Warming up" },
          { value: r.totals.turns, label: "turns from them.", reaction: "That escalated" },
          {
            value: r.totals.tokens.total,
            label: "tokens between you.",
            reaction: "A small library",
          },
        ]}
      />
    ),
  })
  add({
    id: "sessions",
    chapter: "Volume",
    theme: "berry",
    body: () => (
      <Reveal
        lead="You opened"
        value={r.totals.sessions}
        format={int}
        unit="sessions."
        quip={`About ${Math.max(1, Math.round(r.totals.sessions / Math.max(r.totals.activeDays, 1)))} on a day you showed up. Some of them are still open.`}
      />
    ),
  })
  add({
    id: "days",
    chapter: "Volume",
    theme: "berry",
    body: () => (
      <>
        <Reveal
          lead="You showed up on"
          value={r.totals.activeDays}
          format={int}
          unit={`of ${year % 4 === 0 ? 366 : 365} days.`}
          quip={
            r.streak.days > 1
              ? `Longest run: ${r.streak.days} days in a row${r.streak.from ? `, from ${dateLabel(r.streak.from)}` : ""}.`
              : undefined
          }
        />
        <div className="story-dots s-4" aria-hidden>
          {Array.from({ length: 52 }, (_, k) => (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: fixed 52-week axis
              key={k}
              data-on={k < Math.round((r.totals.activeDays / 365) * 52) || undefined}
              style={{ "--d": `${k * 12}ms` } as CSSProperties}
            />
          ))}
        </div>
      </>
    ),
  })

  // Agents
  if (top) {
    add({
      id: "agents-tease",
      chapter: "Agents",
      theme: "violet",
      ms: 3200,
      body: () => <Tease kicker="Chapter two">Who did you call first?</Tease>,
    })
    add({
      id: "agents",
      chapter: "Agents",
      theme: "violet",
      body: () => (
        <>
          <p className="story-lede s-1">Your most-called agent</p>
          <h2 className="story-display s-2">{AGENT_NAME[top.agent] ?? top.agent}</h2>
          <Bars
            label="Share of turns per agent"
            items={agents.map((a) => ({
              name: AGENT_NAME[a.agent] ?? a.agent,
              share: a.turns / totalTurns,
              value: `${Math.round((a.turns / totalTurns) * 100)}%`,
            }))}
          />
          {agents.length > 1 ? (
            <p className="story-lede s-4">
              {AGENT_NAME[agents[1].agent]} got the rest. Nobody is keeping score. Except this page.
            </p>
          ) : null}
        </>
      ),
    })
  }
  if (r.models.length >= 2)
    add({
      id: "models",
      chapter: "Agents",
      theme: "violet",
      ms: 9000,
      body: () => (
        <Countdown
          title="Your top models"
          items={[...r.models]
            .sort((a, b) => b.turns - a.turns)
            .slice(0, 5)
            .map((m) => ({
              label: m.model,
              value: `${Math.round(m.turnShare * 100)}%`,
            }))}
        />
      ),
    })
  {
    const cards: PackCard[] = agents.map((a, k) => ({
      kicker: "Agent",
      title: AGENT_NAME[a.agent] ?? a.agent,
      stat: compact(a.turns),
      line: `turns, ${int(a.sessions)} sessions, ${usd(Math.round(a.cost))}`,
      hue: [10, 300, 160][k % 3],
    }))
    if (r.models[0])
      cards.push({
        kicker: "Model",
        title: r.models[0].model.replace(/^claude-|^gpt-/, ""),
        stat: `${Math.round(r.models[0].turnShare * 100)}%`,
        line: `of turns, ${usd(Math.round(r.models[0].cost))} of the bill`,
        hue: 60,
      })
    if (r.streak.days > 1)
      cards.push({
        kicker: "Streak",
        title: "Days in a row",
        stat: String(r.streak.days),
        line:
          r.streak.from && r.streak.to
            ? `${dateLabel(r.streak.from)} to ${dateLabel(r.streak.to)}`
            : "without a day off",
        hue: 220,
      })
    if (cards.length >= 2)
      add({
        id: "pack",
        chapter: "Agents",
        theme: "violet",
        hold: true,
        body: () => <Pack cards={cards} />,
      })
  }

  // Time
  if (r.hours.some((v) => v > 0))
    add({
      id: "hours",
      chapter: "Time",
      theme: "sun",
      hold: true,
      body: () => <HourScrubber hours={r.hours} start={r.busiest.hour ?? 12} />,
    })
  if (r.busiest.day)
    add({
      id: "busiest",
      chapter: "Time",
      theme: "sun",
      body: () => (
        <>
          <p className="story-lede s-1">Your busiest day</p>
          <h2 className="story-display s-2">{dateLabel(r.busiest.day?.date ?? "")}</h2>
          <p className="story-headline s-3">
            {int(r.busiest.day?.turns ?? 0)} turns, {usd(r.busiest.day?.cost ?? 0)}.
          </p>
          {r.busiest.weekday != null ? (
            <p className="story-lede s-4">
              {WEEKDAYS[r.busiest.weekday]}s were your heaviest day of the week. Weekends got{" "}
              {Math.round(((r.weekdays[5] + r.weekdays[6]) / Math.max(1, r.totals.turns)) * 100)}%
              of the turns.
            </p>
          ) : null}
        </>
      ),
    })
  if (x.months) {
    const m = x.months
    const max = Math.max(...m.turns, 1)
    const big = m.turns.indexOf(max)
    add({
      id: "months",
      chapter: "Time",
      theme: "sun",
      body: () => (
        <>
          <p className="story-lede s-1">Your biggest month</p>
          <h2 className="story-display s-2">{MONTHS_LONG[big]}</h2>
          <div className="story-months s-3" aria-hidden>
            {m.turns.map((v, k) => (
              <span
                key={MONTHS[k]}
                data-on={k === big || undefined}
                style={{ "--v": v / max, "--d": `${k * 40}ms` } as CSSProperties}
              >
                <i>{MONTHS[k][0]}</i>
              </span>
            ))}
          </div>
          <p className="story-lede s-4">
            {int(max)} turns, including a {m.biggest.hours}-hour run on {dateLabel(m.biggest.date)}.
          </p>
        </>
      ),
    })
  }
  if (r.longestSession) {
    const l = r.longestSession
    add({
      id: "longest",
      chapter: "Time",
      theme: "sea",
      body: () => (
        <Reveal
          lead="Your longest session ran"
          value={l.activeHours}
          format={(n) => n.toFixed(1)}
          unit={`hours of ${AGENT_NAME[l.agent] ?? l.agent}.`}
          quip={`${int(l.turns)} turns on ${dateLabel(l.date)}. Long enough to forget what you asked first.`}
        />
      ),
    })
  }

  // Words
  if (r.topPrompt) {
    const t = r.topPrompt
    add({
      id: "prompt-tease",
      chapter: "Words",
      theme: "sea",
      ms: 3200,
      body: () => <Tease kicker="Chapter three">You had a catchphrase.</Tease>,
    })
    add({
      id: "prompt",
      chapter: "Words",
      theme: "sea",
      body: () => (
        <>
          <p className="story-prompt story-prompt-xl s-1">{t.text}</p>
          <p className="story-number s-2">
            <CountUp to={t.count} format={int} />
          </p>
          <p className="story-headline s-3">times.</p>
          <p className="story-lede s-4">Your most repeated prompt, word for word.</p>
        </>
      ),
    })
  }
  if (x.repos) {
    const rp = x.repos
    add({
      id: "repos",
      chapter: "Words",
      theme: "sea",
      body: () => (
        <>
          <Reveal
            lead="Spread across"
            value={rp.count}
            format={int}
            unit="repos."
            quip={`One of them took ${Math.round(rp.topShare * 100)}% of the attention. You know which.`}
          />
          <Bars
            label="Languages by turns"
            items={rp.languages.map((l) => ({
              name: l.name,
              share: l.share,
              value: `${Math.round(l.share * 100)}%`,
            }))}
          />
        </>
      ),
    })
  }

  // Money
  add({
    id: "money-tease",
    chapter: "Money",
    theme: "berry-deep",
    ms: 3200,
    body: () => <Tease kicker="Chapter four">Ready for the bill?</Tease>,
  })
  add({
    id: "spend",
    chapter: "Money",
    theme: "berry-deep",
    body: () => (
      <Reveal
        xl
        lead="At API prices, your year cost"
        value={r.totals.cost}
        format={(n) => usd(Math.round(n))}
        quip={`${r.models[0] ? `Mostly ${r.models[0].model}. ` : ""}A subscription bills differently, so treat this as the sticker price.`}
      />
    ),
  })
  if (cuts.length) {
    add({
      id: "cuts",
      chapter: "Money",
      theme: "lime",
      ms: 9000,
      body: () => (
        <Countdown
          title={<>About {dollars(cutSum)} you could have kept.</>}
          items={cuts.map((c) => ({ label: c.title, value: dollars(c.dollars ?? 0) }))}
        />
      ),
    })
    const c = cuts[0]
    add({
      id: "cut-top",
      chapter: "Money",
      theme: "lime",
      ms: 8000,
      body: () => (
        <>
          <p className="story-kicker s-1">The one cut that pays most</p>
          <h2 className="story-display s-2">{c.title}</h2>
          <p className="story-lede story-lede-strong s-3">{c.headline}</p>
          <p className="story-action s-4">
            <span>Do this:</span> {c.action}
          </p>
        </>
      ),
    })
  }

  // Roast
  for (const [k, line] of r.roast.slice(0, 3).entries()) {
    add({
      id: `roast-${k}`,
      chapter: "Roast",
      theme: "ink-hot",
      ms: 7000,
      body: () => (
        <>
          <p className="story-lede s-1">
            {k === 0 ? "Some honest feedback" : k === 1 ? "Also" : "And finally"}
          </p>
          <blockquote className="story-roast s-2">{line}</blockquote>
        </>
      ),
    })
  }

  // Wrap
  add({
    id: "signoff",
    chapter: "Wrap",
    theme: "ink",
    ms: 4500,
    body: () => (
      <>
        <p className="story-kicker s-1">That's {year}.</p>
        <h2 className="story-display story-display-hero s-2">
          Close a few
          <br />
          sessions on
          <br />
          the way out.
        </h2>
      </>
    ),
  })
  add({ id: "card", chapter: "Wrap", theme: "ink", hold: true })
  return S
}

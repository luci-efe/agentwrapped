import {
  type CardSize,
  demoReport,
  hourLabel,
  usd,
  validateReport,
  WEEKDAYS,
  type WrappedReport,
} from "@agentwrapped/core/browser"
import { createFileRoute, Link } from "@tanstack/react-router"
import { PauseIcon, PlayIcon, RotateCcwIcon, XIcon } from "lucide-react"
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react"
import { CardPoster, DownloadCardButton } from "@/components/wrapped/card-poster"
import { cn } from "@/lib/utils"
import "@/styles/story.css"

type Search = { demo?: boolean }

export const Route = createFileRoute("/story")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    demo: s.demo === true || s.demo === "true" || s.demo === 1 || s.demo === "1" ? true : undefined,
  }),
  head: () => ({ meta: [{ title: "Your year, slide by slide · Agent Wrapped" }] }),
  component: StoryPage,
})

/** The card page stores the last report here so the story can replay it without re-uploading. */
export const STORY_KEY = "agentwrapped:report"

const AGENT_NAME: Record<string, string> = { claude: "Claude Code", codex: "Codex", cursor: "Cursor" }
const SLIDE_MS = 6500

function useReducedMotion() {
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

/** Counts from 0 to `to` once, with an ease-out curve. Reduced motion shows the final value. */
function CountUp({ to, format, run }: { to: number; format: (n: number) => string; run: boolean }) {
  const reduced = useReducedMotion()
  const [v, setV] = useState(reduced || !run ? to : 0)
  useEffect(() => {
    if (reduced || !run) {
      setV(to)
      return
    }
    let raf = 0
    const start = performance.now()
    const dur = 1400
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / dur)
      setV(to * (1 - (1 - p) ** 4))
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [to, run, reduced])
  return (
    <span className="tabular-nums" aria-label={format(to)}>
      <span aria-hidden>{format(v)}</span>
    </span>
  )
}

const int = (n: number) => Math.round(n).toLocaleString("en-US")
const dateLabel = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  })

type Slide = { id: string; theme: string; body: (active: boolean) => ReactNode }

function buildSlides(r: WrappedReport): Slide[] {
  const year = r.year ?? new Date(r.generatedAt).getFullYear()
  const agents = r.agents.filter((a) => a.found && a.turns > 0).sort((a, b) => b.turns - a.turns)
  const totalTurns = agents.reduce((s, a) => s + a.turns, 0) || 1
  const top = agents[0]
  const cuts = r.cutList.filter((c) => c.dollars != null).slice(0, 3)
  const cutSum = r.cutListAll.reduce((s, c) => s + (c.dollars ?? 0), 0)
  const slides: Slide[] = [
    {
      id: "intro",
      theme: "ink",
      body: () => (
        <>
          <p className="story-kicker s-1">Agent Wrapped</p>
          <h1 className="story-display s-2">
            Your {year}
            <br />
            with coding agents.
          </h1>
          <p className="story-lede s-3">Tap or press → to start. Nothing left this device.</p>
        </>
      ),
    },
    {
      id: "sessions",
      theme: "berry",
      body: (on) => (
        <>
          <p className="story-lede s-1">You opened</p>
          <p className="story-number s-2">
            <CountUp to={r.totals.sessions} format={int} run={on} />
          </p>
          <p className="story-headline s-3">sessions this year.</p>
          <p className="story-lede s-4">
            {int(r.totals.turns)} turns across {r.totals.activeDays} days. That is a coworker who
            never takes lunch.
          </p>
        </>
      ),
    },
  ]
  if (top)
    slides.push({
      id: "agents",
      theme: "violet",
      body: (on) => (
        <>
          <p className="story-lede s-1">Your most-called agent</p>
          <h2 className="story-display s-2">{AGENT_NAME[top.agent] ?? top.agent}</h2>
          <ul className="story-bars s-3" aria-label="Turns per agent">
            {agents.map((a) => {
              const share = a.turns / totalTurns
              return (
                <li key={a.agent}>
                  <span className="story-bar-label">
                    <span>{AGENT_NAME[a.agent] ?? a.agent}</span>
                    <span className="tabular-nums">{Math.round(share * 100)}%</span>
                  </span>
                  <span className="story-bar-track">
                    <span
                      className="story-bar-fill"
                      style={{ transform: `scaleX(${on ? Math.max(share, 0.02) : 0})` }}
                    />
                  </span>
                </li>
              )
            })}
          </ul>
        </>
      ),
    })
  if (r.busiest.day)
    slides.push({
      id: "busiest",
      theme: "sun",
      body: () => (
        <>
          <p className="story-lede s-1">Your busiest day</p>
          <h2 className="story-display s-2">{dateLabel(r.busiest.day?.date ?? "")}</h2>
          <p className="story-headline s-3">
            {int(r.busiest.day?.turns ?? 0)} turns, {usd(r.busiest.day?.cost ?? 0)}.
          </p>
          {r.busiest.hour != null ? (
            <p className="story-lede s-4">
              Most of the year you peaked at {hourLabel(r.busiest.hour)}
              {r.busiest.weekday != null ? ` on ${WEEKDAYS[r.busiest.weekday]}s` : ""}.
            </p>
          ) : null}
        </>
      ),
    })
  if (r.longestSession)
    slides.push({
      id: "longest",
      theme: "sea",
      body: (on) => (
        <>
          <p className="story-lede s-1">Your longest session ran</p>
          <p className="story-number s-2">
            <CountUp to={r.longestSession?.activeHours ?? 0} format={(n) => n.toFixed(1)} run={on} />
          </p>
          <p className="story-headline s-3">hours of {AGENT_NAME[r.longestSession?.agent ?? ""]}.</p>
          <p className="story-lede s-4">
            {int(r.longestSession?.turns ?? 0)} turns, on {dateLabel(r.longestSession?.date ?? "")}
            .
          </p>
        </>
      ),
    })
  slides.push({
    id: "spend",
    theme: "berry-deep",
    body: (on) => (
      <>
        <p className="story-lede s-1">At API prices, your year cost</p>
        <p className="story-number story-number-xl s-2">
          <CountUp to={r.totals.cost} format={(n) => usd(Math.round(n))} run={on} />
        </p>
        <p className="story-lede s-4">
          {r.models[0] ? `Mostly ${r.models[0].model}. ` : ""}Subscriptions bill differently.
        </p>
      </>
    ),
  })
  if (cuts.length)
    slides.push({
      id: "cuts",
      theme: "lime",
      body: () => (
        <>
          <p className="story-lede s-1">The cut list</p>
          <h2 className="story-headline s-2">
            About {usd(Math.round(cutSum))} you could have kept.
          </h2>
          <ol className="story-cuts">
            {cuts.map((c, i) => (
              <li key={c.id} className={`s-${i + 3}`}>
                <span className="story-cut-dollars tabular-nums">{usd(c.dollars ?? 0)}</span>
                <span>{c.title}</span>
              </li>
            ))}
          </ol>
        </>
      ),
    })
  if (r.roast[0])
    slides.push({
      id: "roast",
      theme: "ink-hot",
      body: () => (
        <>
          <p className="story-lede s-1">And finally</p>
          <blockquote className="story-roast s-2">{r.roast[0]}</blockquote>
        </>
      ),
    })
  slides.push({ id: "card", theme: "ink", body: () => null })
  return slides
}

function StoryPage() {
  const { demo } = Route.useSearch()
  const [report, setReport] = useState<WrappedReport | null>(null)
  const [missing, setMissing] = useState(false)

  useEffect(() => {
    if (demo) return setReport(demoReport(2026))
    try {
      const raw = sessionStorage.getItem(STORY_KEY)
      const v = raw ? validateReport(JSON.parse(raw)) : null
      if (v?.ok) setReport(v.report)
      else setMissing(true)
    } catch {
      setMissing(true)
    }
  }, [demo])

  if (missing)
    return (
      <div className="story-root" data-theme="ink">
        <div className="story-slide-body">
          <h1 className="story-headline">No report loaded yet.</h1>
          <p className="story-lede">
            Make your card first, or watch the story with synthetic data.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link to="/card" className="story-btn story-btn-primary">
              Make your card
            </Link>
            <Link to="/story" search={{ demo: true }} className="story-btn">
              Play the demo
            </Link>
          </div>
        </div>
      </div>
    )
  if (!report) return <div className="story-root" data-theme="ink" aria-busy />
  return <Story report={report} demo={!!demo} />
}

function Story({ report, demo }: { report: WrappedReport; demo: boolean }) {
  const slides = useRef(buildSlides(report)).current
  const [i, setI] = useState(0)
  const [paused, setPaused] = useState(false)
  const [size, setSize] = useState<CardSize>("portrait")
  const reduced = useReducedMotion()
  const last = slides.length - 1
  const onCard = i === last
  const go = useCallback((d: number) => setI((x) => Math.min(last, Math.max(0, x + d))), [last])
  const root = useRef<HTMLDivElement>(null)
  const startX = useRef<number | null>(null)

  // Auto-advance, paused on the card, when paused, and under reduced motion.
  useEffect(() => {
    if (paused || onCard || reduced) return
    const t = setTimeout(() => go(1), SLIDE_MS)
    return () => clearTimeout(t)
  }, [i, paused, onCard, reduced, go])

  useEffect(() => {
    root.current?.focus()
    const key = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" || e.key === "PageDown") go(1)
      else if (e.key === "ArrowLeft" || e.key === "PageUp") go(-1)
      else if (e.key === " " && !onCard) {
        e.preventDefault()
        setPaused((p) => !p)
      }
    }
    window.addEventListener("keydown", key)
    return () => window.removeEventListener("keydown", key)
  }, [go, onCard])

  const slide = slides[i]
  const exitTo = demo ? { to: "/card" as const, search: { demo: true } } : { to: "/card" as const }

  return (
    <div
      ref={root}
      tabIndex={-1}
      className="story-root"
      data-theme={slide.theme}
      data-paused={paused || reduced || undefined}
      role="region"
      aria-roledescription="story"
      aria-label={`Your year, slide ${i + 1} of ${slides.length}`}
      onPointerDown={(e) => {
        startX.current = e.clientX
      }}
      onPointerUp={(e) => {
        if (startX.current == null) return
        const dx = e.clientX - startX.current
        startX.current = null
        if ((e.target as HTMLElement).closest("a,button")) return
        if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1)
        else if (!onCard) go(e.clientX < window.innerWidth / 3 ? -1 : 1)
      }}
    >
      <div className="story-shapes" aria-hidden>
        <span className="story-shape story-shape-a" />
        <span className="story-shape story-shape-b" />
        <span className="story-shape story-shape-c" />
      </div>

      <div className="story-top">
        <div className="story-progress" aria-hidden>
          {slides.map((s, n) => (
            <span key={s.id} className="story-progress-track">
              <span
                className={cn("story-progress-fill", n < i && "is-done", n === i && "is-now")}
                style={n === i ? { animationDuration: `${SLIDE_MS}ms` } : undefined}
              />
            </span>
          ))}
        </div>
        <div className="story-controls">
          <span className="story-count tabular-nums">
            {i + 1} / {slides.length}
          </span>
          {!onCard && !reduced ? (
            <button
              type="button"
              className="story-icon-btn"
              onClick={() => setPaused((p) => !p)}
              aria-label={paused ? "Play the story" : "Pause the story"}
            >
              {paused ? <PlayIcon aria-hidden /> : <PauseIcon aria-hidden />}
            </button>
          ) : null}
          <Link {...exitTo} className="story-icon-btn" aria-label="Close the story">
            <XIcon aria-hidden />
          </Link>
        </div>
      </div>

      <div key={slide.id} className="story-slide-body" aria-live="polite">
        {onCard ? (
          <div className="story-final">
            <div className="grid gap-3">
              <p className="story-lede s-1">That was your year. Post it.</p>
              <div className="story-size s-2" role="group" aria-label="Card size">
                {(["portrait", "landscape"] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={size === s}
                    onClick={() => setSize(s)}
                    className="story-btn story-btn-sm"
                  >
                    {s === "portrait" ? "Portrait" : "Landscape"}
                  </button>
                ))}
              </div>
            </div>
            <CardPoster
              key={size}
              report={report}
              size={size}
              className={cn(
                "story-card s-3",
                size === "portrait" ? "max-h-[58dvh] max-w-[24rem]" : "max-w-[40rem]",
              )}
            />
            <div className="flex flex-wrap items-center justify-center gap-3 s-4">
              <DownloadCardButton report={report} size={size} />
              <button type="button" className="story-btn" onClick={() => setI(0)}>
                <RotateCcwIcon aria-hidden className="size-4" />
                Watch again
              </button>
            </div>
          </div>
        ) : (
          slide.body(true)
        )}
      </div>

      {!onCard ? (
        <p className="story-hint">
          <span className="sr-only">
            Use the arrow keys to move between slides and Space to pause.
          </span>
        </p>
      ) : null}
    </div>
  )
}

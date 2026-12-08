import {
  type CardSize,
  demoReport,
  validateReport,
  type WrappedReport,
} from "@agentwrapped/core/browser"
import { createFileRoute, Link } from "@tanstack/react-router"
import { PauseIcon, PlayIcon, RotateCcwIcon, XIcon } from "lucide-react"
import { useCallback, useEffect, useRef, useState } from "react"
import { DEMO_EXTRAS } from "@/components/story/extras"
import { buildSlides, useReducedMotion } from "@/components/story/scenes"
import { CardPoster, DownloadCardButton } from "@/components/wrapped/card-poster"
import { cn } from "@/lib/utils"
import "@/styles/story.css"

/** `at` opens a given slide (1-based), paused: for reviews and deep links. */
type Search = { demo?: boolean; at?: number }

export const Route = createFileRoute("/story")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    demo: s.demo === true || s.demo === "true" || s.demo === 1 || s.demo === "1" ? true : undefined,
    at: Number.isInteger(Number(s.at)) && Number(s.at) > 0 ? Number(s.at) : undefined,
  }),
  head: () => ({ meta: [{ title: "Your year, slide by slide · Agent Wrapped" }] }),
  component: StoryPage,
})

/** The card page stores the last report here so the story can replay it without re-uploading. */
export const STORY_KEY = "agentwrapped:report"

const SLIDE_MS = 6500

function StoryPage() {
  const { demo, at } = Route.useSearch()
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
  return <Story report={report} demo={!!demo} at={at} />
}

function Story({ report, demo, at }: { report: WrappedReport; demo: boolean; at?: number }) {
  const slides = useRef(buildSlides(report, demo ? DEMO_EXTRAS : {})).current
  const [i, setI] = useState(at ? Math.min(at, slides.length) - 1 : 0)
  const [paused, setPaused] = useState(!!at)
  const [size, setSize] = useState<CardSize>("portrait")
  const reduced = useReducedMotion()
  const last = slides.length - 1
  const onCard = i === last
  const go = useCallback((d: number) => setI((x) => Math.min(last, Math.max(0, x + d))), [last])
  const root = useRef<HTMLElement>(null)
  const startX = useRef<number | null>(null)

  // Auto-advance, paused on the card, when paused, and under reduced motion.
  const slide = slides[i]
  const ms = slide.ms ?? SLIDE_MS
  const hold = !!slide.hold
  useEffect(() => {
    if (paused || hold || reduced) return
    const t = setTimeout(() => go(1), ms)
    return () => clearTimeout(t)
  }, [paused, hold, reduced, go, ms])

  useEffect(() => {
    root.current?.focus()
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      // Let sliders keep their arrow keys and buttons keep Space.
      if (t.matches?.("input, textarea, select")) return
      if (e.key === " " && t.closest?.("button, a")) return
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

  const exitTo = demo ? { to: "/card" as const, search: { demo: true } } : { to: "/card" as const }

  return (
    <section
      ref={root}
      tabIndex={-1}
      className="story-root"
      data-theme={slide.theme}
      data-step={i % 4}
      data-paused={paused || reduced || undefined}
      aria-roledescription="story"
      aria-label={`Your year, slide ${i + 1} of ${slides.length}`}
      onPointerDown={(e) => {
        startX.current = e.clientX
      }}
      onPointerUp={(e) => {
        if (startX.current == null) return
        const dx = e.clientX - startX.current
        startX.current = null
        if ((e.target as HTMLElement).closest("a, button, input, [data-no-nav]")) return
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
        <div className="story-progress" aria-hidden data-many={slides.length > 12 || undefined}>
          {slides.map((s, n) => (
            <span key={s.id} className="story-progress-track">
              <span
                className={cn(
                  "story-progress-fill",
                  n < i && "is-done",
                  n === i && (hold ? "is-hold" : "is-now"),
                )}
                style={n === i ? { animationDuration: `${ms}ms` } : undefined}
              />
            </span>
          ))}
        </div>
        <div className="story-controls">
          <span className="story-count">
            <span className="story-chapter">{slide.chapter}</span>
            <span className="tabular-nums">
              {i + 1} / {slides.length}
            </span>
          </span>
          {!hold && !reduced ? (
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
              <p className="story-lede s-1">Your year, ready to post.</p>
              <fieldset className="story-size s-2">
                <legend className="sr-only">Card size</legend>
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
              </fieldset>
            </div>
            <CardPoster
              key={size}
              report={report}
              size={size}
              className={cn(
                "story-card s-3",
                size === "portrait" ? "max-h-[min(54dvh,36rem)] max-w-[24rem]" : "max-w-[40rem]",
              )}
            />
            <div className="flex flex-wrap items-center justify-center gap-3 s-4">
              <DownloadCardButton report={report} size={size} />
              <button type="button" className="story-btn" onClick={() => setI(0)}>
                <RotateCcwIcon aria-hidden className="size-4" />
                Replay
              </button>
            </div>
          </div>
        ) : (
          slide.body?.()
        )}
      </div>

      {!onCard ? (
        <p className="story-hint">
          <span className="sr-only">
            Use the arrow keys to move between slides and Space to pause.
          </span>
        </p>
      ) : null}
    </section>
  )
}

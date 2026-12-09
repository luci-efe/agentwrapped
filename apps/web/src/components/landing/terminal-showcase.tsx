import { PauseIcon, PlayIcon } from "lucide-react"
import { useEffect, useRef, useState } from "react"

/**
 * Terminal captures live in public/terminal/ (made from the CLI's synthetic demo year).
 * Any file that is missing degrades on its own: the GIF falls back to a text capture,
 * a missing slide drops out of the grid.
 */
const GIF = { src: "/terminal/story.gif", width: 1100, height: 794 }
const STILL = "/terminal/slide-volume.png"
const SLIDES = [
  { src: "/terminal/slide-volume.png", caption: "How much you ran" },
  { src: "/terminal/slide-agents.png", caption: "Which agents did the work" },
  { src: "/terminal/slide-money.png", caption: "What it would cost at API prices" },
  { src: "/terminal/slide-card.png", caption: "The card you post" },
]
/** Share images saved by default, copied from docs/share/ (synthetic data only). */
const SHARE: { src: string; caption: string; width: number; height: number }[] = [
  { src: "/share/story.png", caption: "The Verdict (Story)", width: 1080, height: 1920 },
  { src: "/share/agent-wrapped-2026-stack-story.png", caption: "Your Stack", width: 1080, height: 1920 },
  { src: "/share/agent-wrapped-2026-rhythm-story.png", caption: "Your Rhythm", width: 1080, height: 1920 },
  { src: "/share/agent-wrapped-2026-cutlist-story.png", caption: "The Cut List", width: 1080, height: 1920 },
  {
    src: "/share/agent-wrapped-2026-highlights-story.png",
    caption: "Highlights & Receipts",
    width: 1080,
    height: 1920,
  },
  {
    src: "/share/square.png",
    caption: "Square (1080×1080)",
    width: 1080,
    height: 1080,
  },
  {
    src: "/share/wide.png",
    caption: "X & LinkedIn (1200×675)",
    width: 1200,
    height: 675,
  },
]

/** Reports whether an <img> failed, including failures that happened before hydration. */
function useImageFailed() {
  const ref = useRef<HTMLImageElement>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const img = ref.current
    if (img?.complete && img.naturalWidth === 0) setFailed(true)
  }, [])
  return { ref, failed, onError: () => setFailed(true) }
}

function useReducedMotion() {
  const [reduced, setReduced] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)")
    setReduced(mq.matches)
    const on = () => setReduced(mq.matches)
    mq.addEventListener("change", on)
    return () => mq.removeEventListener("change", on)
  }, [])
  return reduced
}

export function TerminalShowcase() {
  return (
    <div className="mt-10 grid gap-10 md:mt-14 md:gap-14">
      <StoryGif />
      <div className="grid gap-x-6 gap-y-8 sm:grid-cols-2">
        {SLIDES.map((s) => (
          <Slide key={s.src} {...s} />
        ))}
      </div>
      {SHARE.length ? (
        <div className="grid gap-5">
          <h3 className="text-2xl font-extrabold tracking-tight md:text-3xl">
            The share deck saved automatically
          </h3>
          <div className="grid items-start gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {SHARE.map((s) => (
              <figure key={s.src} className="grid gap-3">
                <img
                  src={s.src}
                  width={s.width}
                  height={s.height}
                  alt={`Share image: ${s.caption}, synthetic data`}
                  loading="lazy"
                  className="h-auto w-full rounded-2xl border"
                />
                <figcaption className="text-sm text-muted-foreground">{s.caption}</figcaption>
              </figure>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  )
}

/**
 * The story as a GIF. It loops, so it gets a pause button (WCAG 2.2.2); with reduced motion
 * it starts paused on a still frame, and the browser picks the still before any script runs.
 */
function StoryGif() {
  const reduced = useReducedMotion()
  const [choice, setChoice] = useState<"play" | "pause" | null>(null)
  const playing = choice ? choice === "play" : !reduced
  const { ref, failed, onError } = useImageFailed()

  if (failed) return <TextCapture />

  return (
    <figure className="grid gap-3">
      <div className="overflow-hidden rounded-3xl border bg-[oklch(0.155_0.02_15)]">
        <picture>
          {choice === null ? (
            <source media="(prefers-reduced-motion: reduce)" srcSet={STILL} />
          ) : null}
          <img
            ref={ref}
            onError={onError}
            src={playing ? GIF.src : STILL}
            width={GIF.width}
            height={GIF.height}
            alt="The Agent Wrapped story playing in a terminal: totals, busiest hours, models, cost and the cut list, on synthetic data."
            className="block h-auto w-full"
          />
        </picture>
      </div>
      <figcaption className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
        <span>The story, paged with the arrow keys. Synthetic demo year.</span>
        <button
          type="button"
          onClick={() => setChoice(playing ? "pause" : "play")}
          aria-pressed={!playing}
          className="inline-flex h-9 items-center gap-2 rounded-full border border-input px-4 font-medium text-foreground transition-colors duration-(--duration-fast) hover:bg-accent pointer-coarse:h-11"
        >
          {playing ? (
            <PauseIcon aria-hidden className="size-4" />
          ) : (
            <PlayIcon aria-hidden className="size-4" />
          )}
          {playing ? "Pause animation" : "Play animation"}
        </button>
      </figcaption>
    </figure>
  )
}

function Slide({ src, caption }: { src: string; caption: string }) {
  const { ref, failed, onError } = useImageFailed()
  if (failed) return null
  return (
    <figure className="grid content-start gap-3">
      <div className="overflow-hidden rounded-2xl border bg-[oklch(0.155_0.02_15)]">
        <img
          ref={ref}
          onError={onError}
          src={src}
          width={2200}
          height={1588}
          alt={`Terminal slide: ${caption.toLowerCase()}, synthetic data.`}
          loading="lazy"
          className="block h-auto w-full"
        />
      </div>
      <figcaption className="font-semibold">{caption}</figcaption>
    </figure>
  )
}

/** Fallback when no capture is available: the CLI's own output for the demo year, as text. */
const DEMO_OUTPUT = `AGENT WRAPPED 2026
──────────────────────────────────────
$1,709  estimated at API list prices
2.6B tokens · 19.3k turns · 624 sessions

▌ You typed “run the tests” 1,177
▌ times. At some point that stops
▌ being a prompt and becomes a prayer.

THE CUT LIST
1. $541     Sessions to close
2. $467     Cache cliffs
3. $238     Priciest model
4. $116     Setup re-read every turn
5. $18.48   Polling finished subagents`

function TextCapture() {
  return (
    <figure className="grid min-w-0 gap-3">
      <pre className="rounded-3xl border bg-[oklch(0.155_0.02_15)] overflow-hidden p-5 text-[0.75rem] leading-relaxed whitespace-pre-wrap sm:text-sm text-[oklch(0.93_0.006_10)] md:px-10 md:py-9 md:text-lg">
        <code>{DEMO_OUTPUT}</code>
      </pre>
      <figcaption className="text-sm text-muted-foreground">
        Terminal output for the synthetic demo year, abridged.
      </figcaption>
    </figure>
  )
}

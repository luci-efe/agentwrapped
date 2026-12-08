import { createFileRoute } from "@tanstack/react-router"
import { ArrowLeftIcon, ArrowRightIcon, CornerDownLeftIcon } from "lucide-react"
import type { ReactNode } from "react"
import { CommandBuilder } from "@/components/landing/command-builder"
import { TerminalShowcase } from "@/components/landing/terminal-showcase"
import { site } from "@/site"

const ogImage = `${site.url}${site.ogImage}`

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: site.title },
      { name: "description", content: site.description },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: site.name },
      { property: "og:url", content: site.url },
      { property: "og:title", content: site.title },
      { property: "og:description", content: site.description },
      { property: "og:image", content: ogImage },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      {
        property: "og:image:alt",
        content:
          "Agent Wrapped: npx agent-wrapped, and a cut list with three costs struck through.",
      },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: site.title },
      { name: "twitter:description", content: site.description },
      { name: "twitter:image", content: ogImage },
    ],
    links: [{ rel: "canonical", href: site.url }],
  }),
  component: Home,
})

/** Lines from the built-in demo year (synthetic). The strike is the product: what to stop paying for. */
const SAMPLE_CUTS = [
  { amount: "$541", what: "on sessions you should have closed" },
  { amount: "$467", what: "on letting the cache go cold" },
  { amount: "$238", what: "on Opus doing Sonnet’s job" },
]

function Home() {
  return (
    <>
      <section
        aria-labelledby="hero-title"
        className="container-page pt-12 pb-16 md:pt-20 md:pb-24"
      >
        <h1
          id="hero-title"
          className="max-w-[13ch] text-[clamp(3rem,1.1rem+6.6vw,7.25rem)] leading-[0.98] md:max-w-none font-extrabold tracking-[-0.035em]"
        >
          Your year with coding agents, wrapped.
        </h1>

        <div className="mt-8 grid gap-10 md:mt-12 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:gap-16">
          <p className="max-w-[34ch] text-xl leading-snug text-muted-foreground md:text-2xl">
            One command turns the logs already on your machine into a story you page through in your
            terminal. Then it hands you a{" "}
            <strong className="font-semibold text-foreground">
              cut list of what to stop paying for.
            </strong>
          </p>
          <figure className="grid content-start gap-3">
            <ul className="grid gap-2 text-xl font-semibold md:text-2xl">
              {SAMPLE_CUTS.map((c, i) => (
                <li key={c.amount}>
                  <del className="cut" style={{ "--i": i } as React.CSSProperties}>
                    <span className="font-extrabold tabular-nums">{c.amount}</span> {c.what}
                  </del>
                </li>
              ))}
            </ul>
            <figcaption className="text-sm text-muted-foreground">
              From the demo year. Yours will be worse.
            </figcaption>
          </figure>
        </div>

        <div className="mt-12 md:mt-16">
          <CommandBuilder />
        </div>
      </section>

      <section
        id="how"
        aria-labelledby="how-title"
        className="scroll-mt-28 border-t md:scroll-mt-16"
      >
        <div className="container-page py-16 md:py-28">
          <h2
            id="how-title"
            className="text-[clamp(2.25rem,1.4rem+3.4vw,4.25rem)] leading-[1.02] font-extrabold tracking-[-0.03em]"
          >
            Three keys and you’re done
          </h2>
          <ol className="mt-12 grid gap-12 md:mt-16 md:grid-cols-3 md:gap-10">
            <Step
              keys={
                <Key wide label="Return">
                  <span className="text-base">return</span>
                  <CornerDownLeftIcon aria-hidden className="size-5" />
                </Key>
              }
              title="Run it"
            >
              Paste the command in any terminal. It finds Claude Code, Codex, OpenCode and the rest
              on its own. A heavy year can take a minute.
            </Step>
            <Step
              keys={
                <>
                  <Key label="Left arrow">
                    <ArrowLeftIcon aria-hidden className="size-6" />
                  </Key>
                  <Key label="Right arrow">
                    <ArrowRightIcon aria-hidden className="size-6" />
                  </Key>
                </>
              }
              title="Page through your year"
            >
              Arrow keys move through the story: how much you ran, when, on which models, what it
              would have cost at API prices, the roast and the cut list.
            </Step>
            <Step keys={<Key label="S">S</Key>} title="Save the images">
              Press <Kbd>s</Kbd> on any slide, or run with{" "}
              <code className="whitespace-nowrap text-foreground">--share</code>. Story, X and
              square PNGs land on your Desktop. You post them, nothing else does.
            </Step>
          </ol>
        </div>
      </section>

      <section
        id="look"
        aria-labelledby="look-title"
        className="scroll-mt-28 border-t md:scroll-mt-16"
      >
        <div className="container-page py-16 md:py-28">
          <div className="grid max-w-[60ch] gap-4">
            <h2
              id="look-title"
              className="text-[clamp(2.25rem,1.4rem+3.4vw,4.25rem)] leading-[1.02] font-extrabold tracking-[-0.03em]"
            >
              Straight from the terminal
            </h2>
            <p className="text-lg text-muted-foreground">
              Real output from the CLI, run on the built-in synthetic year. No browser, no upload.
            </p>
          </div>
          <TerminalShowcase />
        </div>
      </section>

      <section
        id="agents"
        aria-labelledby="agents-title"
        className="scroll-mt-28 border-t md:scroll-mt-16"
      >
        <div className="container-page py-16 md:py-28">
          <h2
            id="agents-title"
            className="text-[clamp(2.25rem,1.4rem+3.4vw,4.25rem)] leading-[1.02] font-extrabold tracking-[-0.03em]"
          >
            Reads the logs of
          </h2>
          <Lineup />
          <p className="mt-8 max-w-[60ch] text-muted-foreground">
            <span aria-hidden>* </span>Cursor keeps conversations on disk but no token counts, so it
            shows up in conversations and models, not in dollars.
          </p>
        </div>
      </section>

      <section
        id="privacy"
        aria-labelledby="privacy-title"
        className="scroll-mt-28 border-t md:scroll-mt-16"
      >
        <div className="container-page grid gap-12 py-16 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-16 md:py-28">
          <div className="grid content-start gap-4">
            <h2
              id="privacy-title"
              className="text-[clamp(2.25rem,1.4rem+3.4vw,4.25rem)] leading-[1.02] font-extrabold tracking-[-0.03em]"
            >
              Your logs stay on your laptop
            </h2>
            <p className="max-w-[40ch] text-lg text-muted-foreground">
              They hold your prompts, your code and sometimes your secrets. So the tool never sends
              them anywhere.
            </p>
          </div>
          <dl className="divide-y border-y">
            {PRIVACY.map(([term, detail]) => (
              <div
                key={term}
                className="grid gap-1 py-5 sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] sm:gap-6"
              >
                <dt className="text-xl font-bold md:text-2xl">{term}</dt>
                <dd className="text-muted-foreground sm:pt-1">{detail}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
    </>
  )
}

const PRIVACY: [string, ReactNode][] = [
  ["Runs locally", "On your machine, with Node or Bun. There is no server in between."],
  [
    "Read-only",
    "It opens your agent logs to read them and never writes to them. The only files it creates are the PNGs you ask for.",
  ],
  [
    "Sends nothing",
    "No network calls with your data. The roast is written by rules, not by a model.",
  ],
  ["No telemetry", "No analytics in the CLI, and none on this site."],
  [
    "No account",
    <>
      No sign-up, no API key, no login. Sharing?{" "}
      <code className="whitespace-nowrap text-foreground">--redact</code> hides your prompt text
      first.
    </>,
  ],
]

function Step({ keys, title, children }: { keys: ReactNode; title: string; children: ReactNode }) {
  return (
    <li className="grid content-start gap-5">
      <div className="flex h-16 items-end gap-2">{keys}</div>
      <h3 className="text-2xl font-extrabold tracking-tight md:text-3xl">{title}</h3>
      <p className="max-w-[38ch] text-muted-foreground">{children}</p>
    </li>
  )
}

/** A physical key. The visible glyph is decorative; the label is what assistive tech reads. */
function Key({ children, label, wide }: { children: ReactNode; label: string; wide?: boolean }) {
  return (
    <kbd
      className={`keycap inline-flex h-16 items-center justify-center gap-2 rounded-2xl border border-b-[6px] border-foreground/30 bg-card font-sans text-2xl font-bold text-foreground ${wide ? "px-5" : "w-16"}`}
    >
      <span aria-hidden className="contents">
        {children}
      </span>
      <span className="sr-only">{label}</span>
    </kbd>
  )
}

function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded-md border border-b-2 border-foreground/30 px-1.5 py-0.5 font-sans text-sm font-semibold text-foreground">
      {children}
    </kbd>
  )
}

/** The supported harnesses set like a festival bill: headliners first. */
const LINEUP: { name: string; tier: 1 | 2 | 3; note?: boolean }[] = [
  { name: "Claude Code", tier: 1 },
  { name: "Codex", tier: 1 },
  { name: "OpenCode", tier: 2 },
  { name: "Gemini CLI", tier: 2 },
  { name: "Grok CLI", tier: 2 },
  { name: "pi", tier: 3 },
  { name: "oh-my-pi", tier: 3 },
  { name: "Cursor", tier: 3, note: true },
]

const TIER = {
  1: "text-[clamp(2.75rem,1.2rem+6vw,7rem)] tracking-[-0.035em]",
  2: "text-[clamp(2rem,1rem+3.6vw,4.5rem)] tracking-[-0.03em]",
  3: "text-[clamp(1.5rem,0.9rem+2.2vw,3rem)] tracking-[-0.02em]",
} as const

function Lineup() {
  return (
    <ul className="lineup mt-10 flex flex-wrap items-baseline gap-x-3 gap-y-1 md:gap-x-5 font-extrabold leading-[1.05] md:mt-14">
      {LINEUP.map((a) => (
        <li key={a.name} className={TIER[a.tier]}>
          {a.name}
          {a.note ? (
            <span className="text-muted-foreground">
              <span aria-hidden>*</span>
              <span className="sr-only"> (conversations only, no tokens)</span>
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  )
}

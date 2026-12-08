import { demoReport, PRICING_SOURCE, RUN, usd } from "@agentwrapped/core/browser"
import { createFileRoute, Link } from "@tanstack/react-router"
import { ArrowRightIcon, PlayIcon } from "lucide-react"
import { CodeBlock } from "@/components/code-block"
import { buttonVariants } from "@/components/ui/button"
import { CardPoster } from "@/components/wrapped/card-poster"
import { CUT_LINES } from "@/components/wrapped/cut-list"
import { site } from "@/site"

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Agent Wrapped: your year with coding agents" },
      { name: "description", content: site.description },
    ],
  }),
  component: Home,
})

// Synthetic, seeded data: the same card on the server and in the browser.
const demo = demoReport(2026)
const demoCuts = new Map(demo.cutListAll.map((c) => [c.id, c]))

const WATCH_SAMPLE = `$ ${RUN} watch
sonnet-4-5 · 182.4k context · 5m cache
● WARM   expires in 3:12
  Next message now:  ~$0.05
  After it goes cold: ~$0.68`

function Home() {
  return (
    <>
      <section className="container-page grid items-center gap-12 pt-10 pb-16 md:grid-cols-[1fr_minmax(0,26rem)] md:gap-16 md:pt-16 md:pb-24">
        <div className="grid gap-6">
          <h1 className="text-display font-extrabold">Your year with coding agents, itemized.</h1>
          <p className="max-w-[56ch] text-lg text-muted-foreground">
            One command reads your Claude Code, Codex and Cursor logs on this machine and hands you
            a card worth posting and a cut list worth reading: what you spent, where it went, and
            what to stop doing.
          </p>
          <CodeBlock code={site.install} label="Terminal" className="max-w-md" />
          <div className="flex flex-wrap gap-3">
            <Link to="/card" className={buttonVariants({ size: "lg" })}>
              Make your card
              <ArrowRightIcon data-icon="inline-end" aria-hidden />
            </Link>
            <Link
              to="/story"
              search={{ demo: true }}
              className={buttonVariants({ size: "lg", variant: "outline" })}
            >
              <PlayIcon data-icon="inline-start" aria-hidden />
              Watch the demo year
            </Link>
          </div>
          <p className="text-sm text-muted-foreground">
            Runs with <code>bunx</code> or <code>npx</code>. Nothing leaves your machine: no network
            calls, no telemetry, no API key.
          </p>
        </div>
        <figure className="grid gap-4">
          <CardPoster
            report={demo}
            className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-6 motion-safe:duration-300"
          />
          <figcaption className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm text-muted-foreground">Demo card, synthetic data.</span>
            <a href="#cut-list" className="text-sm font-medium underline underline-offset-4">
              What the cut list checks
            </a>
          </figcaption>
        </figure>
      </section>

      <section id="cut-list" className="scroll-mt-20 border-t">
        <div className="container-page grid gap-10 py-16 md:py-24">
          <div className="grid max-w-[60ch] gap-3">
            <h2 className="text-4xl font-bold tracking-tight">The cut list</h2>
            <p className="text-lg text-muted-foreground">
              Six checks, five lines on your card. Each line gets a dollar figure and one thing to
              do, or says plainly that your logs can't show it. Numbers below are from the demo.
            </p>
          </div>
          <ol className="divide-y border-y">
            {CUT_LINES.map((line) => {
              const d = demoCuts.get(line.id)
              return (
                <li
                  key={line.id}
                  className="grid gap-x-10 gap-y-2 py-6 md:grid-cols-[minmax(0,16rem)_1fr]"
                >
                  <div className="grid content-start gap-1">
                    <h3 className="text-xl font-semibold">{line.title}</h3>
                    {d?.measurable ? (
                      <p
                        data-numeric
                        className="font-sans text-2xl font-bold tabular-nums text-foreground"
                      >
                        {d.dollars ? usd(d.dollars) : "$0"}
                      </p>
                    ) : null}
                  </div>
                  <div className="grid gap-2">
                    <p className="max-w-[64ch]">{line.measures}</p>
                    {d?.measurable ? (
                      <p className="max-w-[64ch] text-muted-foreground">
                        <span className="font-medium text-foreground">Demo action: </span>
                        {d.action.replaceAll("`", "")}
                      </p>
                    ) : null}
                  </div>
                </li>
              )
            })}
          </ol>
        </div>
      </section>

      <section className="border-t">
        <div className="container-page grid gap-10 py-16 md:grid-cols-2 md:py-24">
          <div className="grid content-start gap-3">
            <h2 className="text-4xl font-bold tracking-tight">Is the cache still warm?</h2>
            <p className="max-w-[52ch] text-lg text-muted-foreground">
              Claude Code caches your conversation for 5 minutes or an hour. Come back after it
              expires and the next message pays to write everything again.{" "}
              <code className="text-foreground">{RUN} watch</code> counts down the cache on your
              active session and tells you what the next message will cost.
            </p>
          </div>
          <figure className="grid gap-2">
            <pre className="overflow-x-auto rounded-2xl border bg-muted/40 p-5 text-sm leading-relaxed">
              <code>{WATCH_SAMPLE}</code>
            </pre>
            <figcaption className="text-sm text-muted-foreground">
              Example output, synthetic session.
            </figcaption>
          </figure>
        </div>
      </section>

      <section id="privacy" className="scroll-mt-20 border-t">
        <div className="container-page grid gap-10 py-16 md:grid-cols-2 md:py-24">
          <div className="grid content-start gap-3">
            <h2 className="text-4xl font-bold tracking-tight">Nothing leaves your machine</h2>
            <p className="max-w-[52ch] text-lg text-muted-foreground">
              Your logs hold your prompts, your code and sometimes your secrets. So the tool never
              sends them anywhere.
            </p>
          </div>
          <ul className="grid gap-4 [&>li]:border-t [&>li]:pt-4">
            <li>
              <strong className="font-semibold">Read-only, offline.</strong> The CLI opens log files
              for reading and makes no network calls. No telemetry, no account, no API key. The
              roast is written by rules, not a model.
            </li>
            <li>
              <strong className="font-semibold">Your card stays in your browser.</strong> On the
              card page, the JSON you drop is read and drawn on this page. It is never uploaded, and
              this site runs no analytics.
            </li>
            <li>
              <strong className="font-semibold">You choose what to share.</strong>{" "}
              <code>--redact</code> removes prompt text from the JSON. The card shows totals, hours
              and your most-repeated prompt, and nothing else.
            </li>
            <li>
              <strong className="font-semibold">Supported log formats.</strong> The CLI reads Claude
              Code session logs and Codex rollouts (JSONL, including compressed Codex rollouts). It
              reads conversation and model metadata from Cursor’s local SQLite databases. Cursor
              token counts and costs are unavailable from those files.
            </li>
          </ul>
        </div>
      </section>

      <section className="border-t">
        <div className="container-page grid gap-6 py-16 md:grid-cols-[1fr_auto] md:items-end md:py-20">
          <div className="grid gap-3">
            <h2 className="text-4xl font-bold tracking-tight">Make yours</h2>
            <p className="max-w-[60ch] text-muted-foreground">
              Run <code className="text-foreground">{RUN} --json &gt; wrapped.json</code>, then drop
              the file on the card page. Or skip the browser:{" "}
              <code className="text-foreground">{RUN} --open</code> writes the card as a single HTML
              file.
            </p>
            <p className="text-sm text-muted-foreground">
              Dollar figures are estimates at API list prices from the{" "}
              <a href={PRICING_SOURCE.url} className="underline">
                {PRICING_SOURCE.name}
              </a>{" "}
              snapshot of {PRICING_SOURCE.date}. On a subscription you paid a flat fee; the figure
              shows what the same work costs on the API. Cursor keeps no token counts on disk, so it
              shows up in conversations, not dollars.
            </p>
          </div>
          <Link to="/card" className={buttonVariants({ size: "lg" })}>
            Make your card
            <ArrowRightIcon data-icon="inline-end" aria-hidden />
          </Link>
        </div>
      </section>
    </>
  )
}

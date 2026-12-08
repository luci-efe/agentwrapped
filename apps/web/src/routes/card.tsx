import {
  type CardSize,
  demoReport,
  RUN,
  renderCardSvg,
  validateReport,
  type WrappedReport,
} from "@agentwrapped/core/browser"
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router"
import { FileJsonIcon, PlayIcon, RotateCcwIcon, UploadIcon } from "lucide-react"
import { type DragEvent, useEffect, useId, useRef, useState } from "react"
import { CodeBlock } from "@/components/code-block"
import { ErrorState } from "@/components/states"
import { Button, buttonVariants } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { CardPoster, DownloadCardButton } from "@/components/wrapped/card-poster"
import { CutListView } from "@/components/wrapped/cut-list"
import { cn } from "@/lib/utils"

type Search = { size?: CardSize; demo?: boolean }

export const Route = createFileRoute("/card")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    size: s.size === "landscape" ? "landscape" : undefined,
    demo: s.demo === true || s.demo === "true" || s.demo === 1 || s.demo === "1" ? true : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Make your card · Agent Wrapped" },
      {
        name: "description",
        content:
          "Drop the JSON from agentwrapped and export your year card as a PNG. Nothing is uploaded.",
      },
    ],
  }),
  component: CardPage,
})

const MAX_BYTES = 5 * 1024 * 1024

type State =
  | { kind: "empty" }
  | { kind: "loading"; name: string }
  | { kind: "error"; message: string; pasted?: boolean }
  | { kind: "done"; report: WrappedReport; source: string }

/** Parse and check a report. Rendering both cards once catches shapes the validator missed. */
function parseReport(
  text: string,
): { ok: true; report: WrappedReport } | { ok: false; error: string } {
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    return {
      ok: false,
      error: `That isn't valid JSON. Run \`${RUN} --json > wrapped.json\` and drop that file.`,
    }
  }
  const v = validateReport(json)
  if (!v.ok) return v
  try {
    renderCardSvg(v.report, { size: "portrait" })
    renderCardSvg(v.report, { size: "landscape" })
  } catch {
    return {
      ok: false,
      error: "The report has an unexpected shape. Make it again with the latest agentwrapped.",
    }
  }
  return v
}

function CardPage() {
  const { size = "portrait", demo } = Route.useSearch()
  const navigate = useNavigate({ from: "/card" })
  const [state, setState] = useState<State>({ kind: "empty" })
  const [pasted, setPasted] = useState("")

  useEffect(() => {
    if (demo) setState({ kind: "done", report: demoReport(2026), source: "Demo data (synthetic)" })
    else setState((s) => (s.kind === "done" && s.source.startsWith("Demo") ? { kind: "empty" } : s))
  }, [demo])

  async function readFile(file: File) {
    if (file.size > MAX_BYTES) {
      setState({
        kind: "error",
        message: `${file.name} is ${(file.size / 1e6).toFixed(1)} MB. A report is a few KB: drop the output of \`${RUN} --json\`, not a raw log.`,
      })
      return
    }
    setState({ kind: "loading", name: file.name })
    const text = await file.text()
    const r = parseReport(text)
    setState(
      r.ok
        ? { kind: "done", report: r.report, source: file.name }
        : { kind: "error", message: r.error },
    )
  }

  function submitPasted() {
    const bytes = new Blob([pasted]).size
    const r: ReturnType<typeof parseReport> =
      bytes > MAX_BYTES
        ? {
            ok: false,
            error: `That is ${(bytes / 1e6).toFixed(1)} MB. A report is a few KB: paste the output of \`${RUN} --json\`, not a raw log.`,
          }
        : parseReport(pasted)
    setState(
      r.ok
        ? { kind: "done", report: r.report, source: "Pasted JSON" }
        : { kind: "error", message: r.error, pasted: true },
    )
    // The error renders above the drop zone, out of view from the paste box: bring it into view.
    if (!r.ok)
      requestAnimationFrame(() =>
        document.getElementById("card-error")?.scrollIntoView({ block: "center" }),
      )
  }

  function reset() {
    setState({ kind: "empty" })
    navigate({ search: (s) => ({ ...s, demo: undefined, size: undefined }) })
  }

  return (
    <div className="container-page grid gap-10 pt-10 pb-8 md:pt-14">
      <header className="grid max-w-[64ch] gap-3">
        <h1 className="text-4xl font-extrabold tracking-tight md:text-5xl">Make your card</h1>
        <p className="text-lg text-muted-foreground">
          Drop the JSON from <code className="whitespace-nowrap text-foreground">{RUN} --json</code>
          . It is read and drawn right here in your browser, then exported as a PNG. Nothing is
          uploaded.
        </p>
      </header>

      <div aria-live="polite" aria-busy={state.kind === "loading"} className="grid gap-10">
        {state.kind === "done" ? (
          <Result
            report={state.report}
            source={state.source}
            size={size}
            onSize={(s) =>
              navigate({
                search: (p) => ({ ...p, size: s === "portrait" ? undefined : s }),
                replace: true,
              })
            }
            onReset={reset}
          />
        ) : state.kind === "loading" ? (
          <LoadingCard name={state.name} />
        ) : (
          <div className="grid gap-6">
            {state.kind === "error" ? (
              <div id="card-error">
                <ErrorState
                  title={state.pasted ? "That JSON didn't work" : "That file didn't work"}
                  description={state.message.replaceAll("`", "")}
                  onRetry={reset}
                />
              </div>
            ) : null}
            <DropZone onFile={readFile} />
            <div className="grid gap-8 md:grid-cols-2">
              <div className="grid content-start gap-3">
                <h2 className="text-xl font-semibold">No file yet?</h2>
                <p className="text-muted-foreground">
                  Run this, then drop <code>wrapped.json</code> above.
                </p>
                <CodeBlock code={`${RUN} --json > wrapped.json`} label="Terminal" />
                <p className="text-sm text-muted-foreground">
                  Add <code>--redact</code> to leave prompt text out, or{" "}
                  <Link to="/card" search={{ demo: true }} className="underline">
                    try it with demo data
                  </Link>
                  .
                </p>
              </div>
              <PasteBox
                value={pasted}
                onChange={setPasted}
                onSubmit={submitPasted}
                invalid={state.kind === "error" && !!state.pasted}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function DropZone({ onFile }: { onFile: (f: File) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const hintId = useId()
  function onDrop(e: DragEvent) {
    e.preventDefault()
    setOver(false)
    const f = e.dataTransfer.files[0]
    if (f) onFile(f)
  }
  return (
    <section
      aria-label="Drop your report"
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
      className={cn(
        "grid justify-items-center gap-4 rounded-2xl border-2 border-dashed px-6 py-14 text-center transition-colors duration-(--duration-fast)",
        over ? "border-primary bg-primary/5" : "border-input/60",
      )}
    >
      <span className="grid size-14 place-items-center rounded-2xl bg-muted text-primary">
        <FileJsonIcon className="size-7" aria-hidden />
      </span>
      <div className="grid gap-1">
        <p className="text-xl font-semibold">Drop wrapped.json here</p>
        <p id={hintId} className="text-muted-foreground">
          or pick it from your files. JSON only, read in this tab.
        </p>
      </div>
      <input
        ref={input}
        type="file"
        accept="application/json,.json"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) onFile(f)
          e.target.value = ""
        }}
      />
      <Button size="lg" onClick={() => input.current?.click()} aria-describedby={hintId}>
        <UploadIcon data-icon="inline-start" aria-hidden />
        Choose file
      </Button>
    </section>
  )
}

function PasteBox({
  value,
  onChange,
  onSubmit,
  invalid,
}: {
  value: string
  onChange: (v: string) => void
  onSubmit: () => void
  invalid: boolean
}) {
  const id = useId()
  return (
    <form
      className="grid content-start gap-3"
      onSubmit={(e) => {
        e.preventDefault()
        onSubmit()
      }}
    >
      <Label htmlFor={id} className="text-xl font-semibold">
        Or paste it
      </Label>
      <Textarea
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder='{"schema": "agentwrapped/v1", …}'
        spellCheck={false}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? "card-error" : undefined}
        className="max-h-64 min-h-32 overflow-auto font-mono text-sm"
      />
      <Button
        type="submit"
        variant="outline"
        disabled={!value.trim()}
        className="justify-self-start"
      >
        Make the card
      </Button>
    </form>
  )
}

function LoadingCard({ name }: { name: string }) {
  return (
    <div className="grid gap-8 md:grid-cols-[minmax(0,26rem)_1fr]">
      <Skeleton className="aspect-[1080/1350] w-full rounded-2xl" />
      <div className="grid content-start gap-3">
        <p className="text-muted-foreground">Reading {name}…</p>
        <Skeleton className="h-11 w-64" />
        <Skeleton className="h-4 w-4/5" />
        <Skeleton className="h-4 w-3/5" />
      </div>
    </div>
  )
}

function Result({
  report,
  source,
  size,
  onSize,
  onReset,
}: {
  report: WrappedReport
  source: string
  size: CardSize
  onSize: (s: CardSize) => void
  onReset: () => void
}) {
  return (
    <div className="grid gap-12">
      <div className="grid items-start gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,20rem)] md:gap-12">
        <div className="grid gap-4">
          <Tabs value={size} onValueChange={(v) => onSize(v as CardSize)}>
            <TabsList aria-label="Card size">
              <TabsTrigger value="portrait">
                Portrait<span className="hidden sm:inline"> 1080 × 1350</span>
              </TabsTrigger>
              <TabsTrigger value="landscape">
                Landscape<span className="hidden sm:inline"> 1200 × 630</span>
              </TabsTrigger>
            </TabsList>
          </Tabs>
          <CardPoster
            key={size}
            report={report}
            size={size}
            className={size === "portrait" ? "max-w-[30rem]" : "max-w-[48rem]"}
          />
        </div>
        <aside className="grid content-start gap-4 md:sticky md:top-24">
          <DownloadCardButton report={report} size={size} className="w-full" />
          <Link
            to="/story"
            search={source.startsWith("Demo") ? { demo: true } : {}}
            onClick={() => {
              try {
                sessionStorage.setItem("agentwrapped:report", JSON.stringify(report))
              } catch {}
            }}
            className={buttonVariants({ variant: "outline", size: "lg", className: "w-full" })}
          >
            <PlayIcon data-icon="inline-start" aria-hidden />
            Watch your year
          </Link>
          <p className="text-sm text-muted-foreground">
            From {source}. Exported in this tab; nothing was uploaded.
          </p>
          <button
            type="button"
            onClick={onReset}
            className={buttonVariants({ variant: "ghost", className: "justify-self-start" })}
          >
            <RotateCcwIcon data-icon="inline-start" aria-hidden />
            Use another file
          </button>
        </aside>
      </div>

      {report.roast.length > 1 ? (
        <section className="grid gap-4">
          <h2 className="text-3xl font-bold tracking-tight">The roast</h2>
          <ul className="grid gap-3 text-lg">
            {report.roast.map((line) => (
              <li key={line} className="max-w-[64ch]">
                {line}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="grid gap-4">
        <h2 className="text-3xl font-bold tracking-tight">Your cut list</h2>
        <CutListView lines={report.cutListAll} />
        {report.notes.length ? (
          <ul className="grid gap-1 text-sm text-muted-foreground">
            {report.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        ) : null}
      </section>
    </div>
  )
}

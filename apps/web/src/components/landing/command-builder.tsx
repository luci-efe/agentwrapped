import { CheckIcon, CopyIcon, PlusIcon } from "lucide-react"
import { Fragment, useEffect, useId, useRef, useState } from "react"
import { toast } from "sonner"
import { site } from "@/site"

const RUNNERS = [
  { id: "npx", label: "npx", hint: "Needs Node 22 or newer.", command: site.npx },
  { id: "bunx", label: "bunx", hint: "Needs Bun.", command: site.bunx },
  { id: "pnpm", label: "pnpm", hint: "Needs pnpm.", command: site.pnpm },
  { id: "yarn", label: "yarn", hint: "Needs Yarn 2 or newer.", command: site.yarn },
] as const
type Runner = (typeof RUNNERS)[number]["id"]

/** The flags that matter, in the order people reach for them. */
const FLAGS = [
  {
    flag: "--plan max200",
    what: "Puts the API-price total next to your flat subscription, here Claude Max at $200 a month.",
  },
  { flag: "--humans-only", what: "Leaves out sessions that scripts, SDKs and bots started." },
  { flag: "--redact", what: "Hides your prompt text, so nothing you typed shows up in an image." },
  { flag: "--no-share", what: "Skips saving the PNG share card deck to your Desktop." },
  { flag: "--json", what: "Prints the whole report as JSON instead of the story." },
] as const

/**
 * The signature move: the command is the hero. Pick npx or bunx, tap flags to add them,
 * copy the exact line you will paste.
 */
export function CommandBuilder() {
  const [runner, setRunner] = useState<Runner>("npx")
  const [flags, setFlags] = useState<string[]>([])
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const groupName = useId()
  const flagsTitle = useId()

  useEffect(() => () => clearTimeout(timer.current), [])

  const activeRunner = RUNNERS.find((r) => r.id === runner) ?? RUNNERS[0]
  const base = activeRunner.command
  // Flags keep the list order, whatever order they were tapped in.
  const chosen = FLAGS.filter((f) => flags.includes(f.flag)).map((f) => f.flag)
  const command = [base, ...chosen].join(" ")

  function toggle(flag: string) {
    setFlags((cur) => (cur.includes(flag) ? cur.filter((f) => f !== flag) : [...cur, flag]))
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(command)
      setCopied(true)
      toast.success("Copied. Paste it in your terminal.")
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.error("Could not copy. Select the command and copy it by hand.")
    }
  }

  return (
    <div className="grid gap-10">
      <div className="grid gap-3">
        <fieldset className="flex flex-wrap items-center gap-3">
          <legend className="sr-only">Run it with</legend>
          <div className="inline-flex rounded-full border border-input p-1">
            {RUNNERS.map((r) => (
              <label
                key={r.id}
                className="relative inline-flex h-9 cursor-pointer items-center rounded-full px-4 font-mono text-sm font-medium text-muted-foreground transition-colors duration-(--duration-fast) hover:text-foreground has-checked:bg-foreground has-checked:text-background has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring pointer-coarse:h-11"
              >
                <input
                  type="radio"
                  name={groupName}
                  value={r.id}
                  checked={runner === r.id}
                  onChange={() => setRunner(r.id)}
                  className="sr-only"
                />
                {r.label}
              </label>
            ))}
          </div>
          <span className="text-sm text-muted-foreground">
            {activeRunner.hint} Nothing to install.
          </span>
        </fieldset>

        <div className="command-slab flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[1.75rem] bg-primary p-2 pt-3 pl-5 text-primary-foreground md:flex-nowrap md:rounded-[2.25rem] md:p-3 md:pl-8">
          <code
            aria-live="polite"
            className="min-w-0 basis-full py-2 md:basis-auto md:flex-1 font-mono text-[clamp(1.25rem,0.75rem+2.4vw,2.75rem)] leading-tight font-semibold tracking-[-0.02em] break-words"
          >
            {/* Tokens never break inside (not even at the hyphen in agent-wrapped), only between, and $ stays with the runner. */}
            {[...base.split(" "), ...chosen].map((token, i) => (
              <Fragment key={token}>
                {i ? " " : ""}
                <span className="whitespace-nowrap">
                  {i === 0 ? (
                    <span aria-hidden className="opacity-70 select-none">
                      ${" "}
                    </span>
                  ) : null}
                  {token}
                </span>
              </Fragment>
            ))}
          </code>
          <button
            type="button"
            onClick={copy}
            className="inline-flex h-12 w-full shrink-0 items-center justify-center gap-2 md:ml-auto md:w-auto rounded-[1.25rem] bg-primary-foreground px-5 text-base font-bold text-primary transition-transform duration-(--duration-fast) active:translate-y-px md:h-16 md:rounded-[1.6rem] md:px-8 md:text-lg"
          >
            {copied ? (
              <CheckIcon aria-hidden className="size-5" />
            ) : (
              <CopyIcon aria-hidden className="size-5" />
            )}
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      </div>

      <section aria-labelledby={flagsTitle} className="grid gap-5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <h2 id={flagsTitle} className="text-2xl font-extrabold tracking-tight md:text-3xl">
            Flags that matter
          </h2>
          <p className="text-muted-foreground">Tap one to add it to the command.</p>
        </div>
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {FLAGS.map((f) => {
            const on = flags.includes(f.flag)
            return (
              <li key={f.flag} className="grid">
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(f.flag)}
                  className="group grid h-full grid-cols-[1fr_auto] content-start gap-x-4 gap-y-1.5 rounded-2xl border border-border bg-card/40 p-4 text-left transition-colors duration-(--duration-fast) hover:border-input hover:bg-accent aria-pressed:border-primary aria-pressed:bg-primary/10 md:p-5"
                >
                  <span className="font-mono text-lg font-semibold text-foreground">{f.flag}</span>
                  <span
                    aria-hidden
                    className="grid size-7 place-items-center rounded-full border border-input text-muted-foreground group-aria-pressed:border-primary group-aria-pressed:bg-primary group-aria-pressed:text-primary-foreground"
                  >
                    {on ? <CheckIcon className="size-4" /> : <PlusIcon className="size-4" />}
                  </span>
                  <span className="col-span-2 text-muted-foreground">{f.what}</span>
                </button>
              </li>
            )
          })}
          <li className="grid content-center rounded-2xl border border-dashed p-4 text-muted-foreground md:p-5">
            <p>
              Everything else:{" "}
              <code className="whitespace-nowrap text-foreground">{base} --help</code>
            </p>
          </li>
        </ul>
      </section>
    </div>
  )
}

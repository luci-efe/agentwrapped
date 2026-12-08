import { type CutLine, usd } from "@agentwrapped/core/browser"
import type { ReactNode } from "react"

/** Engine copy marks commands with backticks; show them as code. */
export function withCode(text: string): ReactNode[] {
  return text.split("`").map((part, i) => {
    if (i % 2 === 0) return part
    return (
      // biome-ignore lint/suspicious/noArrayIndexKey: split parts are stable for a given string
      <code key={i} className="rounded bg-muted px-1 py-0.5 text-[0.9em]">
        {part}
      </code>
    )
  })
}

/** How each line is measured, for the landing page. Titles match the engine's. */
export const CUT_LINES: { id: CutLine["id"]; title: string; measures: string }[] = [
  {
    id: "stale-sessions",
    title: "Sessions to close",
    measures:
      "Long sessions re-read their whole history on every turn. We price the turns after a session went past the point where a fresh start with a short summary would have been cheaper.",
  },
  {
    id: "priciest-model",
    title: "Priciest model",
    measures:
      "Your share of turns on the most expensive model you use, and what the small ones (short replies, quick edits) would have cost on the next model down.",
  },
  {
    id: "setup-overhead",
    title: "Setup re-read every turn",
    measures:
      "System prompt, CLAUDE.md, tool schemas, MCP and skill metadata ride along on every turn. We count it, and name the MCP servers you configured but never called.",
  },
  {
    id: "cache-cliff",
    title: "Cache cliffs",
    measures:
      "Messages sent after the prompt cache expired (5 minutes or 1 hour), so the whole context was written again at full price. With the dollars for each one.",
  },
  {
    id: "finished-subagents",
    title: "Polling finished subagents",
    measures:
      "Checks on a subagent after it had already reported back. Each one is a paid turn that learns nothing new.",
  },
  {
    id: "unused-skills",
    title: "Skills never used",
    measures:
      "Skills listed to the model in your sessions that it never called. Their descriptions still cost tokens every turn.",
  },
]

/** A report's cut list: the number, the sentence with the evidence, and the one action. */
export function CutListView({ lines }: { lines: CutLine[] }) {
  return (
    <ol className="divide-y border-y">
      {lines.map((c) => (
        <li key={c.id} className="grid gap-x-8 gap-y-1 py-5 md:grid-cols-[9rem_1fr]">
          <p
            data-numeric
            className={
              c.measurable && c.dollars
                ? "font-sans text-2xl font-bold tabular-nums text-foreground"
                : "font-mono text-sm text-muted-foreground"
            }
          >
            {c.measurable ? (c.dollars ? usd(c.dollars) : "$0") : "Not measured"}
          </p>
          <div className="grid gap-1.5">
            <h3 className="text-lg font-semibold">{c.title}</h3>
            <p className="max-w-[68ch] text-muted-foreground">{withCode(c.headline)}</p>
            {c.measurable && c.action !== "No action." ? (
              <p className="max-w-[68ch]">
                <span className="font-medium">Do this: </span>
                {withCode(c.action)}
              </p>
            ) : null}
          </div>
        </li>
      ))}
    </ol>
  )
}

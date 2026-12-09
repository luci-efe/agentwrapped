import { CheckIcon, CopyIcon } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

/**
 * Code or command with a copy button. The label names the language or shell.
 * Copy works by keyboard, announces through the toast, and the icon confirms for 2s.
 */
export function CodeBlock({
  code,
  label,
  className,
}: {
  code: string
  label?: string
  className?: string
}) {
  const [copied, setCopied] = useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      toast.success("Copied to clipboard")
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.error("Could not copy. Select the text and copy it by hand.")
    }
  }

  const button = (
    <Button
      variant="ghost"
      size={label ? "icon-sm" : "icon"}
      onClick={copy}
      aria-label={copied ? "Copied" : "Copy code"}
      className={label ? "-mr-1.5" : "absolute top-1.5 right-1.5"}
    >
      {copied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
    </Button>
  )

  return (
    <figure
      className={cn(
        "group relative overflow-hidden rounded-lg border bg-muted/60 text-sm dark:bg-muted/40",
        className,
      )}
    >
      {label ? (
        <figcaption className="flex h-9 items-center justify-between border-b px-3 font-mono text-xs text-muted-foreground">
          {label}
          {button}
        </figcaption>
      ) : null}
      <pre className={cn("overflow-x-auto p-3 leading-relaxed", !label && "pr-12")}>
        <code>{code}</code>
      </pre>
      {label ? null : button}
    </figure>
  )
}

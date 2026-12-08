import { type CardSize, renderCardSvg, type WrappedReport } from "@agentwrapped/core/browser"
import { DownloadIcon } from "lucide-react"
import { useMemo, useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { downloadCard } from "@/lib/card-export"
import { cn } from "@/lib/utils"

/** The card itself, as inline SVG. Page fonts apply; the SVG carries its own text alternative. */
export function CardPoster({
  report,
  size = "portrait",
  className,
}: {
  report: WrappedReport
  size?: CardSize
  className?: string
}) {
  const svg = useMemo(() => renderCardSvg(report, { size }), [report, size])
  return (
    <div
      className={cn(
        "overflow-hidden rounded-2xl border border-white/10 shadow-[0_24px_60px_-30px_oklch(0_0_0/0.7)] [&>svg]:block [&>svg]:h-auto [&>svg]:w-full",
        className,
      )}
      // biome-ignore lint/security/noDangerouslySetInnerHtml: SVG built by renderCardSvg, every value escaped
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  )
}

const LABEL: Record<CardSize, string> = {
  portrait: "Download PNG, 1080 × 1350",
  landscape: "Download PNG, 1200 × 630",
}

/** The share action: the primary button on every screen (DESIGN.md, agentwrapped). */
export function DownloadCardButton({
  report,
  size,
  variant = "default",
  className,
}: {
  report: WrappedReport
  size: CardSize
  variant?: "default" | "outline"
  className?: string
}) {
  const [busy, setBusy] = useState(false)
  async function go() {
    setBusy(true)
    try {
      const name = await downloadCard(report, size)
      toast.success(`Saved ${name}`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "PNG export failed. Try again.")
    } finally {
      setBusy(false)
    }
  }
  return (
    <Button size="lg" variant={variant} onClick={go} disabled={busy} className={className}>
      {busy ? (
        <Spinner data-icon="inline-start" />
      ) : (
        <DownloadIcon data-icon="inline-start" aria-hidden />
      )}
      {busy ? "Exporting…" : LABEL[size]}
    </Button>
  )
}

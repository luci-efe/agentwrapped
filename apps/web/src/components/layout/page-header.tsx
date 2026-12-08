import type { ReactNode } from "react"

/** Title block for a page. One h1 per page. The lede is optional and stays under 70 characters a line. */
export function PageHeader({
  title,
  lede,
  actions,
}: {
  title: string
  lede?: ReactNode
  actions?: ReactNode
}) {
  return (
    <div className="flex flex-col gap-4 pt-12 pb-10 md:pt-20 md:pb-14">
      <h1 className="text-display font-semibold">{title}</h1>
      {lede ? <p className="max-w-[60ch] text-lg text-muted-foreground">{lede}</p> : null}
      {actions ? <div className="flex flex-wrap gap-3 pt-2">{actions}</div> : null}
    </div>
  )
}

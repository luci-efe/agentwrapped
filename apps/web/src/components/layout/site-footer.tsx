import { Mark } from "@/components/layout/site-header"
import { site } from "@/site"

export function SiteFooter() {
  return (
    <footer className="border-t">
      <div className="container-page flex flex-col gap-4 py-10 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
        <p className="flex items-center gap-2.5">
          <Mark className="size-4" />
          <span>
            <span className="font-semibold text-foreground">{site.name}</span> is open source under
            the MIT license.
          </span>
        </p>
        <a
          href={site.repoUrl}
          className="inline-flex min-h-11 items-center font-medium text-foreground underline decoration-primary decoration-2 underline-offset-4 hover:decoration-foreground sm:min-h-8"
        >
          github.com/luci-efe/agentwrapped
        </a>
      </div>
    </footer>
  )
}

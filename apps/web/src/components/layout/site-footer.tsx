import { site } from "@/site"

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t">
      <div className="container-page flex flex-col gap-2 py-8 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
        <p>{site.description}</p>
        <p>
          Open source.{" "}
          <a href={site.repoUrl} className="underline underline-offset-4 hover:text-foreground">
            Source code
          </a>
        </p>
      </div>
    </footer>
  )
}

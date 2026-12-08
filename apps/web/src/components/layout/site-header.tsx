import { Link } from "@tanstack/react-router"
import { ThemeToggle } from "@/components/theme-toggle"
import { site } from "@/site"

const linkClass =
  "inline-flex h-9 items-center rounded-md px-3 text-sm text-muted-foreground transition-colors duration-(--duration-fast) hover:text-foreground hover:bg-accent pointer-coarse:h-11 data-[status=active]:text-foreground data-[status=active]:font-medium"

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
      <div className="container-page flex h-14 items-center gap-4">
        <Link
          to="/"
          className="-mx-2 flex h-11 items-center gap-2 rounded-md px-2 font-heading font-semibold tracking-tight"
        >
          <span aria-hidden className="size-3 rounded-[3px] bg-primary" />
          {site.name}
        </Link>
        <nav aria-label="Main" className="ml-auto hidden md:block">
          <ul className="flex items-center gap-1">
            {site.nav.map((item) => (
              <li key={item.to}>
                <Link
                  to={item.to}
                  className={linkClass}
                  activeOptions={{ exact: true, includeSearch: false }}
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="ml-auto md:ml-0">
          <ThemeToggle />
        </div>
      </div>
      {/* Mobile: the same links in a second row that scrolls sideways. No hamburger for 4 or fewer links. */}
      <nav aria-label="Main" className="border-t md:hidden">
        <ul className="container-page flex gap-1 overflow-x-auto py-1 [scrollbar-width:none]">
          {site.nav.map((item) => (
            <li key={item.to} className="shrink-0">
              <Link
                to={item.to}
                className={linkClass}
                activeOptions={{ exact: true, includeSearch: false }}
              >
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  )
}

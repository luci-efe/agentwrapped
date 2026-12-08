import { Link } from "@tanstack/react-router"
import { ThemeToggle } from "@/components/theme-toggle"
import { site } from "@/site"

const linkClass =
  "inline-flex h-9 shrink-0 items-center rounded-md px-3 text-sm text-muted-foreground transition-colors duration-(--duration-fast) hover:bg-accent hover:text-foreground pointer-coarse:h-11"

/** One page, so the nav is in-page anchors plus the source. Phone: a second row, never a hamburger. */
function NavLinks() {
  return (
    <>
      {site.nav.map((item) => (
        <li key={item.href} className="shrink-0">
          <a href={item.href} className={linkClass}>
            {item.label}
          </a>
        </li>
      ))}
      <li className="shrink-0">
        <a href={site.repoUrl} className={linkClass}>
          GitHub
        </a>
      </li>
    </>
  )
}

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/75">
      <div className="container-page flex h-14 items-center gap-4">
        <Link
          to="/"
          className="-mx-2 flex h-11 items-center gap-2.5 rounded-md px-2 font-heading text-lg font-extrabold tracking-tight"
        >
          <Mark />
          {site.name}
        </Link>
        <nav aria-label="Main" className="ml-auto hidden md:block">
          <ul className="flex items-center gap-1">
            <NavLinks />
          </ul>
        </nav>
        <div className="ml-auto md:ml-0">
          <ThemeToggle />
        </div>
      </div>
      <nav aria-label="Main" className="border-t md:hidden">
        <ul className="container-page flex gap-1 overflow-x-auto py-1 [scrollbar-width:none]">
          <NavLinks />
        </ul>
      </nav>
    </header>
  )
}

/** The brand mark: a struck-through bar, the cut list in one glyph. */
export function Mark({ className = "size-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" aria-hidden className={className}>
      <rect width="20" height="20" rx="5" className="fill-primary" />
      <rect x="4" y="9" width="12" height="2.5" rx="1.25" className="fill-primary-foreground" />
    </svg>
  )
}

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
          aria-label={site.name}
          className="-mx-2 flex h-11 items-center rounded-md px-2"
        >
          <img
            src="/logo-light.png"
            alt={site.name}
            width={877}
            height={128}
            className="h-7 w-auto dark:hidden"
          />
          <img
            src="/logo-dark.png"
            alt={site.name}
            width={877}
            height={128}
            className="hidden h-7 w-auto dark:block"
          />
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

/** The brand mark: the magenta terminal squircle icon. */
export function Mark({ className = "size-5" }: { className?: string }) {
  return <img src="/icon.png" alt="" aria-hidden width={512} height={512} className={className} />
}

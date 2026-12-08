import {
  createRootRoute,
  HeadContent,
  Link,
  Outlet,
  Scripts,
  useRouterState,
} from "@tanstack/react-router"
import type { ReactNode } from "react"
import { SiteFooter } from "@/components/layout/site-footer"
import { SiteHeader } from "@/components/layout/site-header"
import { ErrorState } from "@/components/states"
import { ThemeProvider } from "@/components/theme-provider"
import { buttonVariants } from "@/components/ui/button"
import { Toaster } from "@/components/ui/sonner"
import { TooltipProvider } from "@/components/ui/tooltip"
import { site } from "@/site"
import appCss from "../styles.css?url"

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { title: site.name },
      { name: "description", content: site.description },
      { name: "theme-color", content: "#120d0d" },
      { name: "color-scheme", content: "dark light" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
    ],
  }),
  shellComponent: RootDocument,
  component: () => <Outlet />,
  notFoundComponent: NotFound,
  errorComponent: ({ error, reset }) => (
    <div className="container-page py-16">
      <ErrorState
        description={error instanceof Error ? error.message : "The page failed to load."}
        onRetry={reset}
      />
    </div>
  ),
})

function NotFound() {
  return (
    <div className="container-page py-24">
      <p className="font-mono text-sm text-muted-foreground">404</p>
      <h1 className="mt-2 text-4xl font-semibold tracking-tight">This page does not exist</h1>
      <p className="mt-3 max-w-[50ch] text-muted-foreground">
        The link may be old, or the address has a typo.
      </p>
      <Link to="/" className={buttonVariants({ className: "mt-8" })}>
        Go to the home page
      </Link>
    </div>
  )
}

function RootDocument({ children }: { children: ReactNode }) {
  // The story is full screen: no site chrome behind it, so screen readers do not reach it either.
  const story = useRouterState({ select: (s) => s.location.pathname === "/story" })
  return (
    <html lang="en" data-product="agentwrapped" className="dark" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        <ThemeProvider defaultTheme="dark" storageKey="theme">
          <TooltipProvider>
            <a
              href="#main"
              className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-background focus:px-4 focus:py-2 focus:shadow-lg"
            >
              Skip to content
            </a>
            <div className="flex min-h-dvh flex-col">
              {story ? null : <SiteHeader />}
              <main id="main" tabIndex={-1} className="flex-1 outline-none">
                {children}
              </main>
              {story ? null : <SiteFooter />}
            </div>
            <Toaster position="bottom-center" />
          </TooltipProvider>
        </ThemeProvider>
        <Scripts />
      </body>
    </html>
  )
}

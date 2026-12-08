import { ScriptOnce } from "@tanstack/react-router"
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from "react"

// No-flash theme for TanStack Start. Pattern from ui.shadcn.com/docs/dark-mode/tanstack-start:
// an inline script sets the class on <html> before hydration; the provider keeps it in sync.

export type Theme = "light" | "dark" | "system"
type ThemeContextValue = {
  theme: Theme
  resolvedTheme: "light" | "dark"
  setTheme: (theme: Theme) => void
}

const ThemeContext = createContext<ThemeContextValue | null>(null)
const MEDIA = "(prefers-color-scheme: dark)"

function themeScript(storageKey: string, defaultTheme: Theme) {
  return `(function(){try{var t=localStorage.getItem(${JSON.stringify(storageKey)})||${JSON.stringify(defaultTheme)};var r=t==="system"?(matchMedia(${JSON.stringify(MEDIA)}).matches?"dark":"light"):t;var d=document.documentElement;d.classList.remove("light","dark");d.classList.add(r);d.style.colorScheme=r}catch(e){}})()`
}

function resolve(theme: Theme): "light" | "dark" {
  if (theme !== "system") return theme
  return window.matchMedia(MEDIA).matches ? "dark" : "light"
}

function apply(resolved: "light" | "dark") {
  const root = document.documentElement
  root.classList.remove("light", "dark")
  root.classList.add(resolved)
  root.style.colorScheme = resolved
}

export function ThemeProvider({
  children,
  defaultTheme = "system",
  storageKey = "theme",
}: {
  children: ReactNode
  defaultTheme?: Theme
  storageKey?: string
}) {
  const [theme, setThemeState] = useState<Theme>(defaultTheme)
  const [resolvedTheme, setResolved] = useState<"light" | "dark">("light")

  useEffect(() => {
    const stored = (localStorage.getItem(storageKey) as Theme | null) ?? defaultTheme
    setThemeState(stored)
    setResolved(resolve(stored))
  }, [storageKey, defaultTheme])

  useEffect(() => {
    if (theme !== "system") return
    const mq = window.matchMedia(MEDIA)
    const onChange = () => {
      const r = resolve("system")
      setResolved(r)
      apply(r)
    }
    mq.addEventListener("change", onChange)
    return () => mq.removeEventListener("change", onChange)
  }, [theme])

  const setTheme = useCallback(
    (next: Theme) => {
      localStorage.setItem(storageKey, next)
      const r = resolve(next)
      setThemeState(next)
      setResolved(r)
      apply(r)
    },
    [storageKey],
  )

  return (
    <ThemeContext.Provider value={{ theme, resolvedTheme, setTheme }}>
      <ScriptOnce>{themeScript(storageKey, defaultTheme)}</ScriptOnce>
      {children}
    </ThemeContext.Provider>
  )
}

export function useTheme() {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error("useTheme must be used inside <ThemeProvider>")
  return ctx
}

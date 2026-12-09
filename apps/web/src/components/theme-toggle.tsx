import { MoonIcon, SunIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useTheme } from "./theme-provider"

/** One button that toggles between light and dark. */
export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme()
  const isDark = resolvedTheme === "dark"
  const next = isDark ? "light" : "dark"
  const Icon = isDark ? MoonIcon : SunIcon
  const text = isDark ? "Switch to light mode" : "Switch to dark mode"
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button variant="ghost" size="icon" aria-label={text} onClick={() => setTheme(next)} />
        }
      >
        <Icon aria-hidden />
      </TooltipTrigger>
      <TooltipContent>{text}</TooltipContent>
    </Tooltip>
  )
}

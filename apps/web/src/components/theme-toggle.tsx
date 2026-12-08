import { MonitorIcon, MoonIcon, SunIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { type Theme, useTheme } from "./theme-provider"

const order: Theme[] = ["light", "dark", "system"]
const label: Record<Theme, string> = { light: "Light", dark: "Dark", system: "System" }

/** One button that cycles light, dark, system. The label says the current state and the next one. */
export function ThemeToggle() {
  const { theme, setTheme } = useTheme()
  const next = order[(order.indexOf(theme) + 1) % order.length]
  const Icon = theme === "light" ? SunIcon : theme === "dark" ? MoonIcon : MonitorIcon
  const text = `Theme: ${label[theme]}. Switch to ${label[next].toLowerCase()}`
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

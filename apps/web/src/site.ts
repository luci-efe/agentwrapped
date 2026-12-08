/** Product identity and navigation in one place. */
import { RUN } from "@agentwrapped/core/browser"

export const site = {
  name: "Agent Wrapped",
  shortName: "Agent Wrapped",
  description: "Your year with coding agents, from the logs on your machine. Nothing leaves it.",
  repoUrl: "https://github.com/luci-efe/agentwrapped",
  install: RUN,
  nav: [
    { to: "/", label: "Overview" },
    { to: "/card", label: "Make your card" },
  ],
} as const

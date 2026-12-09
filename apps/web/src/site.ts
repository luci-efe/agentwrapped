/** Product identity and navigation in one place. */
import { PACKAGE_NAME } from "@agentwrapped/core/browser"

export const site = {
  name: "Agent Wrapped",
  title: "Agent Wrapped: your year with coding agents, in your terminal",
  description:
    "Your year with coding agents, wrapped in your terminal, plus a cut list of what to stop paying for. Runs locally. Sends nothing.",
  url: "https://wrapped.agenticengineering.agency",
  ogImage: "/og-v2.png",
  repoUrl: "https://github.com/luci-efe/agentwrapped",
  /** The npm name lives in @agentwrapped/core (it is not final); every command on the page derives from it. */
  npx: `npx ${PACKAGE_NAME}`,
  bunx: `bunx ${PACKAGE_NAME}`,
  pnpm: `pnpm dlx ${PACKAGE_NAME}`,
  yarn: `yarn dlx ${PACKAGE_NAME}`,
  nav: [
    { href: "#how", label: "How it works" },
    { href: "#agents", label: "Agents" },
    { href: "#privacy", label: "Privacy" },
  ],
} as const

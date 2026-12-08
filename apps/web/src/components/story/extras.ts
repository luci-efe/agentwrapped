/**
 * Story scenes that need fields the engine does not produce yet.
 * The demo fills them with synthetic values; a real report skips those scenes until
 * `packages/core` adds the fields (listed in the PR for feature/wrapped-ui).
 */
export interface StoryExtras {
  /** First turn of the year: local date and time, the agent, and the first prompt (truncated). */
  firstSession?: {
    date: string
    time: string
    agent: "claude" | "codex" | "cursor"
    prompt: string
  }
  /** Turns per month, January first, and the longest session in the biggest month. */
  months?: { turns: number[]; biggest: { hours: number; date: string } }
  /** Distinct repos (by git root) and the top languages by turns. */
  repos?: { count: number; topShare: number; languages: { name: string; share: number }[] }
}

export const DEMO_EXTRAS: StoryExtras = {
  firstSession: {
    date: "2026-01-05",
    time: "9:12 AM",
    agent: "claude",
    prompt: "why does the signup test only fail on CI",
  },
  months: {
    turns: [820, 1040, 1610, 1890, 1320, 1180, 2140, 1260, 1530, 2380, 1950, 880],
    biggest: { hours: 6.1, date: "2026-10-14" },
  },
  repos: {
    count: 14,
    topShare: 0.41,
    languages: [
      { name: "TypeScript", share: 0.58 },
      { name: "Python", share: 0.21 },
      { name: "SQL", share: 0.09 },
    ],
  },
}

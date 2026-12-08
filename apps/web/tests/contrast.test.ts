import { expect, test } from "bun:test"

test("kit tokens and every product preset pass WCAG AA contrast", () => {
  const run = Bun.spawnSync(["bun", "scripts/contrast.ts"], { cwd: `${import.meta.dir}/..` })
  const out = run.stdout.toString()
  expect(out).toContain("agentwrapped / dark")
  expect(out).toContain("agentwrapped / light")
  expect(run.exitCode).toBe(0)
})

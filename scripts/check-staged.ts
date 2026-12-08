// Refuses a commit when staged files look like secrets, env files, real logs or node_modules.
import { $ } from "bun";

const staged = (await $`git diff --cached --name-only --diff-filter=ACM`.text()).split("\n").filter(Boolean);
const badPath = /(^|\/)(node_modules|\.env(\..*)?|\.wrangler|dist)(\/|$)|\.(pem|key|p12|sqlite|vscdb|db)$|\.jsonl(\.zst)?$|(^|\/)out\//;
const secretRe = [
  /sk-ant-[A-Za-z0-9_-]{20,}/,
  /sk-(proj-)?[A-Za-z0-9]{32,}/,
  /gh[pousr]_[A-Za-z0-9]{30,}/,
  /AKIA[0-9A-Z]{16}/,
  /xox[abpr]-[A-Za-z0-9-]{10,}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /AIza[0-9A-Za-z_-]{35}/,
];
const realHome = /\/Users\/fr\b/;
const problems: string[] = [];
for (const f of staged) {
  if (badPath.test(f) && !f.startsWith("packages/core/test/fixtures/")) problems.push(`blocked path: ${f}`);
  const file = Bun.file(f);
  if (!(await file.exists()) || file.size > 2_000_000) continue;
  const text = await file.text();
  for (const re of secretRe) if (re.test(text)) problems.push(`secret-like string in ${f} (${re.source.slice(0, 12)}...)`);
  if (realHome.test(text) && !f.startsWith("scripts/")) problems.push(`real home path in ${f}`);
}
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`check-staged: ${staged.length} files clean`);

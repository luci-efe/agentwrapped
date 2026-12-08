// Bundles the CLI into one Node-compatible file, so `npx agentwrapped` and `bunx agentwrapped` both work.
import { chmodSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const out = join(root, "dist", "cli.js");
const res = await Bun.build({
  entrypoints: [join(root, "src", "cli.ts")],
  target: "node",
  format: "esm",
  minify: false,
  outdir: join(root, "dist"),
  naming: "cli.js",
});
if (!res.success) {
  for (const l of res.logs) console.error(l);
  process.exit(1);
}
const code = readFileSync(out, "utf8").replace(/^#!.*\n/, "");
writeFileSync(out, `#!/usr/bin/env node\n${code}`);
chmodSync(out, 0o755);
console.log(`dist/cli.js: ${(code.length / 1024).toFixed(0)} KB`);

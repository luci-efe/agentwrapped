// Bundles the CLI into one Node-compatible file, so `npx agent-wrapped` and `bunx agent-wrapped` both work.
// Ink and React are bundled in. Two things are kept out:
// - react-devtools-core: Ink only loads it when DEV=true and it is installed; a stub keeps the import from failing.
// - @napi-rs/canvas: a native module the share images need, installed as a real dependency.
import { chmodSync, copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { BunPlugin } from "bun";

const root = join(import.meta.dir, "..");
const out = join(root, "dist", "cli.js");

const stubs: BunPlugin = {
  name: "agentwrapped-stubs",
  setup(build) {
    build.onResolve({ filter: /^react-devtools-core$/ }, () => ({ path: "react-devtools-core", namespace: "stub" }));
    // The share module belongs to another part of the tree; a build without it still works (s and --share say so).
    build.onResolve({ filter: /^\.\/share$/ }, (args) =>
      args.importer.endsWith(join("src", "cli.ts")) && !existsSync(join(root, "src", "share.ts"))
        ? { path: "share", namespace: "stub" }
        : undefined,
    );
    build.onLoad({ filter: /.*/, namespace: "stub" }, (args) => ({
      contents:
        args.path === "react-devtools-core"
          ? "export default { initialize() {}, connectToDevTools() {} };"
          : "export const writeShareImages = undefined;",
      loader: "js",
    }));
  },
};

const res = await Bun.build({
  entrypoints: [join(root, "src", "cli.ts")],
  target: "node",
  format: "esm",
  minify: false,
  outdir: join(root, "dist"),
  naming: "cli.js",
  external: ["@napi-rs/canvas"],
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  plugins: [stubs],
});
if (!res.success) {
  for (const l of res.logs) console.error(l);
  process.exit(1);
}
const code = readFileSync(out, "utf8").replace(/^#!.*\n/, "");
writeFileSync(out, `#!/usr/bin/env node\n${code}`);
chmodSync(out, 0o755);
for (const doc of ["README.md", "LICENSE"]) {
  const src = join(root, "..", "..", doc);
  if (existsSync(src)) copyFileSync(src, join(root, doc));
}
console.log(`dist/cli.js: ${(code.length / 1024).toFixed(0)} KB`);

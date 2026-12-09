// Argument preprocessing that parseArgs cannot express on its own.

/**
 * `--share` takes an optional folder. parseArgs has no optional values, so `--share <dir>` and `--share=<dir>`
 * become `--share --share-dir <dir>` first. A following token that starts with "-" or is a command stays put.
 */
export function splitShareArg(argv: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--") {
      out.push(...argv.slice(i));
      break;
    }
    if (a.startsWith("--share=")) {
      out.push("--share", "--share-dir", a.slice("--share=".length));
      continue;
    }
    if (a === "--share") {
      out.push(a);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith("-") && next !== "watch" && next !== "wrap") {
        out.push("--share-dir", next);
        i++;
      }
      continue;
    }
    out.push(a);
  }
  return out;
}

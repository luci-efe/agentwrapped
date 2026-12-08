/**
 * Bundled card fonts as @font-face CSS with data URLs, so rendering needs no network.
 * Bricolage Grotesque "standard" carries the weight and width axes (75 to 100%): the condensed
 * display cut comes from font-stretch. Both fonts: SIL Open Font License 1.1, via Fontsource.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..", "..", "packages", "cli", "node_modules");
const b64 = (p: string) => readFileSync(join(root, p)).toString("base64");

export function cardFontCss(): string {
  const bricolage = b64("@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-standard-normal.woff2");
  const geist = b64("@fontsource-variable/geist-mono/files/geist-mono-latin-wght-normal.woff2");
  return [
    `@font-face{font-family:'Bricolage Grotesque';font-style:normal;font-display:block;font-weight:200 800;font-stretch:75% 100%;src:url(data:font/woff2;base64,${bricolage}) format('woff2');}`,
    `@font-face{font-family:'Geist Mono';font-style:normal;font-display:block;font-weight:100 900;src:url(data:font/woff2;base64,${geist}) format('woff2');}`,
  ].join("");
}

// Dev helper: prints the glyph advance table that packages/core/src/share-card.ts uses to fit text
// without a canvas. Run: bun packages/cli/src/share/gen-metrics.ts, then paste the output into share-card.ts.
import { createCanvas, GlobalFonts } from "@napi-rs/canvas";
import { registerShareFonts } from "./fonts";

registerShareFonts(GlobalFonts);
const ctx = createCanvas(10, 10).getContext("2d");
ctx.lang = "en";
const chars = `${Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join("")}“”‘’…·×–`;
const rows: string[] = [];
for (const w of [500, 600, 700, 800]) {
  ctx.font = `${w} 1000px "Bricolage Grotesque"`;
  rows.push(`  ${w}: "${[...chars].map((c) => Math.ceil(ctx.measureText(c).width)).join(",")}",`);
}
ctx.font = `500 1000px "Geist Mono"`;
console.log(`const CHARS = ${JSON.stringify(chars)};`);
console.log(
  `/** Advance widths per 1000 em, Bricolage Grotesque, by weight. Mono: Geist Mono advance ${Math.ceil(ctx.measureText("M").width)}. */`,
);
console.log(`const ADV: Record<number, string> = {\n${rows.join("\n")}\n};`);

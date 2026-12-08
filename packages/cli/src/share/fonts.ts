// The share images use the same two fonts as the HTML card (Bricolage Grotesque and Geist Mono, OFL-1.1).
// scripts/gen-fonts.ts already embeds them in fonts.gen.ts as base64 woff2 inside @font-face rules, so they
// ship inside dist/cli.js. We read the bytes back out of that CSS and hand them to the rasterizer: no extra
// files in the package, no temp files.
import type { GlobalFonts as GlobalFontsType } from "@napi-rs/canvas";
import { FONT_CSS } from "../fonts.gen";

export interface EmbeddedFont {
  /** Family name as the SVG asks for it, e.g. "Bricolage Grotesque Variable". */
  family: string;
  data: Buffer;
}

export function embeddedFonts(css: string = FONT_CSS): EmbeddedFont[] {
  const out: EmbeddedFont[] = [];
  for (const m of css.matchAll(/font-family:'([^']+)'[^}]*?base64,([A-Za-z0-9+/=]+)/g)) {
    out.push({ family: m[1], data: Buffer.from(m[2], "base64") });
  }
  return out;
}

let registered = false;

/**
 * Registers each embedded font under its CSS name ("Bricolage Grotesque Variable") and the plain family name
 * ("Bricolage Grotesque"), so either name in an SVG font-family list resolves to it. Safe to call twice.
 */
export function registerShareFonts(gf: typeof GlobalFontsType): string[] {
  const names: string[] = [];
  if (registered) return names;
  for (const f of embeddedFonts()) {
    for (const name of new Set([f.family, f.family.replace(/ Variable$/, "")])) {
      if (gf.register(f.data, name)) names.push(name);
    }
  }
  registered = names.length > 0;
  return names;
}

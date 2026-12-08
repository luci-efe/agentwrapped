// SVG to PNG with @napi-rs/canvas (MIT, prebuilt binaries per platform, no node-gyp).
import type * as Canvas from "@napi-rs/canvas";
import { registerShareFonts } from "./fonts";

export type CanvasModule = typeof Canvas;

let loading: Promise<CanvasModule> | null = null;

/**
 * Loads the native rasterizer on first use. The specifier is a variable on purpose: the CLI bundler must leave
 * this package (and its .node binary) out of dist/cli.js and resolve it from node_modules at run time.
 */
export function loadCanvas(): Promise<CanvasModule> {
  if (!loading) {
    const id = "@napi-rs/canvas";
    loading = (import(id) as Promise<Partial<CanvasModule> & { default?: CanvasModule }>).then((m) => {
      const mod = (typeof m.createCanvas === "function" ? m : m.default) as CanvasModule;
      registerShareFonts(mod.GlobalFonts);
      return mod;
    });
    loading.catch(() => {
      loading = null;
    });
  }
  return loading;
}

export async function svgToPng(svg: string, width: number, height: number, mod?: CanvasModule): Promise<Buffer> {
  const c = mod ?? (await loadCanvas());
  const img = await c.loadImage(Buffer.from(svg, "utf8"));
  const canvas = c.createCanvas(width, height);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0, width, height);
  return canvas.encode("png");
}

// `--share`: three PNG cards (story, wide, square), a caption and prefilled share links.
// Loaded with a dynamic import by the CLI, so the native rasterizer is only touched when someone shares.
// Prints nothing: the CLI decides what to say.
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  DECK_CARDS,
  type DeckCardKind,
  renderDeckCardSvg,
  renderShareSvg,
  SHARE_FORMATS,
  type ShareFormat,
  shareFacts,
  type WrappedReport,
} from "@agentwrapped/core";
import { buildCaption, shareLinks } from "./share/caption";
import { svgToPng } from "./share/render";
import { copyPngToClipboard, defaultShareDir, openUrl } from "./share/system";

export interface ShareOptions {
  /** Folder for the PNGs. Default: ~/Desktop/agent-wrapped-<year> when Desktop exists, else ./agent-wrapped-<year>. */
  dir?: string;
  /** Override home directory used to resolve Desktop. */
  home?: string;
  /** Leave anything that mentions a prompt off the cards and caption. */
  redact?: boolean;
  /** Open the X and LinkedIn share pages in the browser. */
  open?: boolean;
  /** Copy the story PNG to the clipboard (macOS only). Default true. */
  clipboard?: boolean;
}

export interface ShareResult {
  /** Absolute paths: story, wide, square. Empty when the report has nothing to show. */
  files: string[];
  caption: string;
  links: { x: string; linkedin: string };
  /** The file put on the clipboard (the story card), or null when that did not happen. */
  clipboard: string | null;
}

export const SHARE_ORDER: ShareFormat[] = ["story", "wide", "square"];

export function shareFileName(r: WrappedReport, format: ShareFormat | DeckCardKind, variant?: ShareFormat): string {
  const suffix = variant ? `${format}-${variant}` : `verdict-${format}`;
  return `agent-wrapped-${r.year ?? "all"}-${suffix}.png`;
}

export async function writeShareImages(report: WrappedReport, opts: ShareOptions = {}): Promise<ShareResult> {
  const caption = buildCaption(report, { redact: opts.redact });
  const links = shareLinks(caption);
  // design/products/agentwrapped-share.md: no number to show, no card.
  if (!shareFacts(report, { redact: opts.redact }).hero) return { files: [], caption, links, clipboard: null };

  const dir = resolve(opts.dir ?? defaultShareDir(opts.home, process.cwd(), report.year));
  mkdirSync(dir, { recursive: true });
  const files: string[] = [];
  for (const format of SHARE_ORDER) {
    const { width, height } = SHARE_FORMATS[format];
    const png = await svgToPng(renderShareSvg(report, format, { redact: opts.redact }), width, height);
    const file = join(dir, shareFileName(report, format));
    writeFileSync(file, png);
    files.push(file);
  }
  for (const kind of DECK_CARDS) {
    for (const format of SHARE_ORDER) {
      const svg = renderDeckCardSvg(report, kind, format, { redact: opts.redact });
      if (!svg) continue;
      const { width, height } = SHARE_FORMATS[format];
      const png = await svgToPng(svg, width, height);
      const file = join(dir, shareFileName(report, kind, format));
      writeFileSync(file, png);
      files.push(file);
    }
  }

  // The story card goes on the clipboard: it is the one made for pasting into a story or a DM.
  let clipboard: string | null = null;
  if (opts.clipboard !== false && process.platform === "darwin" && (await copyPngToClipboard(files[0]))) clipboard = files[0];

  if (opts.open) {
    await openUrl(links.x);
    await openUrl(links.linkedin);
  }
  return { files, caption, links, clipboard };
}

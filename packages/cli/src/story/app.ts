// The terminal story as an Ink app. Written with createElement (aliased h) so it needs no JSX settings.
// Layout and colour rules: design/products/agentwrapped-share.md, section 6.

import { Box, Text, useApp, useInput, useWindowSize } from "ink";
import { createElement as h, type ReactNode, useEffect, useRef, useState } from "react";
import { type DigitMode, digitHeight, digitRows, digitWidth } from "./digits";
import { type Block, type HeroBlock, heroPlain, heroText, type Slide } from "./slides";
import { CHAPTER_LABEL, type ColorLevel, ghost, gradientAt, mix, type Palette, palette, plainPalette } from "./theme";

// ---------------------------------------------------------------------------------------------------------
// Text helpers

/** Word wrap with hard breaks for words longer than the width. */
export function wrapWords(text: string, width: number): string[] {
  const w = Math.max(1, width);
  const out: string[] = [];
  let cur = "";
  for (let word of text.split(/\s+/).filter(Boolean)) {
    while (word.length > w) {
      if (cur) {
        out.push(cur);
        cur = "";
      }
      out.push(word.slice(0, w));
      word = word.slice(w);
    }
    if (!word) continue;
    if (cur && cur.length + 1 + word.length > w) {
      out.push(cur);
      cur = word;
    } else cur = cur ? `${cur} ${word}` : word;
  }
  if (cur) out.push(cur);
  return out.length ? out : [""];
}

function clampLines(text: string, width: number, max: number): string[] {
  const lines = wrapWords(text, width);
  if (lines.length <= max) return lines;
  const kept = lines.slice(0, max);
  const last = kept[max - 1];
  kept[max - 1] = `${last.length >= width ? last.slice(0, width - 1) : last}…`;
  return kept;
}

const easeOut = (t: number) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;

// ---------------------------------------------------------------------------------------------------------
// Layout decisions

export interface Layout {
  /** Columns and rows of the panel, border included. */
  width: number;
  height: number;
  /** Inner text width (inside border and padding). */
  inner: number;
  /** Rows available for the slide's blocks. */
  body: number;
  plain: boolean;
  digits: DigitMode | "text";
  chart: number;
}

export const STAGGER_MS = 120;
export const COUNT_MS = 900;

function heroFits(b: HeroBlock, mode: DigitMode, inner: number): boolean {
  const { digits } = heroText(b.value, b.kind);
  const extra = (b.prefix ? b.prefix.length + 1 : 0) + (b.suffix ? b.suffix.length + 1 : 0);
  return digitWidth(digits, mode) + extra <= inner;
}

function blockHeight(b: Block, inner: number, digits: DigitMode | "text", chart: number): number {
  switch (b.t) {
    case "kicker":
    case "lede":
    case "headline":
    case "big":
      return wrapWords(b.text, inner).length;
    case "quip":
      return Math.min(2, wrapWords(b.text, inner).length);
    case "quote":
      return Math.min(3, wrapWords(`“${b.text}”`, inner).length);
    case "chip":
    case "meter":
      return 1;
    case "hero":
      return (digits === "text" ? 1 : digitHeight(digits)) + 1;
    case "rows":
    case "bars":
      return b.rows.length;
    case "list":
      return b.rows.length * 2 - 1;
    case "hours":
    case "months":
      return chart + 1;
    case "tiles":
      return 1 + Math.max(...b.tiles.map((t) => t.lines.length)) + 2;
    case "card": {
      let n = 2;
      if (b.side && b.name.length + 4 + b.side.length > inner) n += 1;
      if (b.sentence) n += Math.min(2, wrapWords(b.sentence, inner).length);
      if (b.hero) n += 1 + (digits === "text" ? 1 : digitHeight(digits)) + 1;
      if (b.badge) n += 1;
      if (b.stats.length) n += 3;
      return n;
    }
  }
}

function slideHeight(s: Slide, inner: number, digits: DigitMode | "text", chart: number): number {
  return s.blocks.reduce((n, b) => n + blockHeight(b, inner, digits, chart), 0) + Math.max(0, s.blocks.length - 1);
}

function heroOf(s: Slide): HeroBlock | null {
  for (const b of s.blocks) {
    if (b.t === "hero") return b;
    if (b.t === "card" && b.hero) return b.hero;
  }
  return null;
}

/** Panel size and the biggest digit mode and chart height that fit this slide. */
export function layoutFor(s: Slide, columns: number, rows: number): Layout {
  const plain = columns < 44 || rows < 16;
  const width = plain ? Math.max(20, columns) : Math.min(columns - 2, 80);
  const height = plain ? Math.max(10, rows - 1) : Math.min(rows - 1, 24);
  // border 2 + padding 6 across; border 2 + padding 2 + header row + footer row (each with a gap) down.
  const inner = plain ? width : width - 8;
  const body = plain ? height - 4 : height - 8;
  const hero = heroOf(s);
  const charts = [6, 5, 4, 3];
  const modes: (DigitMode | "text")[] = plain ? ["text"] : ["large", "small", "text"];
  for (const digits of modes) {
    if (hero && digits !== "text" && !heroFits(hero, digits, inner)) continue;
    if (digits === "large" && (width < 76 || height < 22)) continue;
    for (const chart of charts)
      if (slideHeight(s, inner, digits, chart) <= body) return { width, height, inner, body, plain, digits, chart };
  }
  return { width, height, inner, body, plain, digits: "text", chart: 3 };
}

// ---------------------------------------------------------------------------------------------------------
// Blocks

interface Ctx {
  pal: Palette;
  inner: number;
  digits: DigitMode | "text";
  chart: number;
  /** 0..1 count-up progress for hero numbers. */
  count: number;
  center: boolean;
}

const t = (props: Record<string, unknown>, ...children: ReactNode[]) => h(Text, props, ...children);
const fgText = (p: Palette, text: string, extra: Record<string, unknown> = {}) => t({ color: p.fg, ...extra }, text);
const mutedText = (p: Palette, text: string, extra: Record<string, unknown> = {}) =>
  t({ color: p.muted, dimColor: p.dimMuted, ...extra }, text);

function Hero({ b, ctx }: { b: HeroBlock; ctx: Ctx }) {
  const { pal } = ctx;
  const finalText = heroText(b.value, b.kind);
  const now = heroText(b.value * ctx.count, b.kind, b.value);
  const unit = `${finalText.word ? `${finalText.word} ` : ""}${b.unit}`;
  const align = ctx.center ? "center" : "flex-start";
  if (ctx.digits === "text")
    return h(
      Box,
      { flexDirection: "column", alignItems: align },
      t({ color: pal.hi, bold: true }, heroPlain(b, false)),
      t({ color: pal.fg, bold: true }, unit),
    );
  const mode = ctx.digits;
  const full = digitWidth(finalText.digits, mode);
  const rows = digitRows(now.digits, mode).map((r) => r.padStart(full, " "));
  const digitsCol = h(
    Box,
    { flexDirection: "column" },
    ...rows.map((row, i) => t({ key: i, color: gradientAt(pal, i, rows.length) }, row)),
  );
  return h(
    Box,
    { flexDirection: "column", alignItems: align },
    h(
      Box,
      { flexDirection: "row" },
      b.prefix ? t({ color: pal.hi, bold: true }, `${b.prefix} `) : null,
      digitsCol,
      b.suffix ? t({ color: pal.hi, bold: true }, ` ${b.suffix}`) : null,
    ),
    t({ color: pal.fg, bold: true }, unit),
  );
}

function Chip({ text, pal }: { text: string; pal: Palette }) {
  if (!pal.fill) return t({ color: pal.hi, bold: true, inverse: !pal.hi }, `[ ${text} ]`);
  return t({ color: pal.bg, backgroundColor: pal.hi, bold: true }, ` ${text} `);
}

function Rows({ rows, ctx }: { rows: { value: string; label: string; chip?: string }[]; ctx: Ctx }) {
  const vw = Math.max(...rows.map((r) => r.value.length));
  const lw = Math.max(...rows.map((r) => r.label.length));
  const showChip = vw + 2 + lw + 2 + Math.max(...rows.map((r) => (r.chip ? r.chip.length + 2 : 0))) <= ctx.inner;
  return h(
    Box,
    { flexDirection: "column" },
    ...rows.map((r, i) =>
      h(
        Box,
        { key: i, flexDirection: "row" },
        t({ color: ctx.pal.hi, bold: true }, r.value.padStart(vw)),
        fgText(ctx.pal, `  ${r.label.padEnd(lw)}  `, { bold: true }),
        showChip && r.chip ? h(Chip, { text: r.chip, pal: ctx.pal }) : null,
      ),
    ),
  );
}

/**
 * Stacked bar rows. Full blocks on consecutive rows would read as one slab, so bars are three-quarter
 * blocks with a little air between them; at truecolor the track is the same shape in a faint tint.
 */
function barTrack(pal: Palette, n: number): ReactNode {
  if (n <= 0) return null;
  if (pal.fill && pal.bg?.startsWith("#") && pal.muted?.startsWith("#")) return t({ color: mix(pal.bg, pal.muted, 0.22) }, "▆".repeat(n));
  return mutedText(pal, "░".repeat(n));
}

function Bars({ rows, ctx }: { rows: { label: string; value: number; display: string; note?: string }[]; ctx: Ctx }) {
  const lw = Math.max(...rows.map((r) => r.label.length));
  const dw = Math.max(...rows.map((r) => r.display.length));
  const nw = Math.max(0, ...rows.map((r) => (r.note ? r.note.length + 2 : 0)));
  const barW = Math.max(4, ctx.inner - lw - 2 - 2 - dw - nw);
  const max = Math.max(1, ...rows.map((r) => r.value));
  return h(
    Box,
    { flexDirection: "column" },
    ...rows.map((r, i) => {
      const n = r.value > 0 ? Math.max(1, Math.round((r.value / max) * barW)) : 0;
      return h(
        Box,
        { key: i, flexDirection: "row" },
        fgText(ctx.pal, `${r.label.padEnd(lw)}  `, { bold: true }),
        t({ color: ctx.pal.hi }, (rows.length > 1 ? "▆" : "█").repeat(n)),
        rows.length > 1 ? barTrack(ctx.pal, barW - n) : mutedText(ctx.pal, "░".repeat(barW - n)),
        t({ color: ctx.pal.hi, bold: true }, `  ${r.display.padStart(dw)}`),
        r.note ? mutedText(ctx.pal, `  ${r.note}`) : null,
      );
    }),
  );
}

function List({ rows, ctx }: { rows: { label: string; value: string; note?: string }[]; ctx: Ctx }) {
  const nw = Math.max(0, ...rows.map((r) => (r.note ? r.note.length + 2 : 0)));
  const lw = Math.max(8, ctx.inner - 4 - 9 - nw);
  const out: ReactNode[] = [];
  rows.forEach((r, i) => {
    if (i > 0) out.push(mutedText(ctx.pal, "─".repeat(ctx.inner), { key: `rule${i}` }));
    const name = r.label.length > lw ? `${r.label.slice(0, lw - 1)}…` : r.label;
    out.push(
      h(
        Box,
        { key: `row${i}`, flexDirection: "row" },
        mutedText(ctx.pal, `${String(i + 1).padStart(2)}  `),
        fgText(ctx.pal, name.padEnd(lw)),
        r.note ? mutedText(ctx.pal, r.note.padStart(nw)) : null,
        t({ color: ctx.pal.hi, bold: true }, r.value.padStart(9)),
      ),
    );
  });
  return h(Box, { flexDirection: "column" }, ...out);
}

function Meter({ filled, total, ctx }: { filled: number; total: number; ctx: Ctx }) {
  const w = ctx.inner;
  const n = Math.max(1, Math.round((filled / Math.max(1, total)) * w));
  return h(Box, { flexDirection: "row" }, t({ color: ctx.pal.hi }, "█".repeat(n)), mutedText(ctx.pal, "░".repeat(Math.max(0, w - n))));
}

const EIGHTHS = [" ", "▁", "▂", "▃", "▄", "▅", "▆", "▇", "█"];

/** Vertical bar chart: one column group per value, the peak in hi, the rest in muted. */
function Columns({ values, peak, labels, ctx }: { values: number[]; peak: number; labels: (string | null)[]; ctx: Ctx }) {
  const n = values.length;
  const max = Math.max(1, ...values);
  const slot = Math.max(1, Math.floor(ctx.inner / n));
  const bar = slot >= 3 ? slot - 1 : slot;
  const height = ctx.chart;
  const lines: ReactNode[] = [];
  for (let row = height - 1; row >= 0; row--) {
    const cells: ReactNode[] = [];
    values.forEach((v, i) => {
      const eighths = Math.round((v / max) * height * 8);
      const k = Math.max(0, Math.min(8, eighths - row * 8));
      const ch = v > 0 && row === 0 && k === 0 ? "▁" : EIGHTHS[k];
      const color = i === peak ? ctx.pal.hi : ctx.pal.muted;
      cells.push(t({ key: i, color, dimColor: i !== peak && ctx.pal.dimMuted }, ch.repeat(bar) + " ".repeat(slot - bar)));
    });
    lines.push(h(Box, { key: row, flexDirection: "row" }, ...cells));
  }
  let axis = "";
  labels.forEach((l, i) => {
    if (!l) return;
    const at = i * slot;
    if (at < axis.length) return;
    axis = axis.padEnd(at) + l;
  });
  lines.push(mutedText(ctx.pal, axis.slice(0, ctx.inner), { key: "axis" }));
  return h(Box, { flexDirection: "column" }, ...lines);
}

const HOUR_LABELS = Array.from({ length: 24 }, (_, i) =>
  i % 6 === 0 ? (i === 0 ? "12a" : i === 12 ? "12p" : i < 12 ? `${i}a` : `${i - 12}p`) : null,
);

function Tiles({ tiles, ctx }: { tiles: { title: string; lines: string[] }[]; ctx: Ctx }) {
  const n = tiles.length;
  const w = Math.max(10, Math.floor((ctx.inner - 2 * (n - 1)) / n));
  const tall = Math.max(...tiles.map((x) => x.lines.length));
  const cut = (s: string) => (s.length > w - 2 ? `${s.slice(0, w - 3)}…` : s);
  return h(
    Box,
    { flexDirection: "row", gap: 2 },
    ...tiles.map((tile, i) => {
      const fill = ctx.pal.fill;
      const ink = fill ? ctx.pal.bg : ctx.pal.fg;
      const lines = [...tile.lines, ...Array(tall - tile.lines.length).fill("")];
      return h(
        Box,
        { key: i, flexDirection: "column", width: w, paddingX: 1, paddingY: 1, backgroundColor: fill ? ctx.pal.hi : undefined },
        t({ color: fill ? ink : ctx.pal.hi, bold: true }, cut(tile.title)),
        ...lines.map((l, j) => t({ key: j, color: ink }, cut(l) || " ")),
      );
    }),
  );
}

function Card({ b, ctx }: { b: Extract<Block, { t: "card" }>; ctx: Ctx }) {
  const { pal } = ctx;
  const sideInline = !!b.side && b.name.length + 4 + b.side.length <= ctx.inner;
  const kickerRow = b.stamp
    ? h(
        Box,
        { key: "k", flexDirection: "row", justifyContent: "space-between", width: ctx.inner },
        mutedText(pal, b.kicker),
        t({ color: pal.hi, bold: true }, b.stamp),
      )
    : mutedText(pal, b.kicker, { key: "k" });
  const titleRow = sideInline
    ? h(
        Box,
        { key: "n", flexDirection: "row" },
        t({ color: pal.hi, bold: true }, b.name),
        t({ color: pal.hi2 ?? pal.fg, bold: true }, `  + ${b.side}`),
      )
    : t({ key: "n", color: pal.hi, bold: true }, b.name);
  const out: ReactNode[] = [kickerRow, titleRow];
  if (b.side && !sideInline) out.push(t({ key: "sd", color: pal.hi2 ?? pal.fg, bold: true }, `+ ${b.side}`));
  if (b.sentence) out.push(fgText(pal, clampLines(b.sentence, ctx.inner, 2).join("\n"), { key: "s" }));
  if (b.hero) out.push(h(Box, { key: "h", marginTop: 1 }, h(Hero, { b: b.hero, ctx })));
  if (b.badge) out.push(h(Box, { key: "b" }, h(Chip, { text: b.badge, pal })));
  if (b.stats.length) {
    const w = Math.floor(ctx.inner / b.stats.length);
    out.push(
      h(
        Box,
        { key: "st", flexDirection: "row", marginTop: 1 },
        ...b.stats.map((s, i) =>
          h(
            Box,
            { key: i, flexDirection: "column", width: w },
            fgText(pal, s.value.slice(0, w - 1), { bold: true }),
            mutedText(pal, s.label.slice(0, w - 1)),
          ),
        ),
      ),
    );
  }
  return h(Box, { flexDirection: "column" }, ...out);
}

function BlockView({ b, ctx }: { b: Block; ctx: Ctx }): ReactNode {
  const { pal, inner } = ctx;
  switch (b.t) {
    case "kicker":
      return mutedText(pal, b.text);
    case "headline":
      return fgText(pal, wrapWords(b.text, inner).join("\n"), { bold: true });
    case "lede":
      return fgText(pal, wrapWords(b.text, inner).join("\n"));
    case "quip":
      return mutedText(pal, clampLines(b.text, inner, 2).join("\n"));
    case "big":
      return t({ color: pal.hi, bold: true }, wrapWords(b.text, inner).join("\n"));
    case "quote":
      return t({ color: pal.hi, bold: true }, clampLines(`“${b.text}”`, inner, 3).join("\n"));
    case "chip":
      return h(Chip, { text: b.text, pal });
    case "hero":
      return h(Hero, { b, ctx });
    case "rows":
      return h(Rows, { rows: b.rows, ctx });
    case "bars":
      return h(Bars, { rows: b.rows, ctx });
    case "list":
      return h(List, { rows: b.rows, ctx });
    case "meter":
      return h(Meter, { filled: b.filled, total: b.total, ctx });
    case "hours":
      return h(Columns, { values: b.values, peak: b.peak, labels: HOUR_LABELS, ctx });
    case "months":
      return h(Columns, {
        values: b.values,
        peak: b.peak,
        labels: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"].map((m) =>
          ctx.inner >= 48 ? m : m[0],
        ),
        ctx,
      });
    case "tiles":
      return h(Tiles, { tiles: b.tiles, ctx });
    case "card":
      return h(Card, { b, ctx });
  }
}

// ---------------------------------------------------------------------------------------------------------
// Frame: one slide, pure (props only), so tests and screenshots can render it with renderToString.

export type ShareState =
  | { status: "idle" }
  | { status: "saving" }
  | { status: "done"; files: string[]; dir: string }
  | { status: "empty" }
  | { status: "error"; message: string };

export interface FrameProps {
  slide: Slide;
  index: number;
  total: number;
  columns: number;
  rows: number;
  level: ColorLevel;
  /** Milliseconds since the slide appeared; Infinity shows everything at once. */
  elapsed: number;
  share?: ShareState;
  /** Show the share hint on the last slide. */
  canShare?: boolean;
  /** Show the end-of-story quit popup when pressing forward on the last slide. */
  endHint?: boolean;
}

function Progress({
  chapterLabel,
  index,
  total,
  pal,
  width,
}: {
  chapterLabel: string;
  index: number;
  total: number;
  pal: Palette;
  width: number;
}) {
  const barW = Math.max(4, width - chapterLabel.length - 2);
  const done = Math.max(1, Math.round((barW * (index + 1)) / total));
  const cells: ReactNode[] = [];
  if (pal.gradient) for (let i = 0; i < done; i++) cells.push(t({ key: i, color: gradientAt(pal, i, done) }, "━"));
  else cells.push(t({ key: "d", color: pal.hi }, "━".repeat(done)));
  return h(
    Box,
    { flexDirection: "row" },
    mutedText(pal, `${chapterLabel}  `),
    ...cells,
    mutedText(pal, "─".repeat(Math.max(0, barW - done))),
  );
}

function footerText(props: FrameProps): string {
  const last = props.index === props.total - 1;
  const s = props.share ?? { status: "idle" };
  if (last) {
    if (s.status === "saving") return "Saving share images…  q / Ctrl+C quit";
    if (s.status === "done") return `Saved ${s.files.length} ${s.files.length === 1 ? "card" : "cards"} to ${s.dir}  q / Ctrl+C quit`;
    if (s.status === "empty") return "Nothing to put on a card yet.  q / Ctrl+C quit";
    if (s.status === "error") return `Could not save: ${s.message}  q / Ctrl+C quit`;
    return props.canShare ? "s save cards  r replay  q / Ctrl+C quit" : "← back  r replay  q / Ctrl+C quit";
  }
  return props.index === 0 ? "→ next  q quit" : "→ next  ← back  q quit";
}

export function Frame(props: FrameProps) {
  const { slide, level } = props;
  const lay = layoutFor(slide, props.columns, props.rows);
  const base = lay.plain ? plainPalette(slide.chapter, level) : palette(slide.chapter, level);
  const question = slide.kind === "question";
  const isCard = slide.kind === "card";
  const center = question;
  // Staggered reveal needs a painted field to hide not-yet-shown lines in.
  const stagger = base.fill && Number.isFinite(props.elapsed);
  const visible = stagger ? Math.floor(props.elapsed / STAGGER_MS) + 1 : slide.blocks.length;
  const heroIndex = slide.blocks.findIndex((b) => b.t === "hero" || (b.t === "card" && b.hero));
  const heroStart = stagger ? Math.max(0, heroIndex) * STAGGER_MS : 0;
  const count = Number.isFinite(props.elapsed) ? easeOut((props.elapsed - heroStart) / COUNT_MS) : 1;

  const blocks = slide.blocks.map((b, i) => {
    const pal = i < visible ? base : ghost(base);
    const ctx: Ctx = { pal, inner: lay.inner, digits: lay.digits, chart: lay.chart, count, center };
    return h(Box, { key: i, flexDirection: "column", alignItems: center ? "center" : "flex-start" }, BlockView({ b, ctx }));
  });

  const footer = footerText(props);
  const body = h(
    Box,
    { flexDirection: "column", flexGrow: 1, justifyContent: "center", gap: 1, alignItems: center ? "center" : "stretch" },
    ...blocks,
  );
  const header = h(Progress, {
    chapterLabel: CHAPTER_LABEL[slide.chapter],
    index: props.index,
    total: props.total,
    pal: base,
    width: lay.inner,
  });
  const foot = h(
    Box,
    { flexDirection: "row", justifyContent: "space-between" },
    mutedText(base, footer.slice(0, Math.max(0, lay.inner - 8))),
    mutedText(base, `${props.index + 1}/${props.total}`),
  );
  const endPopup = props.endHint
    ? h(Box, { justifyContent: "center" }, t({ color: base.hi, bold: true }, "End of story · r replay · q quit"))
    : h(Box, { height: 1 });

  if (lay.plain)
    return h(Box, { flexDirection: "column", width: lay.width, height: lay.height }, header, h(Box, { height: 1 }), body, endPopup, foot);

  const borderColor = isCard ? base.hi : question ? (base.fill ? base.bg : undefined) : base.muted;
  return h(
    Box,
    {
      flexDirection: "column",
      width: lay.width,
      height: lay.height,
      borderStyle: isCard ? "bold" : question && !base.fill ? undefined : "round",
      borderColor,
      borderDimColor: !isCard && !question && base.dimMuted,
      borderBackgroundColor: base.bg,
      backgroundColor: base.bg,
      paddingX: question && !base.fill ? 4 : 3,
      paddingY: question && !base.fill ? 2 : 1,
    },
    header,
    h(Box, { height: 1 }),
    body,
    endPopup,
    foot,
  );
}

// ---------------------------------------------------------------------------------------------------------
// Story: paging, motion and the share key.

export interface StoryProps {
  slides: Slide[];
  level: ColorLevel;
  motion: boolean;
  /** Saves the share images; resolves with the written files and their folder. */
  onShare?: () => Promise<{ files: string[]; dir: string }>;
  /** Called with the final share state when the story exits. */
  onExit?: (share: ShareState) => void;
  /** Fixed size (tests). Default: the terminal's. */
  size?: { columns: number; rows: number };
  /** Start already saved (when --share ran before the story). */
  initialShare?: ShareState;
}

export function Story(props: StoryProps) {
  const { exit } = useApp();
  const win = useWindowSize();
  const columns = props.size?.columns ?? (Number.isFinite(win?.columns) && win.columns > 0 ? win.columns : 80);
  const rows = props.size?.rows ?? (Number.isFinite(win?.rows) && win.rows > 0 ? win.rows : 24);
  const [nav, setNav] = useState<{ index: number; elapsed: number }>({
    index: 0,
    elapsed: props.motion ? 0 : Number.POSITIVE_INFINITY,
  });
  const [endHint, setEndHint] = useState(false);
  const [share, setShare] = useState<ShareState>(props.initialShare ?? { status: "idle" });
  const shareRef = useRef(share);
  shareRef.current = share;
  const total = props.slides.length;
  const index = Math.min(nav.index, Math.max(0, total - 1));
  const slide = props.slides[index];
  const elapsed = props.motion ? nav.elapsed : Number.POSITIVE_INFINITY;

  const move = (fn: (curIndex: number) => number) => {
    setNav((cur) => {
      const clamped = Math.max(0, Math.min(total - 1, fn(cur.index)));
      if (clamped === cur.index) return cur;
      setEndHint(false);
      return { index: clamped, elapsed: props.motion ? 0 : Number.POSITIVE_INFINITY };
    });
  };

  useEffect(() => {
    if (!props.motion || !slide) return;
    const start = Date.now();
    const hasHero = !!heroOf(slide);
    const blockCount = slide.blocks.length;
    const end = hasHero ? blockCount * STAGGER_MS + COUNT_MS + 100 : blockCount * STAGGER_MS + 40;
    const stepMs = hasHero ? 33 : STAGGER_MS;
    const timer = setInterval(() => {
      const e = Date.now() - start;
      if (e >= end) {
        clearInterval(timer);
        setNav((cur) => (cur.index === index ? { index: cur.index, elapsed: Number.POSITIVE_INFINITY } : cur));
      } else {
        setNav((cur) => (cur.index === index ? { index: cur.index, elapsed: e } : cur));
      }
    }, stepMs);
    return () => clearInterval(timer);
  }, [props.motion, index, slide]);

  const quit = () => {
    props.onExit?.(shareRef.current);
    exit();
  };

  useInput((input, key) => {
    if (input === "q" || key.escape || (key.ctrl && input === "c")) return quit();
    if (key.rightArrow || key.return || input === " " || input === "l") {
      if (index === total - 1) return setEndHint(true);
      return move((i) => i + 1);
    }
    if (key.leftArrow || input === "h") {
      setEndHint(false);
      return move((i) => i - 1);
    }
    if (input === "r" && index === total - 1) {
      setEndHint(false);
      return move(() => 0);
    }
    if (input === "s" && props.onShare && index === total - 1 && shareRef.current.status !== "saving") {
      setShare({ status: "saving" });
      props.onShare().then(
        (res) => setShare(res.files.length ? { status: "done", files: res.files, dir: res.dir } : { status: "empty" }),
        (err: unknown) => setShare({ status: "error", message: err instanceof Error ? err.message.split("\n")[0] : String(err) }),
      );
    }
  });

  if (!slide) return null;
  const frame = h(Frame, { slide, index, total, columns, rows, level: props.level, elapsed, share, canShare: !!props.onShare, endHint });
  // Centre the panel in the window.
  return h(
    Box,
    { width: columns, height: Math.max(1, rows - 1), alignItems: "center", justifyContent: "center", flexDirection: "column" },
    frame,
  );
}

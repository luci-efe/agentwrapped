// Block digits for the hero number (design/products/agentwrapped-share.md, section 6).
// Digits only: letters, units, "$" and "×" are plain text beside or under the blocks.

const BITMAPS: Record<string, string[]> = {
  "0": ["111", "101", "101", "101", "111"],
  "1": ["010", "110", "010", "010", "111"],
  "2": ["111", "001", "111", "100", "111"],
  "3": ["111", "001", "111", "001", "111"],
  "4": ["101", "101", "111", "001", "001"],
  "5": ["111", "100", "111", "001", "111"],
  "6": ["111", "100", "111", "101", "111"],
  "7": ["111", "001", "001", "001", "001"],
  "8": ["111", "101", "111", "101", "111"],
  "9": ["111", "101", "111", "001", "111"],
};

export type DigitMode = "small" | "large";

const SMALL_COMMA = ["  ", "  ", "  ", "▄█", "▀ "];
const SMALL_POINT = ["  ", "  ", "  ", "  ", "██"];
const LARGE_COMMA = ["    ", "    ", "    ", "    ", "    ", "    ", "████", "████", "  ██", "▄█▀ "];
const LARGE_POINT = ["    ", "    ", "    ", "    ", "    ", "    ", "    ", "    ", "████", "████"];

export const DIGIT_CHARS = /^[0-9.,]*$/;

const spec = (mode: DigitMode) => (mode === "small" ? { px: 2, rows: 1, gap: 2 } : { px: 4, rows: 2, gap: 3 });

/** Rows of the glyph for one character in the given mode. A space is a blank digit-sized cell (count-up padding). */
function glyph(ch: string, mode: DigitMode): string[] {
  const { px, rows } = spec(mode);
  if (ch === ",") return mode === "small" ? SMALL_COMMA : LARGE_COMMA;
  if (ch === ".") return mode === "small" ? SMALL_POINT : LARGE_POINT;
  const bm = BITMAPS[ch];
  if (!bm) return Array.from({ length: 5 * rows }, () => " ".repeat(3 * px));
  const out: string[] = [];
  for (const row of bm) {
    const line = [...row].map((b) => (b === "1" ? "█" : " ").repeat(px)).join("");
    for (let i = 0; i < rows; i++) out.push(line);
  }
  return out;
}

/** Cell width of `text` set in block digits. */
export function digitWidth(text: string, mode: DigitMode): number {
  const { gap } = spec(mode);
  const chars = [...text];
  return chars.reduce((w, ch) => w + glyph(ch, mode)[0].length, 0) + Math.max(0, chars.length - 1) * gap;
}

export function digitHeight(mode: DigitMode): number {
  return mode === "small" ? 5 : 10;
}

/** The block-digit rendering of `text` (digits, "," and "." only), one string per row. */
export function digitRows(text: string, mode: DigitMode): string[] {
  const { gap } = spec(mode);
  const glyphs = [...text].map((ch) => glyph(ch, mode));
  const h = digitHeight(mode);
  const rows: string[] = [];
  for (let r = 0; r < h; r++) rows.push(glyphs.map((g) => g[r]).join(" ".repeat(gap)));
  return rows;
}

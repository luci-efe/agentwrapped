// Minimal ANSI styling. Respects NO_COLOR, FORCE_COLOR and non-TTY output.
const env = typeof process !== "undefined" ? process.env : {};
export const colorOn = (stream: NodeJS.WriteStream = process.stdout) =>
  env.FORCE_COLOR ? env.FORCE_COLOR !== "0" : !env.NO_COLOR && !!stream.isTTY && env.TERM !== "dumb";

export function styles(on: boolean) {
  const w =
    (open: string, close = "\x1b[0m") =>
    (s: string | number) =>
      on ? `${open}${s}${close}` : String(s);
  return {
    on,
    bold: w("\x1b[1m", "\x1b[22m"),
    dim: w("\x1b[2m", "\x1b[22m"),
    accent: w("\x1b[38;2;255;122;69m", "\x1b[39m"),
    green: w("\x1b[38;2;94;201;140m", "\x1b[39m"),
    blue: w("\x1b[38;2;120;170;255m", "\x1b[39m"),
    muted: w("\x1b[38;2;150;144;136m", "\x1b[39m"),
    inverse: w("\x1b[7m", "\x1b[27m"),
  };
}
export type Styles = ReturnType<typeof styles>;

// biome-ignore lint/suspicious/noControlCharactersInRegex: stripping ANSI escapes
const ANSI = /\x1b\[[0-9;]*m/g;
export const visibleLength = (s: string) => s.replace(ANSI, "").length;
export const padEnd = (s: string, n: number) => s + " ".repeat(Math.max(0, n - visibleLength(s)));
export const padStart = (s: string, n: number) => " ".repeat(Math.max(0, n - visibleLength(s))) + s;

export function wrapText(text: string, width: number): string[] {
  const out: string[] = [];
  let cur = "";
  for (const w of text.split(/\s+/).filter(Boolean)) {
    if ((cur ? cur.length + 1 : 0) + w.length > width && cur) {
      out.push(cur);
      cur = w;
    } else cur = cur ? `${cur} ${w}` : w;
  }
  if (cur) out.push(cur);
  return out;
}

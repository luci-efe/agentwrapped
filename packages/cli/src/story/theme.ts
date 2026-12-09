// Chapter colours and colour-level handling for the terminal story.
// Source of truth: design/products/agentwrapped-share.md, section 6 (Terminal slides).

export type Chapter = "opening" | "volume" | "agents" | "time" | "words" | "money" | "roast" | "wrap";

export const CHAPTER_LABEL: Record<Chapter, string> = {
  opening: "Opening",
  volume: "Volume",
  agents: "Agents",
  time: "Time",
  words: "Words",
  money: "Money",
  roast: "Roast",
  wrap: "The Verdict",
};

/** 3 = truecolor, 2 = 256 colours, 1 = 16 colours, 0 = none. */
export type ColorLevel = 0 | 1 | 2 | 3;

interface Swatch {
  bg: string;
  fg: string;
  muted: string;
  hi: string;
  hi2: string;
  /** xterm-256 picks in the same order: bg, fg, muted, hi, hi2. */
  x256: [number, number, number, number, number];
}

const SWATCHES: Record<Chapter, Swatch> = {
  opening: { bg: "#150a0b", fg: "#fcf2f3", muted: "#d1bfc1", hi: "#ff6388", hi2: "#ff9d77", x256: [232, 255, 251, 204, 216] },
  volume: { bg: "#5a0022", fg: "#fff6f7", muted: "#f0cdd1", hi: "#ffcf9a", hi2: "#ffa391", x256: [89, 231, 224, 222, 216] },
  agents: { bg: "#2d134c", fg: "#f9f7fe", muted: "#d5cce8", hi: "#6feaae", hi2: "#52cff3", x256: [54, 231, 188, 79, 81] },
  time: { bg: "#ffd242", fg: "#250f07", muted: "#4b2915", hi: "#a10128", hi2: "#871459", x256: [221, 233, 235, 124, 89] },
  words: { bg: "#002e44", fg: "#f2fafe", muted: "#c1d8e4", hi: "#56f3ea", hi2: "#aee2a3", x256: [17, 231, 152, 86, 151] },
  money: { bg: "#c4f16a", fg: "#081b05", muted: "#213a1c", hi: "#004a12", hi2: "#00524e", x256: [191, 233, 235, 22, 23] },
  roast: { bg: "#ad0040", fg: "#fffafb", muted: "#ffe7ea", hi: "#fffafb", hi2: "#ffd9af", x256: [125, 231, 224, 231, 223] },
  wrap: { bg: "#0f0708", fg: "#fcf2f3", muted: "#cab9bb", hi: "#ff6388", hi2: "#ec86cc", x256: [232, 255, 250, 204, 212] },
};

/**
 * Colours as Ink accepts them. `undefined` means "the terminal's own colour" (no fill at level 1 and in plain mode).
 * `gradient` is true only at truecolor: block digits and the progress bar blend hi into hi2.
 */
export interface Palette {
  bg: string | undefined;
  fg: string | undefined;
  muted: string | undefined;
  hi: string | undefined;
  hi2: string | undefined;
  /** Dim muted text at level 1, where there is no muted colour. */
  dimMuted: boolean;
  gradient: boolean;
  /** Painted panel with fill (levels 2 and 3, and not plain mode). */
  fill: boolean;
}

export function palette(chapter: Chapter, level: ColorLevel, plain = false): Palette {
  const s = SWATCHES[chapter];
  if (level >= 3)
    return {
      bg: plain ? undefined : s.bg,
      fg: s.fg,
      muted: s.muted,
      hi: s.hi,
      hi2: s.hi2,
      dimMuted: false,
      gradient: !plain,
      fill: !plain,
    };
  if (level === 2) {
    const [bg, fg, muted, hi, hi2] = s.x256.map((n) => `ansi256(${n})`);
    return { bg: plain ? undefined : bg, fg, muted, hi, hi2, dimMuted: false, gradient: false, fill: !plain };
  }
  if (level === 1)
    return {
      bg: undefined,
      fg: undefined,
      muted: undefined,
      hi: "magentaBright",
      hi2: "magentaBright",
      dimMuted: true,
      gradient: false,
      fill: false,
    };
  return { bg: undefined, fg: undefined, muted: undefined, hi: undefined, hi2: undefined, dimMuted: true, gradient: false, fill: false };
}

/** Plain mode on light terminals would put light fg on a light background: use the terminal's own colours there. */
export function plainPalette(chapter: Chapter, level: ColorLevel): Palette {
  const p = palette(chapter, level, true);
  // Without a painted field, chapter fg could vanish on the person's background. Keep hi for accents only.
  return { ...p, fg: undefined, muted: undefined, dimMuted: true };
}

/** Every colour replaced with the field colour: renders a block at full size but invisible (for staggered reveals). */
export function ghost(p: Palette): Palette {
  return { ...p, fg: p.bg, muted: p.bg, hi: p.bg, hi2: p.bg, dimMuted: false, gradient: false };
}

function hexToRgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const toLinear = (c: number) => {
  const x = c / 255;
  return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
};
const fromLinear = (x: number) => {
  const c = x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055;
  return Math.max(0, Math.min(255, Math.round(c * 255)));
};

/** Blend two #rrggbb colours in linear RGB. t in [0, 1]. */
export function mix(a: string, b: string, t: number): string {
  if (!a.startsWith("#") || !b.startsWith("#")) return t < 0.5 ? a : b;
  const x = hexToRgb(a).map(toLinear);
  const y = hexToRgb(b).map(toLinear);
  const out = x.map((v, i) => fromLinear(v + (y[i] - v) * t));
  return `#${out.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/** Colour for step i of n along the hi to hi2 gradient (solid hi without gradients). */
export function gradientAt(p: Palette, i: number, n: number): string | undefined {
  if (!p.gradient || !p.hi || !p.hi2 || n <= 1) return p.hi;
  return mix(p.hi, p.hi2, i / (n - 1));
}

type Env = Record<string, string | undefined>;

/**
 * The colour level for a stream, following chalk's supports-color rules closely enough for our use:
 * NO_COLOR and FORCE_COLOR win, then non-TTY means none, then COLORTERM / TERM_PROGRAM / TERM.
 */
export function colorLevel(stream: { isTTY?: boolean } | undefined, env: Env = process.env): ColorLevel {
  if (env.NO_COLOR !== undefined && env.NO_COLOR !== "") return 0;
  const force = env.FORCE_COLOR;
  if (force !== undefined) {
    if (force === "" || force === "true" || force === "1") return 1;
    if (force === "false" || force === "0") return 0;
    const n = Number(force);
    if (n === 2) return 2;
    if (n >= 3) return 3;
  }
  if (!stream?.isTTY) return 0;
  if (env.TERM === "dumb") return 0;
  if (env.COLORTERM === "truecolor" || env.COLORTERM === "24bit") return 3;
  const program = env.TERM_PROGRAM;
  if (program === "iTerm.app" || program === "WezTerm" || program === "ghostty" || program === "vscode") return 3;
  if (env.TERM === "xterm-kitty" || env.TERM === "xterm-ghostty" || env.TERM === "alacritty") return 3;
  if (program === "Apple_Terminal") return 2;
  if (/-256(color)?$/i.test(env.TERM ?? "")) return 2;
  if (env.CI !== undefined) return 1;
  return 1;
}

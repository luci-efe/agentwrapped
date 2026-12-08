/**
 * Terminal look for the Ink slides. Colours, gradient, a three-row number face, and pacing.
 * Everything here is our own (MIT with the repo); no figlet or cfonts fonts (cfonts is GPL-3.0).
 * Spec: design/terminal/TERMINAL.md.
 */
import { THEMES, type ThemeId } from "../cards/personas";

/** Base palette. Truecolor first; the 256-colour index is the closest xterm match for terminals without it. */
export const TERM = {
  accent: { hex: "#ff5c82", x256: 204 }, // product raspberry: progress, highlights, the one loud thing per slide
  warm: { hex: "#ffb347", x256: 215 }, // second gradient stop only, never alone
  ink: { hex: "#f7f0f0", x256: 255 }, // use the terminal's default fg instead when possible
  muted: { hex: "#b3a7a9", x256: 249 }, // labels, units, fine print
  dim: { hex: "#5c5054", x256: 240 }, // empty bar cells, rules
  good: { hex: "#5ec98c", x256: 78 }, // only the "→ do this" arrow in the cut list
} as const;

/** The archetype slide switches to the persona's card colour: the payoff matches the PNG. */
export const personaPop = (theme: ThemeId) => THEMES[theme].pop;

/** Linear blend between two hex colours, t in 0..1. For per-character gradients on titles and big numbers. */
export function mix(a: string, b: string, t: number): string {
  const p = (h: string) => [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return `#${x
    .map((v, i) =>
      Math.round(v + (y[i] - v) * t)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}
/** One colour per character, accent to warm. Use on at most one line per slide. */
export const gradient = (s: string, from: string = TERM.accent.hex, to: string = TERM.warm.hex) =>
  [...s].map((ch, i, all) => ({ ch, color: mix(from, to, all.length > 1 ? i / (all.length - 1) : 0) }));

/** Three-row number face from half blocks. 3 cells wide per digit, 1 cell gap. */
export const BIG: Record<string, [string, string, string]> = {
  "0": ["█▀█", "█ █", "▀▀▀"],
  "1": ["▀█ ", " █ ", "▀▀▀"],
  "2": ["▀▀█", "█▀▀", "▀▀▀"],
  "3": ["▀▀█", " ▀█", "▀▀▀"],
  "4": ["█ █", "▀▀█", "  ▀"],
  "5": ["█▀▀", "▀▀█", "▀▀▀"],
  "6": ["█▀▀", "█▀█", "▀▀▀"],
  "7": ["▀▀█", "  █", "  ▀"],
  "8": ["█▀█", "█▀█", "▀▀▀"],
  "9": ["█▀█", "▀▀█", "▀▀▀"],
  $: ["▄█▀", "▀█▄", "▀▀ "],
  ",": [" ", " ", ","],
  ".": [" ", " ", "▀"],
  k: ["█  ", "█▄▀", "▀ ▀"],
  M: ["█▄▄█", "█▀▀█", "▀  ▀"],
  B: ["█▀▄", "█▀▄", "▀▀ "],
  "%": ["▀ █", " █ ", "█ ▄"],
  "×": ["   ", "▀▄▀", "▀ ▀"],
  h: ["█  ", "█▀█", "▀ ▀"],
  " ": ["  ", "  ", "  "],
};
/** Three lines for a short number string ("$3,925", "18k", "3.6×"). Unknown characters print as a space. */
export function big(s: string): [string, string, string] {
  const rows: [string, string, string] = ["", "", ""];
  for (const ch of s) {
    const g = BIG[ch] ?? BIG[" "];
    for (let i = 0; i < 3; i++) rows[i] += `${g[i]} `;
  }
  return rows.map((r) => r.trimEnd()) as [string, string, string];
}

/** Pacing, in milliseconds. */
export const PACE = {
  slide: 2600, // auto-advance; a key press always wins
  enter: 180, // fade/slide-in of a slide's first line (step the colour from dim to full in 4 frames)
  stagger: 90, // between lines of the same slide
  countUp: 700, // big numbers count from 0, ease-out, 30 fps
  bars: 500, // bars grow left to right, ease-out
  reveal: 1200, // hold on black before the archetype name
  fps: 30,
} as const;

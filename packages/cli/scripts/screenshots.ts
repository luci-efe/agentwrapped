// Terminal screenshots and the animated story GIF for the site, from --demo data only.
//
//   bun packages/cli/scripts/screenshots.ts [outDir]
//
// Each frame is the real Ink story frame rendered to ANSI at 100x32 with truecolor, turned into HTML here
// (block and box-drawing characters drawn as CSS so the grid has no seams), and shot with headless Chromium.
// The GIF is put together with ffmpeg (palettegen + paletteuse). Needs: a Chromium (Playwright's cache,
// Chrome for Testing or Google Chrome) and ffmpeg. Writes to apps/web/public/terminal/ by default.
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";

// Chalk picks its colour level when it is first imported: make sure that is truecolor.
if (process.env.FORCE_COLOR !== "3") {
  const env: Record<string, string | undefined> = { ...process.env, FORCE_COLOR: "3" };
  delete env.NO_COLOR;
  const r = spawnSync(process.execPath, [import.meta.path, ...process.argv.slice(2)], { stdio: "inherit", env });
  process.exit(r.status ?? 1);
}

const { analyze, demoDataset } = await import("@agentwrapped/core");
const { Box, renderToString } = await import("ink");
const { createElement: h } = await import("react");
const { Frame, STAGGER_MS, COUNT_MS } = await import("../src/story/app");
const { buildSlides } = await import("../src/story/slides");

const COLS = 100;
const ROWS = 32;
const root = join(import.meta.dir, "..");
const outDir = process.argv[2] ?? join(root, "..", "..", "apps", "web", "public", "terminal");
mkdirSync(outDir, { recursive: true });

// --- data: the demo, as `npx agent-wrapped --demo --plan pro` shows it ------------------------------------
const YEAR = 2026;
const report = analyze(demoDataset(YEAR), { year: YEAR, timeZone: "UTC", now: new Date(Date.UTC(YEAR, 11, 8)), plan: "pro" });
const slides = buildSlides(report);
const byId = (id: string) => {
  const i = slides.findIndex((s) => s.id === id);
  if (i < 0) throw new Error(`no slide ${id}`);
  return i;
};

function ansi(index: number, elapsed: number): string {
  const frame = h(Frame, {
    slide: slides[index],
    index,
    total: slides.length,
    columns: COLS,
    rows: ROWS,
    level: 3,
    elapsed,
    canShare: true,
  });
  return renderToString(
    h(Box, { width: COLS, height: ROWS - 1, alignItems: "center", justifyContent: "center", flexDirection: "column" }, frame),
    {
      columns: COLS,
    },
  );
}

// --- ANSI to HTML --------------------------------------------------------------------------------------------
const TERM_BG = "#0b0a0c";
const TERM_FG = "#e9e4e6";
const BASIC = ["#000000", "#cd3131", "#0dbc79", "#e5e510", "#2472c8", "#bc3fbc", "#11a8cd", "#e5e5e5"];
const BRIGHT = ["#666666", "#f14c4c", "#23d18b", "#f5f543", "#3b8eea", "#d670d6", "#29b8db", "#ffffff"];

function x256(n: number): string {
  if (n < 8) return BASIC[n];
  if (n < 16) return BRIGHT[n - 8];
  if (n >= 232) {
    const v = (8 + (n - 232) * 10).toString(16).padStart(2, "0");
    return `#${v}${v}${v}`;
  }
  const i = n - 16;
  const c = (v: number) => (v === 0 ? 0 : 55 + v * 40).toString(16).padStart(2, "0");
  return `#${c(Math.floor(i / 36))}${c(Math.floor(i / 6) % 6)}${c(i % 6)}`;
}

const hex = (r: number, g: number, b: number) => `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
function mixHex(a: string, b: string, t: number): string {
  const p = (s: string) => [1, 3, 5].map((i) => Number.parseInt(s.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return hex(...(x.map((v, i) => Math.round(v + (y[i] - v) * t)) as [number, number, number]));
}

interface Cell {
  ch: string;
  fg: string;
  bg: string | null;
  bold: boolean;
}

function parse(text: string): Cell[][] {
  const lines: Cell[][] = [];
  for (const line of text.split("\n")) {
    const cells: Cell[] = [];
    let fg: string | null = null;
    let bg: string | null = null;
    let bold = false;
    let dim = false;
    let inverse = false;
    // biome-ignore lint/suspicious/noControlCharactersInRegex: parsing terminal escapes is the point
    const re = /\u001B\[([0-9;]*)m|\u001B\][^\u0007]*\u0007|([^\u001B])/gu;
    for (const m of line.matchAll(re)) {
      if (m[2] !== undefined) {
        let f = fg ?? TERM_FG;
        let b = bg;
        if (inverse) [f, b] = [b ?? TERM_BG, f];
        if (dim) f = mixHex(f, b ?? TERM_BG, 0.45);
        cells.push({ ch: m[2], fg: f, bg: b, bold });
        continue;
      }
      if (m[1] === undefined) continue;
      const codes = m[1] === "" ? [0] : m[1].split(";").map(Number);
      for (let i = 0; i < codes.length; i++) {
        const c = codes[i];
        if (c === 0) [fg, bg, bold, dim, inverse] = [null, null, false, false, false];
        else if (c === 1) bold = true;
        else if (c === 2) dim = true;
        else if (c === 22) [bold, dim] = [false, false];
        else if (c === 7) inverse = true;
        else if (c === 27) inverse = false;
        else if (c === 39) fg = null;
        else if (c === 49) bg = null;
        else if (c >= 30 && c <= 37) fg = BASIC[c - 30];
        else if (c >= 90 && c <= 97) fg = BRIGHT[c - 90];
        else if (c >= 40 && c <= 47) bg = BASIC[c - 40];
        else if (c >= 100 && c <= 107) bg = BRIGHT[c - 100];
        else if (c === 38 || c === 48) {
          let col: string | null = null;
          if (codes[i + 1] === 2) {
            col = hex(codes[i + 2], codes[i + 3], codes[i + 4]);
            i += 4;
          } else if (codes[i + 1] === 5) {
            col = x256(codes[i + 2]);
            i += 2;
          }
          if (c === 38) fg = col;
          else bg = col;
        }
      }
    }
    lines.push(cells);
  }
  return lines;
}

const CELL_W = 10;
const CELL_H = 21;
const FONT_PX = 16.5;
const LIGHT = 1.6;
const HEAVY = 3.2;

/** CSS for a block or box-drawing character, or null to use the font. */
function drawn(ch: string, fg: string): string | null {
  const code = ch.codePointAt(0) ?? 0;
  const lin = (dir: string, pct: number) => `background:linear-gradient(${dir},${fg} ${pct}%,transparent ${pct}%)`;
  if (ch === "█") return `background:${fg}`;
  if (ch === "▀") return lin("to bottom", 50);
  if (code >= 0x2581 && code <= 0x2587) return lin("to top", ((code - 0x2580) / 8) * 100);
  if (ch === "▌") return lin("to right", 50);
  if (ch === "▐") return lin("to left", 50);
  if (ch === "░") return `background:${fg}40`;
  if (ch === "▒") return `background:${fg}80`;
  if (ch === "▓") return `background:${fg}c0`;
  return null;
}

/** Box-drawing characters as SVG paths in a CELL_W x CELL_H box, so lines and corners share one geometry. */
const MX = CELL_W / 2;
const MY = CELL_H / 2;
const R = 4;
const BOX: Record<string, [string, number]> = {
  "─": [`M0 ${MY}H${CELL_W}`, LIGHT],
  "━": [`M0 ${MY}H${CELL_W}`, HEAVY],
  "│": [`M${MX} 0V${CELL_H}`, LIGHT],
  "┃": [`M${MX} 0V${CELL_H}`, HEAVY],
  "╭": [`M${CELL_W} ${MY}H${MX + R}A${R} ${R} 0 0 0 ${MX} ${MY + R}V${CELL_H}`, LIGHT],
  "╮": [`M0 ${MY}H${MX - R}A${R} ${R} 0 0 1 ${MX} ${MY + R}V${CELL_H}`, LIGHT],
  "╰": [`M${MX} 0V${MY - R}A${R} ${R} 0 0 0 ${MX + R} ${MY}H${CELL_W}`, LIGHT],
  "╯": [`M${MX} 0V${MY - R}A${R} ${R} 0 0 1 ${MX - R} ${MY}H0`, LIGHT],
  "┏": [`M${CELL_W} ${MY}H${MX}V${CELL_H}`, HEAVY],
  "┓": [`M0 ${MY}H${MX}V${CELL_H}`, HEAVY],
  "┗": [`M${MX} 0V${MY}H${CELL_W}`, HEAVY],
  "┛": [`M${MX} 0V${MY}H0`, HEAVY],
};

function corner(ch: string, fg: string): string | null {
  const b = BOX[ch];
  if (!b) return null;
  return `<svg width="${CELL_W}" height="${CELL_H}" viewBox="0 0 ${CELL_W} ${CELL_H}" style="position:absolute;inset:0;overflow:visible"><path d="${b[0]}" fill="none" stroke="${fg}" stroke-width="${b[1]}" stroke-linejoin="miter"/></svg>`;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function gridHtml(lines: Cell[][]): string {
  const rows: string[] = [];
  for (let y = 0; y < ROWS; y++) {
    const cells = lines[y] ?? [];
    let html = "";
    for (let x = 0; x < COLS; x++) {
      const c = cells[x] ?? { ch: " ", fg: TERM_FG, bg: null, bold: false };
      const bg = c.bg ? `background-color:${c.bg};` : "";
      const d = drawn(c.ch, c.fg);
      const k = corner(c.ch, c.fg);
      if (d) html += `<b style="${bg}"><i style="position:absolute;inset:0;${d}"></i></b>`;
      else if (k) html += `<b style="${bg}">${k}</b>`;
      else if (c.ch === " ") html += bg ? `<b style="${bg}"></b>` : "<b></b>";
      else html += `<b style="${bg}color:${c.fg};${c.bold ? "font-weight:700;" : ""}">${esc(c.ch)}</b>`;
    }
    rows.push(`<div class="r">${html}</div>`);
  }
  return rows.join("");
}

const fontFile = (name: string) =>
  readFileSync(join(root, "node_modules", "@fontsource-variable", "geist-mono", "files", name)).toString("base64");
const FONTS = `
@font-face{font-family:G;font-weight:100 900;src:url(data:font/woff2;base64,${fontFile("geist-mono-latin-wght-normal.woff2")}) format('woff2');unicode-range:U+0000-00FF,U+2000-206F,U+2190-2193,U+2212;}
@font-face{font-family:G;font-weight:100 900;src:url(data:font/woff2;base64,${fontFile("geist-mono-latin-ext-wght-normal.woff2")}) format('woff2');unicode-range:U+0100-02AF,U+2100-218F,U+2194-21FF,U+00D7;}
@font-face{font-family:G;font-weight:100 900;src:url(data:font/woff2;base64,${fontFile("geist-mono-symbols2-wght-normal.woff2")}) format('woff2');unicode-range:U+2500-259F;}`;

const PAD = 22;
const BAR = 38;
const WIN_W = COLS * CELL_W + PAD * 2;
const WIN_H = ROWS * CELL_H + PAD + BAR + 6;
const MARGIN = 28;
const PAGE_W = WIN_W + MARGIN * 2;
const PAGE_H = WIN_H + MARGIN * 2;

function page(lines: Cell[][]): string {
  return `<!doctype html><meta charset="utf-8"><style>${FONTS}
*{margin:0;padding:0}
html,body{width:${PAGE_W}px;height:${PAGE_H}px;background:#1a1719;overflow:hidden}
.w{position:absolute;left:${MARGIN}px;top:${MARGIN}px;width:${WIN_W}px;height:${WIN_H}px;border-radius:14px;background:${TERM_BG};overflow:hidden;box-shadow:0 0 0 1px #ffffff1c,0 18px 50px #00000080}
.t{height:${BAR}px;display:flex;align-items:center;padding:0 16px;gap:8px;background:#19171a;border-bottom:1px solid #ffffff12;font:500 13px G,ui-monospace,monospace;color:#8d8589}
.d{width:12px;height:12px;border-radius:50%}
.n{position:absolute;left:0;right:0;text-align:center;pointer-events:none}
.g{position:absolute;left:${PAD}px;top:${BAR + 6}px;font:400 ${FONT_PX}px/${CELL_H}px G,ui-monospace,Menlo,monospace;font-variant-ligatures:none;color:${TERM_FG}}
.r{height:${CELL_H}px;white-space:pre;display:flex}
.r b{position:relative;display:block;flex:none;width:${CELL_W}px;height:${CELL_H}px;font-weight:400;text-align:center;overflow:visible}
.r b i{display:block}
</style><div class="w"><div class="t"><span class="d" style="background:#ff5f57"></span><span class="d" style="background:#febc2e"></span><span class="d" style="background:#28c840"></span><span class="n">npx agent-wrapped --demo</span></div><div class="g">${gridHtml(lines)}</div></div>`;
}

// --- Chromium ------------------------------------------------------------------------------------------------
function findChrome(): string {
  const env = process.env.CHROME_PATH;
  if (env && existsSync(env)) return env;
  const cache = join(homedir(), "Library", "Caches", "ms-playwright");
  const cands: string[] = [];
  if (existsSync(cache))
    for (const d of readdirSync(cache).sort().reverse()) {
      if (d.startsWith("chromium_headless_shell-"))
        for (const arch of ["chrome-headless-shell-mac-arm64", "chrome-headless-shell-mac-x64", "chrome-headless-shell-linux64"])
          cands.push(join(cache, d, arch, "chrome-headless-shell"));
      if (d.startsWith("chromium-"))
        cands.push(join(cache, d, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing"));
    }
  cands.push("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/chromium", "/usr/bin/google-chrome");
  const found = cands.find((p) => existsSync(p));
  if (!found) throw new Error("No Chromium found. Set CHROME_PATH.");
  return found;
}

const chrome = findChrome();
const work = mkdtempSync(join(tmpdir(), "aw-shots-"));

function shoot(htmlFile: string, png: string, scale: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const p = Bun.spawn(
      [
        chrome,
        "--headless",
        "--disable-gpu",
        "--hide-scrollbars",
        "--no-first-run",
        "--no-default-browser-check",
        `--user-data-dir=${join(work, `profile-${Math.random().toString(36).slice(2)}`)}`,
        `--force-device-scale-factor=${scale}`,
        `--window-size=${PAGE_W},${PAGE_H}`,
        "--virtual-time-budget=1500",
        `--screenshot=${png}`,
        `file://${htmlFile}`,
      ],
      { stdout: "ignore", stderr: "ignore" },
    );
    p.exited.then((code) => (existsSync(png) ? resolve() : reject(new Error(`chromium exited ${code} without ${png}`))));
  });
}

async function pool<T>(items: T[], n: number, fn: (t: T) => Promise<void>) {
  let next = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (next < items.length) await fn(items[next++]);
    }),
  );
}

// --- stills --------------------------------------------------------------------------------------------------
const STILLS: [string, string][] = [
  ["slide-intro.png", "intro"],
  ["slide-volume.png", "volume"],
  ["slide-agents.png", "agents"],
  ["slide-hours.png", "hours"],
  ["slide-money.png", "plan"],
  ["slide-card.png", "card"],
];

const stillJobs = STILLS.map(([name, id]) => {
  const html = join(work, `${name}.html`);
  writeFileSync(html, page(parse(ansi(byId(id), Number.POSITIVE_INFINITY))));
  return { html, png: join(outDir, name) };
});
await pool(stillJobs, 4, (j) => shoot(j.html, j.png, 2));
console.log(`stills: ${stillJobs.map((j) => j.png).join(", ")}`);

// --- GIF -----------------------------------------------------------------------------------------------------
const FPS = 12;
const STEP = 1000 / FPS;
const HOLD_MS = 1700;
const GIF_SLIDES = ["intro", "volume-tease", "volume", "agents", "hours", "spend", "plan", "card"];

const seq: string[] = []; // html file per output frame (repeats are fine: each unique frame is shot once)
const unique = new Map<string, string>();
for (const id of GIF_SLIDES) {
  const index = byId(id);
  const slide = slides[index];
  const end = slide.blocks.length * STAGGER_MS + COUNT_MS;
  const times: number[] = [];
  for (let t = 0; t < end; t += STEP) times.push(t);
  const hold = id === "card" ? HOLD_MS * 1.8 : slide.kind === "question" ? HOLD_MS * 0.6 : HOLD_MS;
  for (let t = 0; t < hold; t += STEP) times.push(Number.POSITIVE_INFINITY);
  for (const t of times) {
    const html = page(parse(ansi(index, t)));
    let file = unique.get(html);
    if (!file) {
      file = join(work, `u${unique.size.toString().padStart(4, "0")}.html`);
      writeFileSync(file, html);
      unique.set(html, file);
    }
    seq.push(file);
  }
}

const shots = new Map<string, string>();
await pool([...new Set(seq)], 6, async (file) => {
  const png = file.replace(/\.html$/, ".png");
  await shoot(file, png, 1);
  shots.set(file, png);
});
const framesDir = join(work, "frames");
mkdirSync(framesDir);
seq.forEach((file, i) => copyFileSync(shots.get(file) as string, join(framesDir, `f${i.toString().padStart(5, "0")}.png`)));

const ffmpeg = ["/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg", "/usr/bin/ffmpeg"].find((p) => existsSync(p)) ?? "ffmpeg";
const gif = join(outDir, "story.gif");
const ff = spawnSync(
  ffmpeg,
  [
    "-y",
    "-loglevel",
    "error",
    "-framerate",
    String(FPS),
    "-i",
    join(framesDir, "f%05d.png"),
    "-vf",
    "split[a][b];[a]palettegen=max_colors=160:stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle",
    "-loop",
    "0",
    gif,
  ],
  { stdio: "inherit" },
);
if (ff.status !== 0) throw new Error("ffmpeg failed");
console.log(`gif: ${gif} (${seq.length} frames, ${unique.size} unique)`);
rmSync(work, { recursive: true, force: true });

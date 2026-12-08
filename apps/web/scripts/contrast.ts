/**
 * WCAG 2.x contrast check for the kit tokens, light and dark, plus every product preset.
 * Usage: bun run contrast            kit defaults and all presets in src/styles/products/
 *        bun run contrast wtenv      one preset
 * Exits 1 when any pair fails.
 */
import { readdirSync, readFileSync } from "node:fs"

const dir = new URL("../src/styles/", import.meta.url).pathname
const tokens = await Bun.file(`${dir}tokens.css`).text()

/** Merge the declarations of every rule whose selector list contains `selector`. */
function block(css: string, selector: string): Record<string, string> {
  const out: Record<string, string> = {}
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, "")
  for (const rule of clean.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    const selectors = (rule[1].split(";").pop() ?? "")
      .split(",")
      .map((s) => s.trim().replace(/\s+/g, " "))
    if (!selectors.includes(selector)) continue
    for (const m of rule[2].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[m[1]] = m[2].trim()
  }
  return out
}

function themes(product?: string): [string, Record<string, string>][] {
  const root = block(tokens, ":root")
  const dark = block(tokens, ".dark")
  if (!product)
    return [
      ["light", root],
      ["dark", { ...root, ...dark }],
    ]
  const css = readFileSync(`${dir}products/${product}.css`, "utf8")
  const p = block(css, `[data-product="${product}"]`)
  const pd = block(css, `.dark [data-product="${product}"]`)
  return [
    ["light", { ...root, ...p }],
    ["dark", { ...root, ...dark, ...p, ...pd }],
  ]
}

function resolve(vars: Record<string, string>, value: string, depth = 0): string {
  if (depth > 10) throw new Error(`var loop in ${value}`)
  return value.replace(/var\((--[\w-]+)\)/g, (_, name) =>
    resolve(vars, vars[name] ?? "0", depth + 1),
  )
}

type RGBA = [number, number, number, number]
function oklchToRgb(value: string): RGBA {
  const m = value.match(/oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*(?:\/\s*([\d.]+%?))?\s*\)/)
  if (!m) throw new Error(`not oklch: ${value}`)
  const L = Number(m[1])
  const C = Number(m[2])
  const h = (Number(m[3]) * Math.PI) / 180
  const alpha = m[4] ? (m[4].endsWith("%") ? Number(m[4].slice(0, -1)) / 100 : Number(m[4])) : 1
  const a = C * Math.cos(h)
  const b = C * Math.sin(h)
  const l_ = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m_ = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s_ = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  const lin = [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
  ].map((v) => Math.min(1, Math.max(0, v)))
  return [lin[0], lin[1], lin[2], alpha]
}
// Browsers blend alpha in gamma-encoded sRGB, so blend there and convert back to linear.
const enc = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)
const dec = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const over = (fg: RGBA, bg: RGBA): RGBA =>
  [0, 1, 2].map((i) => dec(enc(fg[i]) * fg[3] + enc(bg[i]) * (1 - fg[3]))).concat(1) as RGBA
const lum = (c: RGBA) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] // already linear
const ratio = (a: RGBA, b: RGBA) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

// [foreground, background, minimum]. 4.5 = text, 3 = large text / UI component boundaries.
const pairs: [string, string, number][] = [
  ["--foreground", "--background", 4.5],
  ["--foreground", "--card", 4.5],
  ["--muted-foreground", "--background", 4.5],
  ["--muted-foreground", "--muted", 4.5],
  ["--muted-foreground", "--card", 4.5],
  ["--primary-foreground", "--primary", 4.5],
  ["--primary", "--background", 4.5],
  ["--primary", "--card", 3],
  ["--secondary-foreground", "--secondary", 4.5],
  ["--accent-foreground", "--accent", 4.5],
  ["--destructive", "--background", 4.5],
  ["--success", "--background", 4.5],
  ["--warning", "--background", 3],
  ["--input", "--background", 3],
  ["--ring", "--background", 3],
]

const only = process.argv[2]
const products = only
  ? [only]
  : [
      undefined,
      ...readdirSync(`${dir}products`)
        .filter((f) => f.endsWith(".css") && f !== "preview.css")
        .map((f) => f.slice(0, -4)),
    ]

let failed = 0
for (const product of products)
  for (const [theme, vars] of themes(product)) {
    console.log(`\n${product ?? "kit"} / ${theme}`)
    const bgBase = oklchToRgb(resolve(vars, "var(--background)"))
    for (const [fgName, bgName, min] of pairs) {
      const bg = over(oklchToRgb(resolve(vars, `var(${bgName})`)), bgBase)
      const fg = over(oklchToRgb(resolve(vars, `var(${fgName})`)), bg)
      const r = ratio(fg, bg)
      const ok = r >= min
      if (!ok) failed++
      console.log(
        `${ok ? "ok  " : "FAIL"} ${r.toFixed(2).padStart(5)}:1  (min ${min})  ${fgName} on ${bgName}`,
      )
    }
  }
console.log(failed ? `\n${failed} pair(s) below WCAG AA` : "\nAll pairs pass WCAG AA")
process.exit(failed ? 1 : 0)

import {
  CARD_SIZES,
  type CardSize,
  renderCardSvg,
  type WrappedReport,
} from "@agentwrapped/core/browser"
import bricolage from "@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2?url"
import geistMono from "@fontsource-variable/geist-mono/files/geist-mono-latin-wght-normal.woff2?url"

/**
 * PNG export, entirely in the browser: the card SVG (fonts embedded as data URLs, since an SVG
 * drawn as an image cannot load external fonts) goes onto a canvas at its native size.
 * The only requests are for the two font files, from this site.
 */
let fontCssPromise: Promise<string> | null = null

async function toDataUrl(url: string): Promise<string> {
  const blob = await (await fetch(url)).blob()
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(r.error)
    r.readAsDataURL(blob)
  })
}

function fontCss(): Promise<string> {
  fontCssPromise ??= Promise.all([toDataUrl(bricolage), toDataUrl(geistMono)])
    .then(
      ([b, g]) =>
        `@font-face{font-family:'Bricolage Grotesque Variable';font-weight:200 800;src:url(${b}) format('woff2');}` +
        `@font-face{font-family:'Geist Mono Variable';font-weight:100 900;src:url(${g}) format('woff2');}`,
    )
    .catch(() => {
      fontCssPromise = null
      return ""
    })
  return fontCssPromise
}

export async function cardPng(report: WrappedReport, size: CardSize): Promise<Blob> {
  const { width, height } = CARD_SIZES[size]
  const svg = renderCardSvg(report, { size, fontCss: await fontCss() })
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }))
  try {
    const img = new Image()
    img.decoding = "sync"
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = () => reject(new Error("The card image did not render."))
      img.src = url
    })
    const canvas = document.createElement("canvas")
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext("2d")
    if (!ctx) throw new Error("This browser cannot draw to a canvas.")
    ctx.drawImage(img, 0, 0, width, height)
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG export failed."))), "image/png"),
    )
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function cardFileName(report: WrappedReport, size: CardSize): string {
  const { width, height } = CARD_SIZES[size]
  return `agentwrapped-${report.year ?? "all"}-${width}x${height}.png`
}

export async function downloadCard(report: WrappedReport, size: CardSize): Promise<string> {
  const blob = await cardPng(report, size)
  const name = cardFileName(report, size)
  const a = document.createElement("a")
  a.href = URL.createObjectURL(blob)
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
  return name
}

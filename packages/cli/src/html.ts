import { CARD_THEME, esc, renderCardSvg, usd, type WrappedReport } from "@agentwrapped/core";

/** One self-contained HTML file: both card sizes, PNG export, the cut list. No network requests. */
export function renderHtml(r: WrappedReport, fontCss = ""): string {
  const t = CARD_THEME;
  const portrait = renderCardSvg(r, { size: "portrait" });
  const landscape = renderCardSvg(r, { size: "landscape" });
  const cuts = r.cutListAll
    .map(
      (
        c,
      ) => `<li><div class="row"><b>${esc(c.title)}</b><span class="money">${c.measurable ? esc(usd(c.dollars ?? 0)) : "can't measure"}</span></div>
<p>${esc(c.headline)}</p><p class="act">→ ${esc(c.action)}</p></li>`,
    )
    .join("");
  const year = r.year ?? "all-time";
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; font-src data:; script-src 'unsafe-inline'">
<title>Agent Wrapped ${esc(String(year))}</title>
<style id="fonts">${fontCss}</style>
<style>
:root{color-scheme:dark}
*{box-sizing:border-box}
body{margin:0;background:#0b0b0b;color:${t.ink};font:16px/1.5 ${t.sans};}
main{max-width:1180px;margin:0 auto;padding:40px 24px 80px}
header{display:flex;justify-content:space-between;align-items:baseline;gap:16px;flex-wrap:wrap;border-bottom:1px solid ${t.hair};padding-bottom:16px}
h1{font:600 14px/1.2 ${t.mono};letter-spacing:.12em;text-transform:uppercase;margin:0}
.priv{font:13px/1.4 ${t.mono};color:${t.muted};margin:0}
.cards{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.1fr);gap:32px;margin-top:32px;align-items:start}
figure{margin:0}
figure svg{width:100%;height:auto;display:block;border-radius:12px;border:1px solid ${t.hair}}
figcaption{display:flex;justify-content:space-between;align-items:center;margin-top:12px;font:13px ${t.mono};color:${t.muted}}
button{font:600 14px ${t.sans};background:${t.accent};color:#1a0d05;border:0;border-radius:8px;padding:10px 14px;cursor:pointer;min-height:40px}
button:focus-visible{outline:3px solid ${t.ink};outline-offset:2px}
h2{font:600 13px/1.2 ${t.mono};letter-spacing:.12em;text-transform:uppercase;color:${t.muted};margin:48px 0 12px}
ol{list-style:none;padding:0;margin:0;display:grid;gap:12px}
li{background:${t.panel};border:1px solid ${t.hair};border-radius:12px;padding:16px 18px}
.row{display:flex;justify-content:space-between;gap:12px;font-size:18px}
.money{font:700 18px ${t.mono};color:${t.accent};white-space:nowrap}
li p{margin:6px 0 0;color:#d9d4cc}
li p.act{color:#8fd6a8}
.notes{color:${t.muted};font-size:14px;padding-left:18px}
.roast{font-size:20px;line-height:1.4;border-left:4px solid ${t.accent};padding-left:16px;margin:8px 0}
@media (max-width:860px){.cards{grid-template-columns:1fr}}
@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}
</style></head>
<body><main>
<header><h1>Agent Wrapped ${esc(String(year))}</h1><p class="priv">Made offline from your local logs. This file makes no network requests.</p></header>
<section class="cards" aria-label="Share cards">
<figure id="portrait">${portrait}<figcaption><span>1080 × 1350</span><button type="button" data-card="portrait">Download PNG, 1080 × 1350</button></figcaption></figure>
<figure id="landscape">${landscape}<figcaption><span>1200 × 630</span><button type="button" data-card="landscape">Download PNG, 1200 × 630</button></figcaption></figure>
</section>
<h2>The roast</h2>
${r.roast.map((l) => `<p class="roast">${esc(l)}</p>`).join("")}
<h2>The cut list</h2>
<ol>${cuts}</ol>
<h2>Fine print</h2>
<ul class="notes">${[...r.notes, `Prices: ${r.pricing.name}, snapshot ${r.pricing.date}.`].map((n) => `<li style="background:none;border:0;padding:2px 0">${esc(n)}</li>`).join("")}</ul>
</main>
<script>
document.querySelectorAll("button[data-card]").forEach(function (b) {
  b.addEventListener("click", function () {
    var size = b.getAttribute("data-card");
    var svg = document.querySelector("#" + size + " svg").cloneNode(true);
    var st = document.createElementNS("http://www.w3.org/2000/svg", "style");
    st.textContent = document.getElementById("fonts").textContent;
    svg.insertBefore(st, svg.firstChild);
    var w = +svg.getAttribute("width"), h = +svg.getAttribute("height");
    var url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml" }));
    var img = new Image();
    img.onload = function () {
      var c = document.createElement("canvas"); c.width = w; c.height = h;
      c.getContext("2d").drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      c.toBlob(function (blob) {
        var a = document.createElement("a");
        a.href = URL.createObjectURL(blob); a.download = "agentwrapped-${esc(String(year))}-" + w + "x" + h + ".png";
        document.body.appendChild(a); a.click(); a.remove();
      }, "image/png");
    };
    img.src = url;
  });
});
</script>
</body></html>
`;
}

// --share: caption, links, file names and the real PNG render. Demo data only; never opens a browser.
import { describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { analyze, demoReport, emptyDataset, type WrappedReport } from "@agentwrapped/core";
import { shareFileName, writeShareImages } from "../src/share";
import { buildCaption, LANDING_URL, shareLinks } from "../src/share/caption";
import { embeddedFonts } from "../src/share/fonts";
import { loadCanvas } from "../src/share/render";
import { appleScriptString, defaultShareDir } from "../src/share/system";

let canvasOk = true;
try {
  await loadCanvas();
} catch {
  canvasOk = false;
}

/** Width and height from a PNG's IHDR chunk. */
const pngSize = (buf: Buffer) => ({ width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) });

function cursorOnly(): WrappedReport {
  const r = demoReport();
  return {
    ...r,
    agents: r.agents.map((a) => ({ ...a, turns: 0, cost: 0, sessions: 0, prompts: 0 })),
    totals: {
      ...r.totals,
      turns: 0,
      prompts: 0,
      sessions: 0,
      activeDays: 0,
      cost: 0,
      tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
    },
    hours: new Array(24).fill(0),
    roast: [],
    plan: null,
    automated: null,
    cursor: { conversations: 412, models: {} },
  };
}

describe("caption", () => {
  test("demo: persona, dollars, turns and the command; nothing made up", () => {
    const c = buildCaption(demoReport());
    expect(c).toContain("npx ai-agent-wrapped");
    expect(c).toMatch(/^My 2026 with coding agents: The /);
    expect(c).toContain("at API prices");
    expect(c).not.toMatch(/NaN|undefined|null|Infinity|\$0\b/);
    expect(c.length).toBeLessThanOrEqual(280);
  });

  test("a plan adds the multiple; no plan, no multiple", () => {
    const r = demoReport();
    const paid = 2200;
    const planned = {
      ...r,
      plan: { id: "max-20x", label: "Max 20x", monthly: 200, months: 11, paid, ratio: 6.4 },
      totals: { ...r.totals, cost: paid * 6.4 },
    };
    expect(buildCaption(planned)).toContain("6.4× what I paid");
    expect(buildCaption({ ...r, plan: null })).not.toContain("what I paid");
  });

  test("Cursor only: conversations, no dollars, no turns", () => {
    const c = buildCaption(cursorOnly());
    expect(c).toContain("412 conversations with Cursor");
    expect(c).not.toContain("$");
    expect(c).not.toContain("turns");
    expect(c).not.toMatch(/\b0\b/);
  });

  test("an empty report still gets a caption without numbers", () => {
    const c = buildCaption(analyze(emptyDataset()));
    expect(c).toContain("npx ai-agent-wrapped");
    expect(c).not.toMatch(/\d{2,}|NaN|undefined|\$/);
  });
});

describe("links", () => {
  test("X gets the caption as text; LinkedIn gets the landing page", () => {
    const caption = "My 2026: The Night Shift. $1,707 & 6× back #wrapped? npx agent-wrapped";
    const { x, linkedin } = shareLinks(caption);
    expect(x.startsWith("https://x.com/intent/tweet?text=")).toBe(true);
    const u = new URL(x);
    expect(u.searchParams.get("text")).toBe(caption);
    expect(x).not.toMatch(/[ #×]/);
    expect(x.split("?")[1].split("&")).toHaveLength(1);
    expect(linkedin).toBe(`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(LANDING_URL)}`);
    expect(new URL(linkedin).searchParams.get("url")).toBe("https://wrapped.agenticengineering.agency");
  });
});

describe("files and system helpers", () => {
  test("file names carry the year, or all", () => {
    const r = demoReport();
    expect(shareFileName(r, "story")).toBe("agent-wrapped-2026-verdict-story.png");
    expect(shareFileName({ ...r, year: null }, "wide")).toBe("agent-wrapped-all-verdict-wide.png");
  });

  test("default folder: Desktop/agent-wrapped-<year> when Desktop exists, else cwd/agent-wrapped-<year>", () => {
    const home = mkdtempSync(join(tmpdir(), "aw-home-"));
    try {
      expect(defaultShareDir(home, "/some/cwd", 2026)).toBe("/some/cwd/agent-wrapped-2026");
      expect(defaultShareDir(home, "/some/cwd", null)).toBe("/some/cwd/agent-wrapped");
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  test("AppleScript strings are escaped", () => {
    expect(appleScriptString('/tmp/a "b"\\c.png')).toBe('"/tmp/a \\"b\\"\\\\c.png"');
  });

  test("the bundled fonts are both there", () => {
    const fams = embeddedFonts().map((f) => f.family);
    expect(fams).toContain("Bricolage Grotesque Variable");
    expect(fams).toContain("Geist Mono Variable");
    for (const f of embeddedFonts()) expect(f.data.subarray(0, 4).toString("latin1")).toBe("wOF2");
  });
});

describe.skipIf(!canvasOk)("PNG render (needs @napi-rs/canvas)", () => {
  test("writes the full 15-card PNG deck across story, wide and square, returns caption and links, touches no clipboard", async () => {
    const dir = mkdtempSync(join(tmpdir(), "aw-share-"));
    try {
      const res = await writeShareImages(demoReport(), { dir, clipboard: false });
      expect(res.files.map((f) => f.slice(dir.length + 1))).toEqual([
        "agent-wrapped-2026-verdict-story.png",
        "agent-wrapped-2026-verdict-wide.png",
        "agent-wrapped-2026-verdict-square.png",
        "agent-wrapped-2026-stack-story.png",
        "agent-wrapped-2026-stack-wide.png",
        "agent-wrapped-2026-stack-square.png",
        "agent-wrapped-2026-rhythm-story.png",
        "agent-wrapped-2026-rhythm-wide.png",
        "agent-wrapped-2026-rhythm-square.png",
        "agent-wrapped-2026-cutlist-story.png",
        "agent-wrapped-2026-cutlist-wide.png",
        "agent-wrapped-2026-cutlist-square.png",
        "agent-wrapped-2026-highlights-story.png",
        "agent-wrapped-2026-highlights-wide.png",
        "agent-wrapped-2026-highlights-square.png",
      ]);
      const sizes = res.files.map((f) => pngSize(readFileSync(f)));
      const triad = [
        { width: 1080, height: 1920 },
        { width: 1200, height: 675 },
        { width: 1080, height: 1080 },
      ];
      expect(sizes).toEqual([...triad, ...triad, ...triad, ...triad, ...triad]);
      for (const f of res.files) expect(readFileSync(f).subarray(1, 4).toString("latin1")).toBe("PNG");
      expect(res.caption).toContain("npx ai-agent-wrapped");
      expect(res.links.x).toContain(encodeURIComponent(res.caption));
      expect(res.clipboard).toBeNull();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("nothing to show: no files written", async () => {
    const root = mkdtempSync(join(tmpdir(), "aw-share-"));
    try {
      const res = await writeShareImages(analyze(emptyDataset()), { dir: join(root, "out"), clipboard: false });
      expect(res.files).toEqual([]);
      expect(existsSync(join(root, "out"))).toBe(false);
      expect(res.caption).toContain("npx ai-agent-wrapped");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

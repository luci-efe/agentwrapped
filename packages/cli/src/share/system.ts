// The few OS touches --share makes: where to save, the macOS clipboard, opening links. All silent, all best effort.
import { execFile } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/** ~/Desktop/agent-wrapped-<year> when Desktop exists, else <cwd>/agent-wrapped-<year>. */
export function defaultShareDir(home = homedir(), cwd = process.cwd(), year?: number | null): string {
  const folder = year ? `agent-wrapped-${year}` : "agent-wrapped";
  const desk = join(home, "Desktop");
  try {
    if (existsSync(desk) && statSync(desk).isDirectory()) return join(desk, folder);
  } catch {
    // fall through
  }
  return join(cwd, folder);
}

const run = (cmd: string, args: string[]) =>
  new Promise<boolean>((resolve) => {
    try {
      const child = execFile(cmd, args, { timeout: 5000, windowsHide: true }, (err) => resolve(!err));
      child.stdin?.end();
    } catch {
      resolve(false);
    }
  });

/** AppleScript string literal: backslashes and quotes escaped. */
export const appleScriptString = (s: string) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;

/** Puts a PNG on the macOS clipboard as an image. False (and nothing else) anywhere else or on failure. */
export async function copyPngToClipboard(file: string, platform = process.platform): Promise<boolean> {
  if (platform !== "darwin") return false;
  return run("osascript", ["-e", `set the clipboard to (read (POSIX file ${appleScriptString(file)}) as «class PNGf»)`]);
}

/** Opens a URL in the default browser. Never called from tests. */
export async function openUrl(url: string, platform = process.platform): Promise<boolean> {
  if (!/^https:\/\//.test(url)) return false;
  if (platform === "darwin") return run("open", [url]);
  // `start` is a cmd built-in; the empty string is the window title so the URL is not taken for one.
  if (platform === "win32") return run("cmd", ["/c", "start", "", url.replace(/&/g, "^&")]);
  return run("xdg-open", [url]);
}

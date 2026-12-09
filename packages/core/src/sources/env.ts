import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import type { Agent, Dataset } from "../types";
import type { ScanOptions } from "./claude";
import { walk } from "./fsutil";

function readSkill(path: string, agent: Agent) {
  let text = "";
  try {
    text = readFileSync(path, "utf8").slice(0, 8000);
  } catch {
    return null;
  }
  const fm = text.match(/^---\n([\s\S]*?)\n---/);
  const name = fm?.[1].match(/^name:\s*["']?([^"'\n]+)/m)?.[1].trim() ?? basename(dirname(path));
  const desc = fm?.[1].match(/^description:\s*([\s\S]*?)(?=\n[a-z_-]+:|$)/m)?.[1] ?? "";
  return { name, agent, descriptionChars: name.length + desc.trim().length };
}

/** Installed skills and configured MCP servers. Reads names and description lengths only. */
export function scanEnvironment(ds: Dataset, { home }: ScanOptions): void {
  const skillRoots: [string, Agent, number][] = [
    [join(home, ".claude", "skills"), "claude", 3],
    [join(home, ".codex", "skills"), "codex", 3],
    [join(home, ".agents", "skills"), "codex", 3],
    [join(home, ".cursor", "skills"), "cursor", 3],
  ];
  const seen = new Set<string>();
  for (const [root, agent] of skillRoots) {
    for (const f of walk(root, (n) => n === "SKILL.md")) {
      if (f.includes("/node_modules/")) continue;
      const s = readSkill(f, agent);
      // The same skill can sit in several roots: count each name once.
      if (s && !seen.has(`${agent}:${s.name}`)) {
        seen.add(`${agent}:${s.name}`);
        ds.env.skills.push(s);
      }
    }
  }
  const servers: { name: string; agent: Agent }[] = [];
  const claudeJson = join(home, ".claude.json");
  if (existsSync(claudeJson)) {
    try {
      const j = JSON.parse(readFileSync(claudeJson, "utf8"));
      for (const k of Object.keys(j.mcpServers ?? {})) servers.push({ name: k, agent: "claude" });
      for (const p of Object.values<any>(j.projects ?? {}))
        for (const k of Object.keys(p?.mcpServers ?? {})) servers.push({ name: k, agent: "claude" });
    } catch {
      /* unreadable config: skip */
    }
  }
  const codexToml = join(home, ".codex", "config.toml");
  if (existsSync(codexToml)) {
    try {
      for (const m of readFileSync(codexToml, "utf8").matchAll(/^\[mcp_servers\.("?)([^\]".]+)\1\]/gm))
        servers.push({ name: m[2], agent: "codex" });
    } catch {
      /* skip */
    }
  }
  const cursorMcp = join(home, ".cursor", "mcp.json");
  if (existsSync(cursorMcp)) {
    try {
      for (const k of Object.keys(JSON.parse(readFileSync(cursorMcp, "utf8")).mcpServers ?? {})) servers.push({ name: k, agent: "cursor" });
    } catch {
      /* skip */
    }
  }
  const seenServers = new Set<string>();
  for (const s of servers) {
    const k = `${s.agent}:${s.name}`;
    if (!seenServers.has(k)) {
      seenServers.add(k);
      ds.env.mcpServers.push(s);
    }
  }
}

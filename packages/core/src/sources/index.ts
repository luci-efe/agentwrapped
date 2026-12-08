import { AGENTS, type Agent, type Dataset, emptyDataset } from "../types";
import { type ScanOptions, scanClaude } from "./claude";
import { scanCodex } from "./codex";
import { scanCursor } from "./cursor";
import { scanEnvironment } from "./env";
import { scanGemini } from "./gemini";
import { scanGrok } from "./grok";
import { scanOpenCode } from "./opencode";
import { scanOmp, scanPi } from "./pi";

export type { ScanOptions };

export async function loadDataset(opts: ScanOptions & { agents?: Agent[] }): Promise<Dataset> {
  const ds = emptyDataset();
  const want = new Set(opts.agents ?? AGENTS);
  if (want.has("claude")) scanClaude(ds, opts);
  if (want.has("codex")) scanCodex(ds, opts);
  if (want.has("cursor")) await scanCursor(ds, opts);
  if (want.has("gemini")) scanGemini(ds, opts);
  if (want.has("opencode")) await scanOpenCode(ds, opts);
  if (want.has("grok")) scanGrok(ds, opts);
  if (want.has("pi")) scanPi(ds, opts);
  if (want.has("omp")) scanOmp(ds, opts);
  scanEnvironment(ds, opts);
  ds.env.skills = ds.env.skills.filter((s) => want.has(s.agent));
  ds.env.mcpServers = ds.env.mcpServers.filter((s) => want.has(s.agent));
  return ds;
}

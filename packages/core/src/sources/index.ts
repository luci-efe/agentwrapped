import { type Agent, type Dataset, emptyDataset } from "../types";
import { type ScanOptions, scanClaude } from "./claude";
import { scanCodex } from "./codex";
import { scanCursor } from "./cursor";
import { scanEnvironment } from "./env";

export type { ScanOptions };

export async function loadDataset(opts: ScanOptions & { agents?: Agent[] }): Promise<Dataset> {
  const ds = emptyDataset();
  const want = new Set(opts.agents ?? ["claude", "codex", "cursor"]);
  if (want.has("claude")) scanClaude(ds, opts);
  if (want.has("codex")) scanCodex(ds, opts);
  if (want.has("cursor")) await scanCursor(ds, opts);
  scanEnvironment(ds, opts);
  ds.env.skills = ds.env.skills.filter((s) => want.has(s.agent));
  ds.env.mcpServers = ds.env.mcpServers.filter((s) => want.has(s.agent));
  return ds;
}

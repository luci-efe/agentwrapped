export type Agent = "claude" | "codex" | "cursor" | "gemini" | "opencode";
export const AGENTS: Agent[] = ["claude", "codex", "cursor", "gemini", "opencode"];

/** One billed model response. Token fields never overlap: total = sum of all five. */
export interface Turn {
  agent: Agent;
  sessionId: string;
  /** Separate thread inside a session (subagent id), so cache timelines stay per thread. */
  thread: string;
  ts: number;
  model: string;
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite5m: number;
  cacheWrite1h: number;
  sidechain: boolean;
  /** Cache lifetime the client asked for, when the log says. */
  ttl?: "5m" | "1h";
  /** Number of tool calls in this response. */
  toolCalls: number;
}

export interface Prompt {
  agent: Agent;
  sessionId: string;
  ts: number;
  text: string;
}

export interface ToolCall {
  agent: Agent;
  sessionId: string;
  ts: number;
  name: string;
  skill?: string;
}

export interface WastedPoll {
  agent: Agent;
  sessionId: string;
  ts: number;
}

export interface SessionMeta {
  agent: Agent;
  id: string;
  subagent: boolean;
  /** Timestamps of every event we saw, for duration math. */
  times: number[];
}

export interface SetupListing {
  agent: Agent;
  sessionId: string;
  /** Characters of tool schema and MCP/skill metadata the client injected, when logged. */
  chars: number;
  kind: "tools" | "skills";
  ts?: number;
  /** Skill names in a skills listing. */
  names?: string[];
}

export interface InstalledSkill {
  name: string;
  agent: Agent;
  descriptionChars: number;
}

export interface Environment {
  skills: InstalledSkill[];
  mcpServers: { name: string; agent: Agent }[];
}

export interface SourceReport {
  agent: Agent;
  found: boolean;
  files: number;
  note?: string;
}

export interface Dataset {
  turns: Turn[];
  prompts: Prompt[];
  tools: ToolCall[];
  polls: WastedPoll[];
  sessions: SessionMeta[];
  listings: SetupListing[];
  env: Environment;
  sources: SourceReport[];
  /** Cursor keeps no token counts locally: conversations and models only. */
  cursor?: { conversations: number; models: Record<string, number>; firstTs?: number; lastTs?: number };
}

export const emptyDataset = (): Dataset => ({
  turns: [],
  prompts: [],
  tools: [],
  polls: [],
  sessions: [],
  listings: [],
  env: { skills: [], mcpServers: [] },
  sources: [],
});

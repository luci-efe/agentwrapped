# Local log formats

What agentwrapped reads, field by field. Mapped read-only on 2026-12-08 from Claude Code 2.1.x, Codex CLI rollouts and Cursor's local databases. Every example below is synthetic: made-up ids, made-up text.

agentwrapped never writes to these folders, never uploads them, and never prints prompt text unless you ask for the top prompt (and even then it scrubs keys, emails, URLs and home paths).

## Claude Code

Where: `~/.claude/projects/<project-slug>/<session-id>.jsonl`, plus subagent transcripts in `<session-id>/subagents/agent-<id>.jsonl`. `CLAUDE_CONFIG_DIR` (comma list) and `$XDG_CONFIG_HOME/claude` are honoured.

One JSON object per line. Lines we use:

| `type` | Fields we read | Used for |
|---|---|---|
| `assistant` | `message.id`, `requestId`, `message.model`, `message.usage`, `message.content[].type == "tool_use"` (`id`, `name`, `input.skill`, `input.task_id`), `timestamp`, `sessionId`, `isSidechain`, `agentId`, `promptCacheRequested` | tokens, cost, model mix, tools, skills used, cache TTL |
| `user` | `message.content` (string or blocks), `isMeta`, `isSidechain`, `promptSource`, `uuid`, `toolUseResult.status` | prompts, finished background tasks |
| `attachment` | `attachment.type == "skill_listing"` (`names`, `content` length only), `attachment.type == "deferred_tools_record"` (`entries[].name/description/input_schema` length only) | setup overhead, skills loaded per session |

`message.usage` (synthetic):

```json
{
  "input_tokens": 6,
  "output_tokens": 412,
  "cache_read_input_tokens": 48210,
  "cache_creation_input_tokens": 1830,
  "cache_creation": { "ephemeral_5m_input_tokens": 1830, "ephemeral_1h_input_tokens": 0 },
  "iterations": []
}
```

Rules:
- One API response is written over several lines (one per content block) and copied into subagent transcripts. We dedupe on `message.id` + `requestId`, keep the main-thread copy, then the copy with the most tokens. Same approach as ccusage.
- When `usage.iterations` has more than one entry, the top level only covers the first, so we sum the iterations.
- `model == "<synthetic>"` and `isApiErrorMessage` lines are not billed.
- Prompts: non-meta, non-sidechain `user` lines whose content is plain text. Slash commands are kept as `/name`; caveats, local command output, interrupts and injected `<system-reminder>` blocks are dropped.
- Cache TTL: `promptCacheRequested` ("5m" or "1h"), or any `ephemeral_1h_input_tokens > 0`.

Synthetic assistant line:

```json
{"type":"assistant","sessionId":"0000aaaa-0000-0000-0000-000000000001","timestamp":"2026-03-02T09:00:06.000Z","requestId":"req_demo1","isSidechain":false,"message":{"id":"msg_demo1","model":"claude-sonnet-4-5","content":[{"type":"tool_use","id":"toolu_demo1","name":"Skill","input":{"skill":"demo-skill"}}],"usage":{"input_tokens":5,"output_tokens":120,"cache_read_input_tokens":0,"cache_creation_input_tokens":20000}}}
```

## Codex CLI

Where: `~/.codex/sessions/YYYY/MM/DD/rollout-<time>-<uuid>.jsonl` and `~/.codex/archived_sessions/`. Newer builds compress rollouts to `.jsonl.zst` (read with `node:zlib` zstd, no native deps). When both exist, the plain file wins. `CODEX_HOME` is honoured.

Each line is `{ "timestamp", "type", "payload" }`. Lines we use:

| `type` / `payload.type` | Fields | Used for |
|---|---|---|
| `session_meta` | `payload.id`, `payload.agent_path` / `agent_role` / `agent_nickname` / `source.subagent` | session id, subagent sessions |
| `turn_context` | `payload.model` | model for the following turns |
| `event_msg` / `token_count` | `payload.info.total_token_usage`, `payload.info.last_token_usage` (`input_tokens`, `cached_input_tokens`, `cache_write_input_tokens`, `output_tokens`, `reasoning_output_tokens`, `total_tokens`) | tokens and cost |
| `event_msg` / `user_message` | `payload.message` | prompts |
| `event_msg` / `item_completed` | `item.type == "UserMessage"` (`content[].text`), `item.type == "SubAgentActivity"` (`kind`: started, completed, interacted; `agent_thread_id`) | prompts, polling finished subagents |
| `response_item` / `function_call`, `custom_tool_call` | `payload.name` | tool calls |

Rules:
- `token_count` repeats the same snapshot; a snapshot whose `total_tokens` didn't change is skipped.
- Each new snapshot is billed with `last_token_usage`. `input_tokens` includes cached input, so uncached input = input − cached − cache write.
- Forked threads replay parent events; identical (timestamp, total, last) snapshots count once across files.
- `token_usage_record` lines duplicate `token_count` and are ignored.

Synthetic token_count line:

```json
{"timestamp":"2026-03-02T10:00:09.000Z","type":"event_msg","payload":{"type":"token_count","info":{"total_token_usage":{"input_tokens":2000,"cached_input_tokens":800,"output_tokens":200,"total_tokens":2200},"last_token_usage":{"input_tokens":1000,"cached_input_tokens":800,"output_tokens":100,"total_tokens":1100}}}}
```

## Cursor

Cursor keeps **no token counts on disk**. Usage and cost live behind Cursor's account API, which agentwrapped does not call. Locally we only count conversations and models, from two SQLite files opened read-only (`bun:sqlite` or `node:sqlite`):

- `~/.cursor/ai-tracking/ai-code-tracking.db`, table `ai_code_hashes(hash, source, fileExtension, fileName, requestId, conversationId, timestamp, model, createdAt)`. Also present: `conversation_summaries`, `scored_commits`, `tracking_state`. We read `conversationId`, `model`, `timestamp`.
- `state.vscdb` (`~/Library/Application Support/Cursor/User/globalStorage/` on macOS, `~/.config/Cursor/...` on Linux, `%APPDATA%/Cursor/...` on Windows), table `cursorDiskKV`, keys `composerData:<id>`: counted, values not read.

## Installed skills and MCP servers

- Skills: `SKILL.md` front matter (`name`, length of `description`) under `~/.claude/skills`, `~/.codex/skills`, `~/.agents/skills`, `~/.cursor/skills`. For Claude Code, the `skill_listing` attachments say which skills were actually loaded into each session; that is what we treat as installed. Plugin caches on disk are ignored (they hold old versions and disabled plugins).
- MCP servers: names only, from `~/.claude.json` (`mcpServers`, `projects.*.mcpServers`), `~/.codex/config.toml` (`[mcp_servers.<name>]`) and `~/.cursor/mcp.json`. Commands, URLs and env values are never read into the report.

## Pricing

Bundled snapshot of LiteLLM's `model_prices_and_context_window.json` (fetched 2026-12-08, `packages/core/src/prices.json`, refresh with `bun scripts/update-prices.ts`). Per token: input, output, cache write (5 minute), cache write (1 hour), cache read. Missing cache prices fall back to Anthropic's published multipliers (1.25×, 2×, 0.1× input) or, for OpenAI, input price for writes and 0.1× for reads. Long-context tier surcharges are not applied. Unknown models count as $0 and are listed in the report.

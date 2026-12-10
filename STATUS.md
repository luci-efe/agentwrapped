# Status

Updated 2026-12-10.

## Current release: v0.2.0

`ai-agent-wrapped` **v0.2.0** is merged to `main` (commit `5c89229`, PR #9) and published on npm (2026-12-08).

- **Archetype scoring v2:** 12 data-driven archetypes with signal-strength scoring, runner-up side labels (including 4 named combos), 5 rare stamps, per-archetype palettes, and the Polyglot 3-tone share ring.
- **Share card deck & CLI:** 15 PNG cards across Story (`1080×1920`), Wide (`1200×675`), and Square (`1080×1080`), interactive terminal story, `--open` self-contained HTML card, and `watch` live Claude Code prompt-cache timer.
- **Supported local log sources:** Claude Code, Codex, Cursor, Gemini CLI, OpenCode, Grok CLI, pi, and oh-my-pi (`omp`).

## Known limitations

- **Cursor:** no token counts on disk, only conversations and models.
- **Codex skill use:** not logged, so "Skills never used" covers Claude Code only.
- **Polling finished subagents:** only counted where `TaskOutput` / `AgentOutputTool` / `BashOutput` appear in logs.
- **Long-context price tiers:** base API list rates are used.

## Open items

- Additional visual/QA review of the wide bottom-centre stamp fallback placement.
- Streaming decompression for large `.zst` Codex rollout files.
- Testing Windows and Linux log paths (`%APPDATA%`, XDG).
- Gemini CLI pricing and `logs.json` prompt parsing; verifying additional agent formats (e.g. Aider, Copilot CLI).

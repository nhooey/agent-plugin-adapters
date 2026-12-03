---
state: current
as-of: e336953
---

# Antigravity CLI 1.5.22 statusline claims and vertical slice

Empirical probes run against Antigravity CLI (`agy`) 1.5.22 to establish the minimum vertical slice of `agent-plugin-adapters` needed to host [`nhooey/agentree-statusline`](https://github.com/nhooey/agentree-statusline) on both Claude Code and Antigravity CLI.
It refines the Antigravity cells of [the plugin layer report](2026-11-27-harness-agnostic-plugin-layer.md) and scopes a self-contained two-target vertical slice.

## Findings

Five claims were tested against `agy` 1.5.22, uncovering four undocumented behaviors and one path mismatch that determine the adapter and transcript-reader design:

- **Multi-line ANSI status bands render natively in `agy`:** `statusLine.command` (passed via `--settings` or the CLI's `settings.json`) renders every ANSI line written to `stdout` on each terminal redraw, rather than clipping to a single row.
- **`statusLine` `stdin` already carries terminal width, model effort, and live quota buckets:** each render pipes `terminal_width`, `agent_state`, `conversation_id`, `model` (`id`, `display_name`, `effort`), `context_window`, and `quota` (`gemini-5h`, `gemini-weekly`, `3p-5h`, `3p-weekly` with `remaining_fraction` and `reset_time`).
- **`statusLine` `stdin` reports a mismatched `transcript_path` directory:** `agy` 1.5.22 sends `.gemini/antigravity/brain/<id>/.system_generated/logs/transcript.jsonl` on `statusLine` `stdin`, whereas the CLI writes transcripts to `.gemini/antigravity-cli/brain/<id>/.system_generated/logs/transcript.jsonl` (which hook payloads report in `transcriptPath`).
- **`PreInvocation` and `PreToolUse` both deliver ETA instructions, while `metadata.user_markdown` does not render in the CLI TUI:** `PreInvocation` starts at 0-based `invocationNum: 0` in both main and child conversations and delivers `injectSteps` `systemMessage` text to the model, and `PreToolUse` on `invoke_subagent` (whose `toolCall.args` keys are top-level `Model`, `Prompt`, `Role`, and `TypeName`, not `Subagents[]`) rewrites `Prompt` into child step 0, whereas `systemMessage.metadata.user_markdown` is omitted by the terminal UI so inline turn receipts degrade to `off` on `antigravity-cli`.
- **Parent `transcript.jsonl` exposes subagent transcripts and per-step token counts directly on disk:** `PLANNER_RESPONSE` records carry `created_at`, `model`, `input_tokens` (uncached), `cache_read_tokens`, `output_tokens`, and JSON-stringified `tool_calls[].args`, and the `GENERIC` step after `invoke_subagent` logs both `conversationId` and `logAbsoluteUri`.

## Proven claims (5)

| Claim ID | Outcome on 1.5.22 | Design impact |
| --- | --- | --- |
| [`antigravity-cli/statusline/stdin-and-multiline-stdout`](../../harnesses/antigravity-cli/claims/statusline/stdin-and-multiline-stdout/claim.toml) | ✅ | Emit a companion `statusline` command for the full multi-row grid, normalizing `transcript_path` when `.gemini/antigravity/` is absent on disk |
| [`antigravity-cli/hooks/pre-tool-use-invoke-subagent-overwrite`](../../harnesses/antigravity-cli/claims/hooks/pre-tool-use-invoke-subagent-overwrite/claim.toml) | ✅ | Decode top-level `Prompt`, `Role`, `TypeName`, and `Model` on `invoke_subagent` and encode `overwrite` patches |
| [`antigravity-cli/hooks/pre-invocation-system-message-and-user-markdown`](../../harnesses/antigravity-cli/claims/hooks/pre-invocation-system-message-and-user-markdown/claim.toml) | ✅ | Gate one-shot `onPrompt` context on `invocationNum === 0`, and mark inline turn receipts unsupported (`off`) on `antigravity-cli` |
| [`antigravity-cli/transcripts/subagent-uri-and-token-steps`](../../harnesses/antigravity-cli/claims/transcripts/subagent-uri-and-token-steps/claim.toml) | ✅ | Fold `PLANNER_RESPONSE` token counts, `(+N/-M lines)` edit summaries, and child `logAbsoluteUri` files without RPC calls |
| [`antigravity-cli/plugins/validate-strict-and-plugin-env`](../../harnesses/antigravity-cli/claims/plugins/validate-strict-and-plugin-env/claim.toml) | ✅ | Require `version` in emitted `plugin.json`, pin a runtime path where `node` is absent from default `PATH`, and fall back to XDG state when `PLUGIN_DATA` is unset |

## Minimum vertical slice

1. **Transcript seam prefactoring in `nhooey/agentree-statusline`:** extract provider model badges (`Neon`, `Carbon`, `Hydrogen`, `Orchestrator`, `Gemini` alongside Anthropic families) and decouple `FiguresDoc` assembly from Claude-only JSONL assumptions while keeping existing suites green.
2. **Antigravity transcript and payload reader in `nhooey/agentree-statusline`:** add `antigravity_records.ts` and `antigravity.ts` to fold Antigravity `statusLine` JSON, `agy usage --json` / `quota` buckets, main `transcript.jsonl`, and child subagent transcripts into `FiguresDoc` and `TreeAgents`.
3. **Two-target SDK and adapters in `agent-plugin-adapters`:** build the Nix-packaged TypeScript workspace (`pkgs.importNpmLock`), capability resolver, and `claude-code` + `antigravity-cli` adapters covering declarative `skill`, `onPrompt`, `guard("subagent")`, `host.store`, and `surface("status")`, emitting a strict-validated Antigravity plugin bundle with an on-demand `/agentree` skill fallback and companion `statusLine` command.

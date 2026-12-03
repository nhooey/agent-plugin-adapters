---
title: agentree-statusline builds once against the SDK and runs on Claude Code and Antigravity CLI
state: implemented
kind: end-state
implemented-by: "branch antigravity-statusline-vertical-slice and nhooey/agentree-statusline#191"
---

# agentree-statusline builds once against the SDK and runs on Claude Code and Antigravity CLI

Rests on [the Antigravity statusline claims report](../../../reports/2026-12-03-antigravity-statusline-claims-and-slice.md) and [the plugin layer report](../../../reports/2026-11-27-harness-agnostic-plugin-layer.md).

- Five Antigravity CLI claims covering `statusLine` `stdin` and multi-line ANSI `stdout`, `PreToolUse` `invoke_subagent` prompt rewrite, `PreInvocation` `systemMessage` and `user_markdown` behavior, `transcript.jsonl` subagent and token records, and `agy plugin validate --strict` sit under `harnesses/antigravity-cli/claims/` with recorded results and sanitized fixtures.
- `nhooey/agentree-statusline` renders `FiguresDoc` and `TreeAgents` across both Anthropic and Gemini model families and folds Antigravity `statusLine` payloads, `quota` windows, and main and child `transcript.jsonl` logs without changing existing Claude Code behavior.
- The TypeScript workspace in `agent-plugin-adapters` builds offline in Nix via `pkgs.importNpmLock`, type-checks strictly, and runs unit and fixture tests in `nix flake check`.
- `plugin build` emits a `claude-code` plugin bundle (preserving the interactive mod surface) and an `antigravity-cli` plugin bundle that passes `agy plugin validate --strict --json`.
- On Antigravity CLI, the emitted `agentree-statusline` bundle supplies the `coding-agent-usage-line-report-eta` skill, injects the short ETA instruction into main and subagent conversations, exposes an on-demand `/agentree` skill readout, and provides a companion `statusLine` command that renders the live multi-row session, main-thread, turn, subagent, and account grid.

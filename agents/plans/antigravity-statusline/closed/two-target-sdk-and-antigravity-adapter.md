---
title: Two-target SDK builds agentree-statusline for Claude Code and Antigravity CLI
state: implemented
kind: implementation
part-of: agentree-statusline-runs-on-antigravity
needs: [antigravity-statusline-claims-proven, agentree-statusline-antigravity-reader]
touches: [flake.nix, package.json, package-lock.json, tsconfig.json, sdk/, harnesses/claude-code/adapter/, harnesses/antigravity-cli/adapter/, examples/agentree-statusline/]
implemented-by: "branch antigravity-statusline-vertical-slice"
---

# Two-target SDK builds agentree-statusline for Claude Code and Antigravity CLI

Rests on [the Antigravity statusline claims report](../../../reports/2026-12-03-antigravity-statusline-claims-and-slice.md) and [the plugin layer report](../../../reports/2026-11-27-harness-agnostic-plugin-layer.md).

- The TypeScript workspace builds offline in Nix with `pkgs.importNpmLock.buildNodeModules`, strict `tsconfig.json` flags, and `node --test` checks wired into `nix flake check`.
- `sdk/` defines `definePlugin`, capability resolution (`requires`, `fallbacks`, `else`), declarative `skill` assets, `onPrompt`, `guard("subagent")`, `host.store`, and `surface("status")` with a Claude Code mod escape hatch.
- `harnesses/claude-code/adapter/` emits `.claude-plugin/plugin.json`, `skills/`, and the mod registration bundle, while `harnesses/antigravity-cli/adapter/` emits `plugin.json` (with `version`), `skills/`, root `hooks.json` (`PreInvocation` and `PreToolUse`), an `/agentree` skill fallback, and a Nix-wrapped `statusline` command backed by `nodejs_26`.
- Every branch on an Antigravity fact carries a claim marker citing one of the five proven claims under `harnesses/antigravity-cli/claims/`.

Check: `nix flake check` passes, `plugin build` emits deterministic `claude-code` and `antigravity-cli` folders for `agentree-statusline`, `agy plugin validate --strict --json` accepts the Antigravity folder, and feeding the recorded `statusLine` fixture to the emitted `statusline` command prints the multi-row ANSI grid.

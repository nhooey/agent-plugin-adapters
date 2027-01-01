---
state: proposed
needs:
  - 01 Declarative plugin specs and seam cleanup/goal
touches:
  - src/types.ts
  - src/capabilities.ts
  - src/cli.ts
  - adapters/codex/src/index.ts
  - adapters/codex/src/protocol.ts
  - tests/unit/adapters/codex.test.ts
  - tests/unit/registry.test.ts
  - scripts/check-workspace.sh
  - dev/flake-module.nix
observed-commit: 78ecbd4
---

# Add Codex adapter with ask-to-deny lowering

## Observed state

`TARGET_IDS` in `src/types.ts` and `DEFAULT_ADAPTERS` in `src/cli.ts` omit `codex`, and no `adapters/codex/` package exists even though `src/registry.ts` already parses `harnesses.codex` from `nhooey/agent-harness-specs`.

## Desired state

- `codex` is a first-class `TargetId` whose `TargetCapabilities` are derived from `nhooey/agent-harness-specs` (including `tool.before.ask: false` due to `no_ask_decision`).
- `adapters/codex/src/protocol.ts` implements `HookProtocol` for Codex `PreToolUse` (`Bash`, `apply_patch`, `spawn_agent`), encoding `deny`, `rewrite` (`updatedInput`), and `remind` (`additionalContext`), and lowering `ask` and `force_ask` fail-closed to `permissionDecision: "deny"`.
- `adapters/codex/src/index.ts` emits Agent Plugins `1.0.0` bundles (`plugin.json` and `hooks/hooks.json`, paths read from `src/registry.ts`) with skills and executable hooks.

### Check

- `tests/unit/adapters/codex.test.ts` verifies `Bash` and `apply_patch` decoding, `rewrite` encoding, fail-closed `ask`/`force_ask` → `deny` lowering, and registry-derived manifest/hook emission.
- `nix flake check` passes with `tests/unit/adapters/codex.test.ts` wired into `scripts/check-workspace.sh` and `dev/flake-module.nix`.

## Transition

1. Add `"codex"` to `TARGET_IDS` in `src/types.ts` and ensure `deriveTargetCapabilitiesFromRegistry` maps `codex` accurately without hardcoded booleans.
2. Implement `adapters/codex/src/protocol.ts` (implementing `HookProtocol` with explicit `ask`/`force_ask` → `deny` lowering) and `adapters/codex/src/index.ts` (`createCodexAdapter`, `codexAdapter`).
3. Register `codexAdapter` in `src/cli.ts`, add `tests/unit/adapters/codex.test.ts`, and wire it into `scripts/check-workspace.sh` and `dev/flake-module.nix`.

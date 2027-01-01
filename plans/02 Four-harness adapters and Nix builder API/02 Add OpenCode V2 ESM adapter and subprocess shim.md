---
state: proposed
needs:
  - 01 Declarative plugin specs and seam cleanup/goal
touches:
  - src/types.ts
  - src/capabilities.ts
  - src/cli.ts
  - adapters/opencode/src/index.ts
  - adapters/opencode/src/protocol.ts
  - adapters/opencode/runtime/shim.mjs
  - tests/unit/adapters/opencode.test.ts
  - tests/unit/registry.test.ts
  - scripts/check-workspace.sh
  - dev/flake-module.nix
observed-commit: 78ecbd4
---

# Add OpenCode V2 ESM adapter and subprocess shim

## Observed state

`TARGET_IDS` and `DEFAULT_ADAPTERS` omit `opencode`, and no adapter exists to emit OpenCode V2 `package.json` + `setup(ctx)` ESM plugins (`ctx.tool.hook("execute.before")`) or bridge CLI-backed guards into OpenCode's in-process hook transport.

## Desired state

- `opencode` is a first-class `TargetId` whose `TargetCapabilities` are derived from `nhooey/agent-harness-specs`.
- `adapters/opencode/src/protocol.ts` implements `HookProtocol` for OpenCode V2 `execute.before` events (`event.tool`, `event.input`), translating `deny` into a thrown error, `rewrite` into `event.input` mutation, and `ask`/`force_ask` into `ctx.permission.assert` escalation.
- `adapters/opencode/src/index.ts` emits `package.json` (manifest path from `src/registry.ts`) plus either a referenced native ESM entry module or a standalone `index.mjs` shim (`adapters/opencode/runtime/shim.mjs`) that invokes declared executable guards over stdin/stdout JSON.

### Check

- `tests/unit/adapters/opencode.test.ts` imports the emitted ESM module in Node 26 against a fake `ctx` object (`ctx.tool.hook`, `ctx.permission.assert`) and verifies block (thrown error), input mutation, permission escalation, and executable-shim round-tripping.
- `nix flake check` passes with `tests/unit/adapters/opencode.test.ts` wired into `scripts/check-workspace.sh` and `dev/flake-module.nix`.

## Transition

1. Add `"opencode"` to `TARGET_IDS` in `src/types.ts` and verify `deriveTargetCapabilitiesFromRegistry` maps `opencode` from `dist/registry.json`.
2. Implement `adapters/opencode/src/protocol.ts`, standalone template `adapters/opencode/runtime/shim.mjs` (no inline script strings), and `adapters/opencode/src/index.ts` (`createOpenCodeAdapter`, `openCodeAdapter`).
3. Register `openCodeAdapter` in `src/cli.ts`, add end-to-end ESM execution tests in `tests/unit/adapters/opencode.test.ts`, and wire the suite into `scripts/check-workspace.sh` and `dev/flake-module.nix`.

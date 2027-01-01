---
state: proposed
needs:
  - add-hermetic-cherry-and-squint-nix-module-builders
touches:
  - examples/cljc-command-guard/plugin.yaml
  - examples/cljc-command-guard/src/guard/core.cljc
  - examples/cljc-command-guard/src/guard/bb_main.clj
  - examples/cljc-command-guard/src/guard/opencode_entry.cljs
  - flake.nix
  - tests/unit/examples/cljc-command-guard.test.ts
  - scripts/check-workspace.sh
  - dev/flake-module.nix
observed-commit: 78ecbd4
---

# Build shared cljc guard example for subprocess and OpenCode

## Observed state

`examples/` contains only `agentree-statusline` (Node/TS), providing no reference proving that one pure `.cljc` core can compile into both subprocess hooks (`claude-code`, `antigravity-cli`, `codex`) and an in-process Cherry ESM plugin (`opencode`).

## Desired state

- `examples/cljc-command-guard/` declares a single `plugin.yaml` backed by pure `src/guard/core.cljc`, a thin Babashka stdin/stdout entry point (`bb_main.clj`), and a thin Cherry entry point (`opencode_entry.cljs`).
- `flake.lib.mkPluginBundles` emits working bundles across all four targets (`antigravity-cli`, `claude-code`, `codex`, `opencode`) from the same `.cljc` policy logic.

### Check

- `tests/unit/examples/cljc-command-guard.test.ts` executes the emitted Babashka hook on `claude-code`, `antigravity-cli`, and `codex` payloads and imports the Cherry-compiled ESM module against a mock OpenCode `ctx`, verifying identical allow/deny/rewrite decisions across all four harnesses.
- `nix flake check` passes offline with the four-harness `.cljc` example included.

## Transition

1. Author pure `examples/cljc-command-guard/src/guard/core.cljc` plus thin `bb_main.clj` and `opencode_entry.cljs` wrappers and declarative `plugin.yaml`.
2. Wire an example bundle package in `flake.nix` using `flake.lib.mkCherryModule` and `flake.lib.mkPluginBundles`.
3. Add cross-harness differential tests in `tests/unit/examples/cljc-command-guard.test.ts`.

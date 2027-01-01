---
state: proposed
needs:
  - add-hermetic-cherry-and-squint-nix-module-builders
touches:
  - nix/mk-dev-repl-shim.nix
  - adapters/opencode/runtime/dev-repl-shim.mjs
  - adapters/claude-code/runtime/dev-repl-mod.mjs
  - flake.nix
  - tests/unit/dev-repl-shim.test.ts
  - scripts/check-workspace.sh
  - dev/flake-module.nix
observed-commit: 78ecbd4
---

# Add opt-in dev-mode live REPL forwarding and hot-reload shim

## Observed state

Because OpenCode and Claude Code load in-process ESM modules once at session startup, editing Clojure or TypeScript plugin code requires restarting the agent session unless an explicit dev-mode indirection layer is wired in.

## Desired state

- `adapters/opencode/runtime/dev-repl-shim.mjs` pre-registers supported OpenCode V2 hooks and forwards event payloads over a local Unix socket (`PLUGIN_DEV_REPL_SOCKET`) to a running Babashka or Clojure REPL handler, applying returned block/rewrite/escalation responses live.
- `adapters/claude-code/runtime/dev-repl-mod.mjs` wraps top-level React/Ink render functions and hook callbacks behind a swappable atom/subscriber store so re-evaluating a render function in a dev REPL triggers an immediate Ink redraw without restarting Claude Code.
- Production bundles built via `flake.lib.mkPluginBundles` never include dev-repl shim code or open listening sockets; dev shims are opted into explicitly via `flake.lib.mkDevReplBundle`.

### Check

- `tests/unit/dev-repl-shim.test.ts` starts a mock Unix-socket server in a temporary directory, swaps the handler response mid-process, and asserts the live `opencode` shim immediately reflects the updated decision without re-importing the module.
- Bundle inspection tests assert production bundles from `flake.lib.mkPluginBundles` contain zero references to `PLUGIN_DEV_REPL_SOCKET` or `dev-repl-shim`.

## Transition

1. Create standalone runtime shims `adapters/opencode/runtime/dev-repl-shim.mjs` and `adapters/claude-code/runtime/dev-repl-mod.mjs` (no inline script strings).
2. Export `flake.lib.mkDevReplBundle` in `nix/mk-dev-repl-shim.nix` and `flake.nix`, keeping production `mkPluginBundles` completely isolated from dev-socket code.
3. Add live hot-swap and production-isolation unit tests in `tests/unit/dev-repl-shim.test.ts`.

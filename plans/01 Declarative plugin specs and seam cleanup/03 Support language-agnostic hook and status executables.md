---
state: implemented
needs:
  - generalize-sdk-surfaces-guards-and-hook-protocol-seam
touches:
  - src/types.ts
  - src/schema.ts
  - adapters/claude-code/src/index.ts
  - adapters/antigravity-cli/src/index.ts
  - adapters/antigravity-cli/runtime/statusline-wrapper.sh
  - tests/unit/adapters/claude-code.test.ts
  - tests/unit/adapters/antigravity-cli.test.ts
  - tests/unit/examples/agentree-statusline.test.ts
observed-commit: 78ecbd4
---

# Support language-agnostic hook and status executables

## Observed state

`adapters/antigravity-cli/src/index.ts` hardcodes `${nodeBin} ./scripts/hook-entry.mts` for every hook, and `adapters/antigravity-cli/runtime/statusline-wrapper.sh` hardcodes `exec "@NODE_BIN@" "$PLUGIN_ROOT/@TOOL_REL_PATH@" "$@"`, blocking plugins written in Rust, Go, Babashka, Python, or POSIX shell from emitting native binary hooks or status commands.

## Desired state

- Hook and companion-status declarations accept either a bundled declarative runtime action or an explicit executable command (`command` plus optional `args` and bundled binary/script assets).
- `adapters/claude-code` and `adapters/antigravity-cli` emit direct executable invocations without wrapping non-Node binaries in a Node interpreter.
- Node-backed companion tools such as `agentree-statusline` continue to work by declaring Node or an explicit wrapper command in their spec rather than hardcoding Node in the adapter.

### Check

- Unit tests build a fixture plugin backed by a standalone non-Node executable (such as a POSIX `sh` script) for both `claude-code` and `antigravity-cli`, assert the emitted `hooks.json` and `bin/` wrapper contain zero `node` references, and execute the emitted hook end-to-end.
- `nix flake check` and `nix build --no-link .#agentree-statusline-bundles` pass without regression.

## Transition

1. Extend the hook and companion-command schemas in `src/types.ts` and `src/schema.ts` with a discriminated union distinguishing declarative asset actions from executable command handlers.
2. Replace hardcoded Node invocations in `adapters/antigravity-cli/src/index.ts`, `adapters/antigravity-cli/runtime/statusline-wrapper.sh`, and `adapters/claude-code/src/index.ts` with command rendering from the spec.
3. Add a non-Node executable fixture test covering both targets alongside the existing `agentree-statusline` bundle test.

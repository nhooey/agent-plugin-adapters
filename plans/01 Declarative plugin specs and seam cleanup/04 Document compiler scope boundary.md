---
state: implemented
needs:
  - support-language-agnostic-hook-and-status-executables
touches:
  - README.md
  - AGENTS.md
observed-commit: 78ecbd4
---

# Document compiler scope boundary

## Observed state

`README.md` and `AGENTS.md` still describe `agent-plugin-adapters` as a two-target TypeScript SDK (`claude-code` and `antigravity-cli`) declaring plugins in TypeScript (`plugin.ts`), without documenting its `agent-harness-specs` dependency or clarifying that Nix, Rust, and Go tools consume `nhooey/agent-harness-specs` directly rather than depending on this repository.

## Desired state

- `README.md` and `AGENTS.md` document `agent-plugin-adapters` as the cross-harness plugin-bundle compiler taking declarative `plugin.yaml` specs and `nhooey/agent-harness-specs`'s compiled JSON registry as inputs.
- Both documents explicitly state the repository boundary: Nix, Rust, and Go consumers that only need harness schemas, paths, or envelopes read `nhooey/agent-harness-specs` directly, and host installation belongs to `nhooey/agent-plugins-nix`.
- Examples and CLI commands in both files match `plugin-build build examples/agentree-statusline/plugin.yaml --out dist`.

### Check

- `nix flake check` passes `treefmt` (including `markdown-sentence-per-line`) on updated `README.md` and `AGENTS.md`.
- Every file path and command cited in `README.md` and `AGENTS.md` exists in the repository.

## Transition

1. Update `README.md` to state the compiler role, explicit consumer boundaries, `plugin.yaml` authoring flow, and `nhooey/agent-harness-specs` integration.
2. Update `AGENTS.md` layout and command references to reflect `plugin.yaml`, `src/schema.ts`, `src/protocol.ts`, and `src/registry.ts`.
3. Run `nix fmt` and `nix flake check` to verify one-sentence-per-line formatting.

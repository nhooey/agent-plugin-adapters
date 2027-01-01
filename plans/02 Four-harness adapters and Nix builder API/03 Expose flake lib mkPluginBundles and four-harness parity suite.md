---
state: implemented
needs:
  - add-codex-adapter-with-ask-to-deny-lowering
  - add-opencode-v2-esm-adapter-and-subprocess-shim
touches:
  - flake.nix
  - nix/mk-plugin-bundles.nix
  - tests/unit/registry.test.ts
  - README.md
  - AGENTS.md
observed-commit: 5774dfb
---

# Expose flake lib mkPluginBundles and four-harness parity suite

## Observed state

`flake.nix` exposes only `packages.<system>.plugin-build` and a hardcoded `agentree-statusline-bundles` derivation, providing no reusable `flake.lib.mkPluginBundles` helper for downstream Nix flakes and no four-harness contract parity check covering `codex` and `opencode`.

## Desired state

- `nix/mk-plugin-bundles.nix` defines a pure Nix builder exported as `flake.lib.mkPluginBundles` taking `{ pkgs, src, pluginYaml ? "plugin.yaml", targets ? [ "antigravity-cli" "claude-code" "codex" "opencode" ], runtimeDir ? null }` and returning `{ all, byTarget = { ... } }` with zero IFD.
- `flake.nix` rewrites `packages.<system>.agentree-statusline-bundles` in terms of `flake.lib.mkPluginBundles` (dogfooding the exported library).
- `tests/unit/registry.test.ts` asserts contract parity across all four targets (`antigravity-cli`, `claude-code`, `codex`, `opencode`) against `nhooey/agent-harness-specs` (`dist/registry.json`), including custom injected registry paths.

### Check

- `nix build --no-link .#agentree-statusline-bundles` succeeds through `flake.lib.mkPluginBundles` with zero IFD.
- `nix flake check` passes four-harness parity tests in `tests/unit/registry.test.ts` and verifies all four target directories emit valid manifests and hook configurations.

## Transition

1. Extract `nix/mk-plugin-bundles.nix` using `plugin-build` and `AGENT_HARNESS_SPECS_REGISTRY`, and export `flake.lib.mkPluginBundles` in `flake.nix`.
2. Switch `packages.<system>.agentree-statusline-bundles` in `flake.nix` to call `mkPluginBundles`.
3. Expand `tests/unit/registry.test.ts` to assert manifest paths, hook paths, and capability parity across all four adapters, and document `flake.lib.mkPluginBundles` in `README.md` and `AGENTS.md`.

# agent-plugin-adapters

A cross-harness coding-agent plugin-bundle compiler that reads declarative `plugin.yaml` specifications and compiles capability-resolved plugin bundles per harness from [`nhooey/agent-harness-specs`](https://github.com/nhooey/agent-harness-specs).

Each harness offers a different set of extension points: hooks, tools, skills, status lines, panes, and subagents.
An adapter resolves each plugin feature against the target harness's verified capabilities in `agent-harness-specs` and degrades unsupported features through explicit fallbacks rather than restricting plugins to the lowest common denominator.

## Scope boundary

- **What this repository owns:** Declarative `plugin.yaml` validation, capability fallback resolution, unified `HookProtocol` wire codecs, deterministic multi-harness plugin-bundle emission (`plugin-build`), and the pure `flake.lib.mkPluginBundles` Nix builder across `antigravity-cli`, `claude-code`, `codex`, and `opencode`.
- **What reads `nhooey/agent-harness-specs` directly:** Nix, Rust, and Go tools that only need harness paths, schemas, or hook envelopes consume `nhooey/agent-harness-specs` (`lib.registry` / `lib.registryJsonPath`) directly rather than depending on this compiler.
- **What owns host installation:** Installing and wiring emitted bundles into user or project harness directories belongs to `nhooey/agent-plugins-nix`.

The repository holds the pure TypeScript compiler core (`src/`), per-harness adapters (`adapters/`), empirically proven Antigravity CLI runtime claims (`tests/claims/antigravity-cli/`), the `agentree-statusline` declarative plugin example (`examples/agentree-statusline/plugin.yaml`), research reports (`docs/reports/`), and the plan graph ([`plans/`](plans/README.md)).

## Development

`nix develop` enters the dev shell, links `node_modules` from the Nix store, sets `AGENT_HARNESS_SPECS_REGISTRY`, and reconciles project skills from `.agents/skills.yaml`.
`nix fmt` formats the repository and `nix flake check` runs formatting, strict TypeScript type-checking, plan checks, and all SDK, schema, registry-parity, adapter, and plugin-bundle tests.
`nix build .#agentree-statusline-bundles` compiles `examples/agentree-statusline/plugin.yaml` into deterministic `claude-code` and `antigravity-cli` plugin directories through `flake.lib.mkPluginBundles`.
`nix build .#types` emits offline TypeScript `.d.ts` declarations for `src/hook-types.ts` (with `flake.lib.hookTypesDir` exposing the single-file source directory directly) without pulling `node_modules`.
Downstream flakes call `agent-plugin-adapters.lib.mkPluginBundles { inherit pkgs src; }` to obtain `{ all, byTarget = { antigravity-cli, claude-code, codex, opencode }; }` derivations without IFD.

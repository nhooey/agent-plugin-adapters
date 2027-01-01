# Plans

Active multi-step engineering plans live under `plans/` as domain-first Markdown graphs.
Run `plans status` for rollups, `plans ready` for unblocked work waves, and `plans check --strict --stale` to validate schema, links, and staleness.

## Active plans

| Plan | Kind | Essence |
| --- | --- | --- |
| [02 Four-harness adapters and Nix builder API](<02 Four-harness adapters and Nix builder API/_0-overview.md>) | Multi-harness / Nix library | Add `codex` (`ask`/`force_ask` → `deny` lowering) and `opencode` (V2 ESM `setup(ctx)` plus subprocess shim) adapters driven by `agent-harness-specs`, and expose `flake.lib.mkPluginBundles`. |
| [03 Claim retirement and dev flake convergence](<03 Claim retirement and dev flake convergence/_0-overview.md>) | Consolidation / cleanup | Retire legacy local `tests/claims/` and hardcoded claim ID tables once `agent-harness-specs` completes its `citena` schema cutover, and converge `dev/` onto `nix-dev-modules`. |
| [04 Clojure in-process plugins and live REPL dev loop](<04 Clojure in-process plugins and live REPL dev loop/_0-overview.md>) | Language extension / DX | Compile Clojure `.cljs`/`.cljc` modules to standalone ESM via Cherry or Squint plus `esbuild` in Nix for in-process `opencode` and `claude-code` surfaces, with an opt-in dev-mode live REPL hot-reload shim. |

## Boundaries & cross-plan order

- **02 Four-harness adapters and Nix builder API → 04 Clojure in-process plugins and live REPL dev loop:** Plan `02` adds `codex`, `opencode`, and `flake.lib.mkPluginBundles` on top of the declarative `plugin.yaml` schema and unified `HookProtocol` seam; Plan `04` builds hermetic Clojure-to-ESM helpers and dev REPL shims on top of Plan `02`'s in-process adapter contracts.
- **03 Claim retirement and dev flake convergence:** Independent of Plan `02` and Plan `04`, with its claim-retirement leaf gated on `nhooey/agent-harness-specs` completing its `nhooey/citena` W3C Web Annotation / Robust Links migration.
- **External repository boundaries:** `nhooey/agent-harness-specs` owns canonical harness facts and empirical proofs; `nhooey/agent-plugins-nix` owns host installation and Home Manager wiring; `nhooey/agent-plugin-adapters` owns only cross-harness plugin-bundle compilation and runtime protocol codecs.

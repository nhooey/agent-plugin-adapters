---
state: proposed
needs:
  - add-hermetic-cherry-and-squint-nix-module-builders
  - build-shared-cljc-guard-example-for-subprocess-and-opencode
  - add-opt-in-dev-mode-live-repl-forwarding-and-hot-reload-shim
---

# Clojure in-process plugins and live REPL dev loop

Enable authoring in-process `opencode` plugins and `claude-code` React/Ink mods in Clojure via Cherry or Squint compiled hermetically to standalone ESM in Nix, share pure `.cljc` core logic across subprocess and in-process harnesses, and provide an opt-in dev-mode live REPL hot-reload shim stripped from production bundles.

| Before | After |
| --- | --- |
| In-process `opencode` plugins and `claude-code` mods must be authored in TypeScript/TSX | Nix helpers `mkCherryModule` and `mkSquintModule` compile `.cljs`/`.cljc` (including `#jsx`) + `esbuild` into single-file zero-`node_modules` ESM modules consumed by `plugin.yaml` |
| Clojure/Babashka guard logic cannot run in-process inside OpenCode without shelling out | Pure `.cljc` guard namespaces compile to both Babashka/Clojure subprocess hooks and Cherry-compiled OpenCode ESM modules |
| Tweaking in-process hook handlers or React/Ink UI panels requires restarting the agent session | An opt-in dev-mode shim forwards hook events to a local Babashka/Clojure REPL socket and hot-swaps React/Ink render atoms without restarting the harness |

**Scope:** Language extension & developer experience · Targets `nix/`, `flake.nix`, `adapters/opencode/`, `adapters/claude-code/`, `examples/`, and `tests/unit/` · Hard constraints: zero runtime `node_modules` in Nix-built ESM outputs, zero JVM/Closure Compiler requirement in runtime plugin bundles, dev REPL strictly opt-in and excluded from production Nix derivations, and `nix flake check` passing hermetically offline.

## Decisions needed

| Decision | Recommended default | Blocks | Details in `_1-decisions.md` |
| --- | --- | --- | --- |
| Default Clojure-to-JS compiler for `.cljc` vs thin UI shims | Support both `mkCherryModule` (default for `.cljc` sharing with persistent data structures) and `mkSquintModule` (for minimal-footprint JS/JSX shims) | `add-hermetic-cherry-and-squint-nix-module-builders` | [Cherry versus Squint for in-process surfaces](_1-decisions.md#cherry-versus-squint-for-in-process-surfaces) |

## Desired state

- `flake.lib.mkCherryModule` and `flake.lib.mkSquintModule` compile `.cljs`/`.cljc` sources (supporting `#jsx` Hiccup syntax) and bundle runtime helpers via `nixpkgs#esbuild` (`--bundle --format=esm`) into standalone `.mjs` files with zero runtime `node_modules`.
- A reference `.cljc` guard example builds and passes tests across both Babashka subprocess execution (for `claude-code`, `antigravity-cli`, `codex`) and Cherry-compiled ESM execution inside OpenCode's V2 `setup(ctx)` harness mock.
- An opt-in dev-mode shim (`PLUGIN_DEV_REPL=1` or explicit dev bundle flag) pre-registers harness event hooks behind a swappable handler/render `atom` or Unix-socket REPL bridge so live REPL redefinitions take effect on the next tool call or UI redraw without restarting the agent, while production builds strip all dev-socket code.

### Check

- `nix flake check` compiles sample Cherry and Squint modules (including `#jsx`) offline, asserts the emitted `.mjs` files have zero external `node_modules` imports, and executes both the Babashka and OpenCode ESM paths of the shared `.cljc` example.
- Dev-REPL tests verify hot-swapping a handler through a temporary Unix socket changes hook decisions mid-process and verify production bundles built via `flake.lib.mkPluginBundles` contain zero dev-socket listeners.

## Scope boundaries

### Non-Goals

- **Rewriting the `agent-plugin-adapters` bundle compiler (`src/`) in Clojure:** `src/` remains lean Node 26 TypeScript unless a separate rewrite plan is approved.
- **Core `codex` and `opencode` adapter contracts and `flake.lib.mkPluginBundles`:** owned by [02 Four-harness adapters and Nix builder API](<../02 Four-harness adapters and Nix builder API/_0-overview.md>).
- **Full ClojureScript (`shadow-cljs` / Google Closure Compiler) web applications:** outside scope for lightweight harness plugins.

### Rabbit Holes

> [!WARNING]
>
> Never embed an active nREPL or eval socket in production Nix plugin bundles; dev-mode REPL hooks must be gated to a separate dev derivation or explicit dev flag and fail closed (disabled) by default.
> Do not rely on `cherry-cljs` or `squint-cljs` resolving `node_modules` at harness runtime; always bundle runtime helpers into the emitted `.mjs` with `esbuild` during the Nix build so read-only Nix store plugin paths work standalone.

## Architecture and domains

```mermaid
flowchart LR
  p02["Plan 02 Goal (4-harness adapters + mkPluginBundles)"] --> b1["01 mkCherryModule + mkSquintModule"]
  b1 --> b2["02 Shared .cljc guard example (bb + OpenCode)"]
  b1 --> b3["03 Opt-in dev REPL forwarding + hot-reload shim"]
```

| Deliverable | Owns | Leaf |
| --- | --- | --- |
| Hermetic Nix CLJS builders | `flake.lib.mkCherryModule` and `flake.lib.mkSquintModule` compiling `.cljs`/`.cljc` + `#jsx` via `esbuild` to standalone ESM | [01 Add hermetic Cherry and Squint Nix module builders](<01 Add hermetic Cherry and Squint Nix module builders.md>) |
| Shared `.cljc` example | Single pure `.cljc` guard running via Babashka subprocesses and Cherry-compiled OpenCode ESM | [02 Build shared cljc guard example for subprocess and OpenCode](<02 Build shared cljc guard example for subprocess and OpenCode.md>) |
| Live REPL dev loop | Opt-in dev Unix-socket REPL bridge and atom/watch React/Ink hot-reload wrapper excluded from production bundles | [03 Add opt-in dev-mode live REPL forwarding and hot-reload shim](<03 Add opt-in dev-mode live REPL forwarding and hot-reload shim.md>) |

- **Settled ADRs, alternatives, and reuse-ladder table:** [`_1-decisions.md`](_1-decisions.md)

---
state: proposed
needs:
  - add-codex-adapter-with-ask-to-deny-lowering
  - add-opencode-v2-esm-adapter-and-subprocess-shim
  - expose-flake-lib-mkpluginbundles-and-four-harness-parity-suite
---

# Four-harness adapters and Nix builder API

Extend `agent-plugin-adapters` from two targets (`claude-code`, `antigravity-cli`) to all four canonical harnesses (`antigravity-cli`, `claude-code`, `codex`, `opencode`) driven strictly by `nhooey/agent-harness-specs`, and export `flake.lib.mkPluginBundles` so downstream Nix flakes build multi-harness plugin bundles without IFD.

| Before | After |
| --- | --- |
| `TARGET_IDS` and `DEFAULT_ADAPTERS` cover only `claude-code` and `antigravity-cli` | All four canonical targets (`antigravity-cli`, `claude-code`, `codex`, `opencode`) derive capabilities, packaging paths, and wire encodings from `agent-harness-specs` |
| Codex's `no_ask_decision` gap and OpenCode's in-process V2 `setup(ctx)` hook API have no adapter implementations | `adapters/codex` lowers `ask` and `force_ask` fail-closed to `deny`; `adapters/opencode` emits V2 `ctx.tool.hook("execute.before")` / `ctx.permission.assert` ESM modules and optional subprocess shims |
| Downstream flakes must shell out to `plugin-build` via ad-hoc `pkgs.runCommand` snippets | `flake.lib.mkPluginBundles` exposes a pure Nix builder taking a `plugin.yaml` tree and target list to produce deterministic per-harness bundle derivations |

**Scope:** Multi-harness adapter expansion & Nix library export · Targets `src/`, `adapters/{codex,opencode}/`, `flake.nix`, `scripts/`, `dev/flake-module.nix`, and `tests/unit/` · Hard constraints: zero hardcoded harness paths or capabilities outside `src/registry.ts`, fail-closed lowering for Codex `no_ask_decision`, zero IFD in `flake.lib.mkPluginBundles`, and `nix flake check` passing offline.

## Desired state

- `TARGET_IDS` includes `antigravity-cli`, `claude-code`, `codex`, and `opencode`, with `DEFAULT_CAPABILITY_MATRIX` derived dynamically for all four targets from `nhooey/agent-harness-specs` (`dist/registry.json`).
- `adapters/codex` emits Agent Plugins `1.0.0` bundles (`plugin.json`, `hooks/hooks.json`), decodes `PreToolUse` (`Bash`, `apply_patch`, `spawn_agent`), encodes `deny`/`rewrite`/`remind`, and lowers unsupported `ask` and `force_ask` decisions fail-closed to `deny` (annotated with the registry's `no_ask_decision` gap).
- `adapters/opencode` emits `package.json` plus V2 ESM modules implementing `setup(ctx)` over `ctx.tool.hook("execute.before")` (blocking via thrown `Tool.Error`, rewriting via `event.input`, escalating via `ctx.permission.assert`), supporting both native ESM modules and generated subprocess-forwarding shims for compiled binaries.
- `flake.lib.mkPluginBundles` builds deterministic per-harness derivations from a `plugin.yaml` source tree without IFD, leaving host installation and Home Manager wiring to `nhooey/agent-plugins-nix`.

### Check

- `nix flake check` runs strict `tsc --noEmit` and unit suites for all four adapters (`antigravity-cli`, `claude-code`, `codex`, `opencode`), including contract parity assertions against `agent-harness-specs` `dist/registry.json`.
- Codex lowering tests assert `ask` and `force_ask` emit `permissionDecision: "deny"` rather than unsupported `"ask"`, and OpenCode tests execute the emitted V2 ESM module against a mock `ctx` verifying block, input rewrite, and subprocess forwarding.
- `nix build --no-link` evaluates `flake.lib.mkPluginBundles` on `examples/agentree-statusline` and a four-harness guard fixture with zero IFD.

## Scope boundaries

### Non-Goals

- **Schema cleanup and `plugin.yaml` migration:** owned by [01 Declarative plugin specs and seam cleanup](<../01 Declarative plugin specs and seam cleanup/_0-overview.md>).
- **Retiring legacy local `tests/claims/` or adopting `nix-dev-modules`:** owned by [03 Claim retirement and dev flake convergence](<../03 Claim retirement and dev flake convergence/_0-overview.md>).
- **Clojure/Cherry/Squint build helpers and dev REPL shims:** owned by [04 Clojure in-process plugins and live REPL dev loop](<../04 Clojure in-process plugins and live REPL dev loop/_0-overview.md>).
- **Host plugin activation, Home Manager modules, and unified `off | remind | block` host switches:** owned by `nhooey/agent-plugins-nix`.
- **Policy evaluation engines (`command-guard` / `norma` rule evaluators):** owned by their respective tool repositories; this repository compiles and adapts the harness plugin bundles that invoke them.

### Rabbit Holes

> [!WARNING]
>
> Do not emit `permissionDecision: "ask"` on Codex even if a plugin requests `ask` or `force_ask`; `agent-harness-specs` records `no_ask_decision` (`"ask"` causes the hook run to fail open and lets the tool execute), so Codex must lower fail-closed to `"deny"` unless the plugin explicitly opts into `else: "off"`.
> Do not target OpenCode V1 `tool.execute.before` exports; target the verified V2 `setup(ctx)` + `ctx.tool.hook("execute.before")` plugin module contract recorded in `agent-harness-specs`.

## Architecture and domains

```mermaid
flowchart LR
  p01["Plan 01 Goal (plugin.yaml + HookProtocol)"] --> c1["01 Codex adapter (ask -> deny)"]
  p01 --> c2["02 OpenCode V2 ESM adapter + shim"]
  c1 --> c3["03 flake.lib.mkPluginBundles + 4-harness parity"]
  c2 --> c3
```

| Deliverable | Owns | Leaf |
| --- | --- | --- |
| Codex adapter | Agent Plugins `1.0.0` bundle emission, `PreToolUse` codec, fail-closed `ask`/`force_ask` → `deny` lowering | [01 Add Codex adapter with ask-to-deny lowering](<01 Add Codex adapter with ask-to-deny lowering.md>) |
| OpenCode adapter | `package.json` + V2 ESM `setup(ctx)` emitter, `execute.before` codec, subprocess-forwarding shim | [02 Add OpenCode V2 ESM adapter and subprocess shim](<02 Add OpenCode V2 ESM adapter and subprocess shim.md>) |
| Nix library & parity | `flake.lib.mkPluginBundles`, `DEFAULT_ADAPTERS` wiring, four-harness parity test suite | [03 Expose flake lib mkPluginBundles and four-harness parity suite](<03 Expose flake lib mkPluginBundles and four-harness parity suite.md>) |

- **Settled ADRs, alternatives, and reuse-ladder table:** [`_1-decisions.md`](_1-decisions.md)

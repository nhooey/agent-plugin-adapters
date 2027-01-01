---
state: proposed
needs:
  - add-declarative-plugin-yaml-schema-and-remove-dead-handlers
  - generalize-sdk-surfaces-guards-and-hook-protocol-seam
  - support-language-agnostic-hook-and-status-executables
  - document-compiler-scope-boundary
---

# Declarative plugin specs and seam cleanup

Replace static TypeScript data-as-code plugin definitions and unused callback seams with schema-validated `plugin.yaml`, unify per-harness wire codecs behind one `HookProtocol` interface, and decouple subprocess hooks and companion status commands from Node-only wrappers.

| Before | After |
| --- | --- |
| Plugin specs are 130+ lines of static TypeScript (`plugin.ts`) carrying unused `handler` functions on hooks and guards | Declarative `plugin.yaml` validated via `yaml` + `valibot` defines metadata, skills, hook actions, surfaces, and fallbacks with zero dead callbacks |
| `StatusSurfaceDecl` leaks `claudeMod`, guards only allow `"subagent"`, and `protocol.mts` duplicates core types and hand-coded field maps | Harness-agnostic surface and `GuardDecl` types support `force_ask` and `remind`, and one `HookProtocol` seam reads tool/field maps from data |
| Subprocess hooks and companion commands hardcode `${nodeBin}` wrappers in `adapters/antigravity-cli/` | Subprocess hooks and companion commands invoke any executable path or Nix binary (Rust, Go, Babashka, Python, shell, or TS/JS) |

**Scope:** Refactor / schema & seam deepening · Targets `src/`, `adapters/{claude-code,antigravity-cli}/`, `examples/agentree-statusline/`, `tests/unit/`, `README.md`, and `AGENTS.md` · Hard constraints: zero backwards-compatibility shims for dead `handler` fields, strict TypeScript 7 (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`), pure functional Tier-1 core with I/O at the edges, and `nix flake check` passing offline.

## Decisions needed

| Decision | Recommended default | Blocks | Details in `_1-decisions.md` |
| --- | --- | --- | --- |
| Keep optional `.ts` plugin entry points alongside `plugin.yaml` | Make `plugin.yaml` the primary declarative contract and accept `.ts` only as an internal SDK API, removing `examples/agentree-statusline/plugin.ts` | `add-declarative-plugin-yaml-schema-and-remove-dead-handlers` | [Declarative plugin YAML over TypeScript builders](_1-decisions.md#declarative-plugin-yaml-over-typescript-builders) |

## Desired state

- `plugin-build build <plugin.yaml>` loads and validates declarative `plugin.yaml` manifests against a closed Valibot Standard Schema parsed via `yaml` (`parseDocument`), and `examples/agentree-statusline/plugin.yaml` replaces `examples/agentree-statusline/plugin.ts`.
- `src/types.ts` and `src/build.ts` carry zero unused `handler` callbacks and zero harness-specific `claudeMod` fields, generalize `GuardDecl` across all `CanonicalOperation` values, and extend `GuardAnswer` with `force_ask` and `remind`.
- Both `adapters/claude-code` and `adapters/antigravity-cli` implement one shared `HookProtocol` interface backed by registry/data-driven tool and field mappings, with zero duplicated `WireResult` or `Antigravity*` shadow types in `protocol.mts`.
- Subprocess hooks and companion status surfaces execute arbitrary command binaries or scripts rather than hardcoding Node 26 wrappers.
- `README.md` and `AGENTS.md` document that `agent-plugin-adapters` is the cross-harness plugin-bundle compiler, distinct from consumers that read `nhooey/agent-harness-specs` directly.

### Check

- `nix flake check` passes all checks (`workspace`, `plans`, `treefmt`), and `nix build --no-link .#agentree-statusline-bundles` emits identical deterministic bundles from `examples/agentree-statusline/plugin.yaml`.
- Schema fixture tests validate valid `plugin.yaml` inputs and reject unknown keys, invalid plugin names, and malformed capability requirements.
- Protocol contract tests verify both adapters satisfy the shared `HookProtocol` interface across `shell` and `subagent` guards (`allow`, `deny`, `ask`, `force_ask`, `remind`, `rewrite`) and prompt hooks.

## Scope boundaries

### Non-Goals

- **Adding `codex` and `opencode` adapters or `flake.lib.mkPluginBundles`:** owned by [02 Four-harness adapters and Nix builder API](<../02 Four-harness adapters and Nix builder API/_0-overview.md>).
- **Deleting legacy `tests/claims/` or migrating `dev/` to `nix-dev-modules`:** owned by [03 Claim retirement and dev flake convergence](<../03 Claim retirement and dev flake convergence/_0-overview.md>).
- **Clojure/Cherry/Squint in-process compilation or live REPL shims:** owned by [04 Clojure in-process plugins and live REPL dev loop](<../04 Clojure in-process plugins and live REPL dev loop/_0-overview.md>).
- **Host installation or Home Manager plugin wiring:** owned by `nhooey/agent-plugins-nix`.

### Rabbit Holes

> [!WARNING]
>
> Do not build a custom YAML parser or hand-written recursive object validator; parse YAML 1.2 with `yaml` (`parseDocument`) and validate with a Standard Schema library (`valibot`).
> Do not break standalone execution of emitted `antigravity-cli` hook scripts by importing build-time `src/registry.ts` inside the runtime entry point; bundle or copy only pure protocol runtime modules into emitted bundles.

## Architecture and domains

```mermaid
flowchart LR
  yamlSpec["plugin.yaml"] --> loader["YAML + Valibot Loader (src/schema.ts)"]
  regJson["agent-harness-specs dist/registry.json"] --> reg["Registry Reader (src/registry.ts)"]
  loader --> core["Capability Resolver + Builder (src/capabilities.ts, src/build.ts)"]
  reg --> core
  reg --> proto["Unified HookProtocol + Data Maps"]
  core --> adapters["TargetAdapter Implementations (claude-code, antigravity-cli)"]
  proto --> adapters
  adapters --> cli["Edge Materializer (src/cli.ts)"]
```

| Deliverable | Owns | Leaf |
| --- | --- | --- |
| Declarative `plugin.yaml` schema | Closed YAML 1.2 + Valibot schema, CLI loader, dead `handler` removal, `examples/agentree-statusline/plugin.yaml` | [01 Add declarative plugin YAML schema and remove dead handlers](<01 Add declarative plugin YAML schema and remove dead handlers.md>) |
| Generalized SDK & protocol seam | Harness-agnostic `StatusSurfaceDecl`, generalized `GuardDecl`, `force_ask`/`remind` answers, unified `HookProtocol`, deduplicated `protocol.mts` | [02 Generalize SDK surfaces guards and hook protocol seam](<02 Generalize SDK surfaces guards and hook protocol seam.md>) |
| Language-agnostic executables | Arbitrary executable/binary hook and companion command support without hardcoded Node wrappers | [03 Support language-agnostic hook and status executables](<03 Support language-agnostic hook and status executables.md>) |
| Scope documentation | Clear compiler scope boundary in `README.md` and `AGENTS.md` | [04 Document compiler scope boundary](<04 Document compiler scope boundary.md>) |

- **Settled ADRs, alternatives, and reuse-ladder table:** [`_1-decisions.md`](_1-decisions.md)

# Decisions — Declarative plugin specs and seam cleanup

## Reuse and dependency verification

| Sub-capability | Tier | Pinned library / tool | Verified public API entry point |
| --- | --- | --- | --- |
| YAML 1.2 parsing with structured diagnostics | 4 | `yaml` (npm, eemeli) | `parseDocument(source)` → `doc.errors`, `doc.toJS()` |
| Runtime schema validation with inferred TS types | 4 | `valibot` (npm, Standard Schema V1) | `v.strictObject`, `v.safeParse`, `v.InferOutput` |
| Canonical harness packaging, event, and tool facts | 2 | `nhooey/agent-harness-specs` (`flake.lock`) | `lib.registryJsonPath`, `harnesses.<id>.{lifecycle,plugins,tools}` |
| Standalone runtime bundling for emitted TS hooks | 4 | `nixpkgs#esbuild` (`0.27.2`) | `esbuild --bundle --format=esm --platform=node` |

## Declarative plugin YAML over TypeScript builders

- **Status:** Open (blocks `add-declarative-plugin-yaml-schema-and-remove-dead-handlers`).
- **Recommended default:** Make `plugin.yaml` the primary CLI input format for `plugin-build`, migrate `examples/agentree-statusline/plugin.ts` to `examples/agentree-statusline/plugin.yaml`, and drop unused `handler` callbacks from `PromptHookDecl` and `SubagentGuardDecl`.
- **Drivers:** `examples/agentree-statusline/plugin.ts` is 134 lines of purely static metadata, asset paths, and capability fallbacks, and neither adapter ever executes `feature.handler`. Moving static declarations to validated YAML shrinks plugin definitions, enables non-TS authors to declare plugins directly, and removes a misleading seam.

### Alternatives Considered

- **Keep `.ts` plugin definitions and actually bundle `feature.handler`:** Rejected because subprocess hooks across Claude Code, Antigravity CLI, and Codex are language-agnostic executables, and bundling arbitrary TS closures forces a Node runtime onto every hook even when the plugin is purely declarative or backed by a compiled binary.
- **Support both `plugin.yaml` and `plugin.ts` in the CLI indefinitely:** Rejected under zero-backwards-compatibility policy because dual loaders double schema-drift and test surface when no external consumers depend on `plugin.ts`.

## Unified `HookProtocol` seam backed by registry data

- **Decision:** Define one pure `HookProtocol` interface in `src/protocol.ts` implemented by each harness adapter using tool-name and argument-slot lookup tables derived from `agent-harness-specs` (`harnesses.<id>.tools.tools` and `lifecycle.events`), and bundle emitted runtime scripts from shared types instead of copy-pasting shadow types in `adapters/antigravity-cli/src/protocol.mts`.
- **Drivers:** Today `adapters/claude-code/src/protocol.ts` and `adapters/antigravity-cli/src/protocol.mts` diverge in function signatures and duplicate `Result`, `SubagentInput`, `PromptEvent`, and JSON type guards, which makes adding `codex` and `opencode` in Plan `02` error-prone.

### Alternatives Considered

- **Keep per-adapter standalone `protocol.mts` files with duplicated types:** Rejected because every new operation or decision (`force_ask`, `remind`) would have to be manually kept in sync across four independent files.
- **Import `src/registry.ts` inside emitted runtime hook scripts:** Rejected because emitted plugin bundles must run standalone in the target harness without reading the build-time Nix store `dist/registry.json` on every hook invocation.

## Language-agnostic executable hooks and companion commands

- **Decision:** Represent subprocess hook handlers and companion status commands as an explicit executable spec (`command` + `args` or bundled script/binary asset) rather than assuming Node 26 + `.mts` entry points.
- **Drivers:** Claude Code, Antigravity CLI, and Codex all invoke subprocess hooks and status commands over stdin/stdout JSON, so plugins written in Rust, Go, Babashka, Python, or POSIX shell should bundle cleanly without a Node runtime wrapper.

### Alternatives Considered

- **Keep `statusline-wrapper.sh` hardcoded to `@NODE_BIN@` and add separate wrapper templates per runtime:** Rejected because a single executable-command contract handles both compiled binaries and interpreted scripts uniformly.

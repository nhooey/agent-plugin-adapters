---
state: implemented
needs:
  - add-declarative-plugin-yaml-schema-and-remove-dead-handlers
touches:
  - src/types.ts
  - src/protocol.ts
  - src/registry.ts
  - src/index.ts
  - adapters/claude-code/src/index.ts
  - adapters/claude-code/src/protocol.ts
  - adapters/antigravity-cli/src/index.ts
  - adapters/antigravity-cli/src/protocol.mts
  - adapters/antigravity-cli/src/hook-entry.mts
  - tests/unit/adapters/claude-code.test.ts
  - tests/unit/adapters/antigravity-cli.test.ts
  - tests/unit/registry.test.ts
observed-commit: 78ecbd4
---

# Generalize SDK surfaces guards and hook protocol seam

## Observed state

`StatusSurfaceDecl` in `src/types.ts` embeds a harness-specific `claudeMod` object, guards are locked to `SubagentGuardDecl` (`operation: "subagent"`), and `GuardAnswer` lacks `force_ask` and `remind`.
`adapters/claude-code/src/protocol.ts` and `adapters/antigravity-cli/src/protocol.mts` expose inconsistent function signatures and duplicate `WireResult`, input/answer types, and JSON guards instead of sharing one `HookProtocol` interface and registry-driven field maps.

## Desired state

- `StatusSurfaceDecl` exposes harness-agnostic surface modes (`inProcessUi`, `companionCommand`, `fallbackSkill`) with zero `claudeMod` naming in `src/types.ts`.
- `GuardDecl` supports any `CanonicalOperation` (`shell`, `read`, `edit`, `write`, `subagent`, and others), and `GuardAnswer` includes `allow`, `deny`, `ask`, `force_ask`, `remind`, and `rewrite`.
- `src/protocol.ts` defines a single pure `HookProtocol` interface (`decodePreTool`, `encodePreTool`, `decodePrompt`, `encodePrompt`), implemented by both `claude-code` and `antigravity-cli` using tool-name and argument-slot mappings extracted from `src/registry.ts`.
- Emitted `antigravity-cli` hook bundles share the canonical protocol contract (bundled via `esbuild` or generated pure runtime modules) with zero hand-duplicated `WireResult` or `Antigravity*` shadow types.

### Check

- Strict TypeScript compilation (`tsc --noEmit`) passes with zero duplicate protocol type declarations across `src/` and `adapters/`.
- Contract tests in `tests/unit/adapters/` and `tests/unit/registry.test.ts` exercise `HookProtocol` across `shell` and `subagent` guards for all six `GuardAnswer` variants and confirm emitted Antigravity hook scripts execute cleanly standalone.

## Transition

1. Generalize `StatusSurfaceDecl`, `GuardDecl`, and `GuardAnswer` in `src/types.ts` and `src/schema.ts`, updating `examples/agentree-statusline/plugin.yaml`.
2. Extend `src/registry.ts` to extract `harnesses.<id>.tools.tools` mappings (`native_name`, `argument_paths`) and define the shared `HookProtocol` interface in `src/protocol.ts`.
3. Refactor `adapters/claude-code` and `adapters/antigravity-cli` onto `HookProtocol`, eliminating shadow types in `protocol.mts` while keeping emitted bundles standalone.
4. Update adapter and registry parity unit tests to verify every decision variant and tool mapping.

---
state: proposed
needs:
  - agent-harness-specs-citena-cutover-gate
  - migrate-and-delete-local-antigravity-claims-and-fixtures
  - converge-dev-flake-onto-nix-dev-modules
---

# Claim retirement and dev flake convergence

Retire the pre-`citena` local `tests/claims/` directory and hardcoded claim-ID tables once `nhooey/agent-harness-specs` completes its W3C Web Annotation and Robust Links `citena` schema cutover, and replace hand-rolled `dev/` boilerplate with shared `nhooey/nix-dev-modules`.

| Before | After |
| --- | --- |
| Five Antigravity claims live locally in `tests/claims/antigravity-cli/` (`claim.toml` + `results.json`) with hardcoded `ANTIGRAVITY_CLAIMS`, `CLAUDE_CLAIMS`, and `TARGET_CAPABILITY_CLAIMS` tables in `src/capabilities.ts` | Empirical harness claims live solely in `nhooey/agent-harness-specs`, `tests/claims/` and `tests/fixtures/` are deleted, and `src/capabilities.ts` attaches citations directly from `dist/registry.json` |
| `dev/flake.nix` and `dev/flake-module.nix` hand-wire `devshell`, `treefmt-nix`, `declarative-plans`, and `document-skills` checks | `dev/flake-module.nix` imports `nhooey/nix-dev-modules` (`treefmt-presets`, `plans-check`, `dev-flake-input-shadowing`, `flake-lock-hygiene`) to stay aligned with the rest of the estate |

**Scope:** Consolidation & legacy retirement · Targets `src/capabilities.ts`, `src/types.ts`, `tests/claims/`, `tests/fixtures/`, `tests/unit/`, `dev/`, and `docs/reports/` · Hard constraints: zero loss of empirical coverage (every Antigravity claim verified present in `nhooey/agent-harness-specs` before deletion), gated on `agent-harness-specs` finishing its `citena` schema cutover, and `nix flake check` passing offline.

## Desired state

- All five empirical Antigravity CLI findings previously tracked in `tests/claims/antigravity-cli/` are verified in `nhooey/agent-harness-specs` under the final `citena` W3C Web Annotation / Robust Links schema, and `tests/claims/` plus `tests/fixtures/` are deleted from `agent-plugin-adapters`.
- `src/capabilities.ts` derives capability support and source citation IDs directly from `nhooey/agent-harness-specs` (`dist/registry.json`) with zero hardcoded `ANTIGRAVITY_CLAIMS`, `CLAUDE_CLAIMS`, or `TARGET_CAPABILITY_CLAIMS` tables.
- `dev/flake.nix` and `dev/flake-module.nix` adopt `nhooey/nix-dev-modules` (`plans-check`, `treefmt-presets`, `dev-flake-input-shadowing`, `flake-lock-hygiene`), removing duplicated check boilerplate.

### Check

- `nix flake check` passes with zero references to `tests/claims/`, `ANTIGRAVITY_CLAIMS`, or `CLAUDE_CLAIMS` in `src/` or `adapters/`.
- `nix flake check` runs `plans-check`, `treefmt`, `dev-flake-input-shadowing`, `flake-lock-hygiene`, and `workspace` checks cleanly through `nhooey/nix-dev-modules`.

## Scope boundaries

### Non-Goals

- **`nhooey/citena` core schema cutover and lockstep migration of `nhooey/agent-harness-specs`:** owned externally and tracked here only as `agent-harness-specs-citena-cutover-gate`.
- **`plugin.yaml` schema and `HookProtocol` refactoring:** owned by [01 Declarative plugin specs and seam cleanup](<../01 Declarative plugin specs and seam cleanup/_0-overview.md>).
- **Adding `codex` / `opencode` adapters or Clojure in-process compilation:** owned by [02 Four-harness adapters and Nix builder API](<../02 Four-harness adapters and Nix builder API/_0-overview.md>) and [04 Clojure in-process plugins and live REPL dev loop](<../04 Clojure in-process plugins and live REPL dev loop/_0-overview.md>).

### Rabbit Holes

> [!WARNING]
>
> Do not migrate local `tests/claims/` into `nhooey/agent-harness-specs` before `agent-harness-specs-citena-cutover-gate` is marked `implemented`, or the migrated claims will immediately need rewriting for W3C Web Annotation and Robust Links fields.
> Do not delete `tests/claims/antigravity-cli/` fixtures until their runtime test payloads are either promoted to `nhooey/agent-harness-specs` or retained as pure unit test fixtures under `tests/unit/fixtures/`.

## Architecture and domains

```mermaid
flowchart LR
  p01["Plan 01 Goal"] --> d2["02 Migrate & delete local claims"]
  gate["01 agent-harness-specs Citena cutover gate"] --> d2
  p01 --> d3["03 Converge dev/ onto nix-dev-modules"]
```

| Deliverable | Owns | Leaf |
| --- | --- | --- |
| External `citena` cutover gate | Confirms `nhooey/agent-harness-specs` runs on final W3C Web Annotation / Robust Links `citena` schemas | [01 Agent harness specs Citena cutover gate](<01 Agent harness specs Citena cutover gate.md>) |
| Local claim retirement | Verify coverage in `agent-harness-specs`, delete `tests/claims/` + hardcoded claim tables, read citations from registry | [02 Migrate and delete local Antigravity claims and fixtures](<02 Migrate and delete local Antigravity claims and fixtures.md>) |
| Dev flake convergence | Adopt `nhooey/nix-dev-modules` in `dev/flake.nix` and `dev/flake-module.nix` | [03 Converge dev flake onto nix-dev-modules](<03 Converge dev flake onto nix-dev-modules.md>) |

- **Settled ADRs, alternatives, and reuse-ladder table:** [`_1-decisions.md`](_1-decisions.md)

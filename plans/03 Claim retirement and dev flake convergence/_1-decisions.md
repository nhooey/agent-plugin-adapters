# Decisions — Claim retirement and dev flake convergence

## Reuse and dependency verification

| Sub-capability | Tier | Pinned library / tool | Verified public API entry point |
| --- | --- | --- | --- |
| Empirical harness claims, probes, and citations | 2 | `nhooey/agent-harness-specs` (`flake.lock`) | `dist/registry.json` (`experiments`, `citations[].source_id`) |
| Shared `dev/` flake checks (`plans`, `treefmt`, lock hygiene, shadowing) | 2 | `nhooey/nix-dev-modules` | `flakeModules.{plans-check,treefmt-presets,dev-flake-input-shadowing,flake-lock-hygiene}` |
| Standalone JSON test fixtures for protocol unit tests | 1 | Tracked files under `tests/unit/fixtures/` | `fs.readFileSync` in `node:test` suites |

## Retire `tests/claims/` into `nhooey/agent-harness-specs` after `citena` cutover

- **Decision:** Keep the five local `tests/claims/antigravity-cli/` records untouched until `nhooey/agent-harness-specs` finishes its lockstep `citena` W3C Web Annotation / Robust Links schema cutover, then verify coverage in `agent-harness-specs` and delete `tests/claims/` plus `ANTIGRAVITY_CLAIMS`, `CLAUDE_CLAIMS`, and `TARGET_CAPABILITY_CLAIMS`.
- **Drivers:** `tests/claims/` was an early prototype predating `nhooey/citena` and `nhooey/agent-harness-specs`. Keeping two parallel claim registries guarantees drift, while migrating prematurely before `agent-harness-specs`'s `citena` schema cutover would cause double churn.

### Alternatives Considered

- **Migrate `tests/claims/` immediately onto the older `citena` schema:** Rejected because `nhooey/agent-harness-specs` is already scheduled for zero-shim W3C Web Annotation / Robust Links migration.
- **Keep `tests/claims/` permanently alongside `agent-harness-specs`:** Rejected because `agent-harness-specs` is the single source of truth for empirical harness behaviors.

## Adopt `nhooey/nix-dev-modules` in `dev/`

- **Decision:** Replace hand-written `plans`, `treefmt`, and formatting check wiring in `dev/flake-module.nix` with `nhooey/nix-dev-modules` (`plans-check`, `treefmt-presets`, `dev-flake-input-shadowing`, `flake-lock-hygiene`), keeping only the repo-specific `workspace` check and `devshells.default` commands local.
- **Drivers:** Eliminates duplicated check plumbing across `dev/` partitions and automatically gains input-shadowing and lockfile-hygiene checks maintained in one place.

### Alternatives Considered

- **Keep hand-rolled checks in `dev/flake-module.nix`:** Rejected because it drifts from estate-wide `plans check --strict` and `flake-lock-hygiene` standards.

---
state: proposed
needs:
  - 01 Declarative plugin specs and seam cleanup/goal
touches:
  - dev/flake.nix
  - dev/flake.lock
  - dev/flake-module.nix
observed-commit: 78ecbd4
---

# Converge dev flake onto nix-dev-modules

## Observed state

`dev/flake.nix` and `dev/flake-module.nix` manually wire `treefmt-nix`, `declarative-plans` (`plans check --json` without `--strict`), and `document-skills` (`markdown-sentence-per-line`), omitting shared `dev-flake-input-shadowing` and `flake-lock-hygiene` checks from `nhooey/nix-dev-modules`.

## Desired state

- `dev/flake.nix` pins `nhooey/nix-dev-modules`, and `dev/flake-module.nix` imports `flakeModules.{plans-check,treefmt-presets,dev-flake-input-shadowing,flake-lock-hygiene}`.
- `checks.<system>.plans` enforces strict validation (`plans check --strict`), and repo-specific `checks.<system>.workspace` plus `devshells.default` commands stay minimal beside the imported modules.

### Check

- `nix flake check` passes `workspace`, `plans`, `treefmt`, `dev-flake-input-shadowing`, and `flake-lock-hygiene` hermetically offline.
- `nix develop --command menu` lists `plugin-build`, `tests`, and `typecheck` without regressions.

## Transition

1. Add `nix-dev-modules` to `dev/flake.nix` with `dev-*` follows and update `dev/flake.lock`.
2. Replace duplicated `plans` and `treefmt` check definitions in `dev/flake-module.nix` with `nhooey/nix-dev-modules` options, keeping `workspace` and `devshells.default` intact.
3. Run `nix fmt` and `nix flake check` to verify strict plan checks, input-shadowing checks, and lockfile hygiene.

---
state: proposed
needs:
  - 02 Four-harness adapters and Nix builder API/goal
touches:
  - package.json
  - package-lock.json
  - nix/mk-cljs-module.nix
  - flake.nix
  - tests/unit/cljs-modules.test.ts
  - scripts/check-workspace.sh
  - dev/flake-module.nix
observed-commit: 78ecbd4
---

# Add hermetic Cherry and Squint Nix module builders

## Observed state

In-process `opencode` and `claude-code` plugin surfaces accept only raw TypeScript/JavaScript modules; no Nix builder exists in `flake.lib` to compile `.cljs`/`.cljc` sources via Cherry or Squint into standalone ESM artifacts.

## Desired state

- `nix/mk-cljs-module.nix` exports `flake.lib.mkCherryModule` and `flake.lib.mkSquintModule`, compiling `.cljs`/`.cljc` sources (including `#jsx` syntax) with pinned `cherry-cljs` or `squint-cljs` and bundling runtime dependencies via `nixpkgs#esbuild` (`--bundle --format=esm`).
- Emitted `.mjs` modules are self-contained files with zero external `node_modules` imports (preserving external peer imports such as `react` only when explicitly declared via `external`).
- `flake.lib.mkPluginBundles` accepts outputs of `mkCherryModule` or `mkSquintModule` directly as in-process entry modules for `opencode` and `claude-code`.

### Check

- `nix flake check` builds sample Cherry and Squint fixtures (including a `#jsx` component) offline and verifies the bundled `.mjs` imports execute in Node 26 with zero `node_modules` on `NODE_PATH`.
- `tests/unit/cljs-modules.test.ts` validates exported `setup(ctx)` functions compiled by both Cherry and Squint.

## Transition

1. Pin `cherry-cljs` and `squint-cljs` cleanly in `package.json` / `package-lock.json` (or a dedicated Nix npm lock so root consumers do not pull them unless used).
2. Implement `nix/mk-cljs-module.nix` invoking the compiler followed by `pkgs.esbuild --bundle --format=esm`, and export `mkCherryModule` and `mkSquintModule` on `flake.lib`.
3. Add hermetic offline fixture tests in `tests/unit/cljs-modules.test.ts` covering both compilers and `#jsx` output.

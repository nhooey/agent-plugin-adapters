---
state: implemented
touches:
  - package.json
  - package-lock.json
  - src/schema.ts
  - src/types.ts
  - src/build.ts
  - src/cli.ts
  - src/index.ts
  - examples/agentree-statusline/plugin.yaml
  - examples/agentree-statusline/plugin.ts
  - flake.nix
  - tests/unit/sdk.test.ts
  - tests/unit/examples/agentree-statusline.test.ts
observed-commit: 78ecbd4
---

# Add declarative plugin YAML schema and remove dead handlers

## Observed state

`examples/agentree-statusline/plugin.ts` encodes 134 lines of static metadata, asset paths, and capability fallbacks as TypeScript builder calls, and `src/cli.ts` dynamically `import()`s only `.ts`/`.js` modules.
`PromptHookDecl` and `SubagentGuardDecl` in `src/types.ts` and `src/build.ts` accept `handler` callbacks that neither `claude-code` nor `antigravity-cli` ever compiles or invokes.

## Desired state

- `src/schema.ts` parses `plugin.yaml` via `yaml` (`parseDocument`) and validates it against a closed `valibot` schema that resolves asset paths relative to the YAML file's directory and returns `Result<PluginSpec, string>`.
- `PromptHookDecl` and `GuardDecl` express declarative actions (such as injecting a context asset, appending a prompt asset, or invoking an executable command) with zero unused TypeScript `handler` functions.
- `examples/agentree-statusline/plugin.yaml` replaces `examples/agentree-statusline/plugin.ts`, and `flake.nix` builds `agentree-statusline-bundles` from `plugin.yaml`.
- `src/cli.ts` loads `plugin.yaml` directly without dynamic module `import()`.

### Check

- Unit tests in `tests/unit/sdk.test.ts` validate valid `plugin.yaml` fixtures and reject syntax errors, unknown fields, invalid `PluginName` values, and missing asset paths.
- `nix flake check` and `nix build --no-link .#agentree-statusline-bundles` pass using `examples/agentree-statusline/plugin.yaml`.

## Transition

1. Pin `yaml` and `valibot` in `package.json` and `package-lock.json` so `nix/workspace.nix` builds `node_modules` hermetically via `importNpmLock`.
2. Add `src/schema.ts` exporting `parsePluginYaml` and `loadPluginYaml`, and remove dead `handler` fields and default callback builders from `src/types.ts` and `src/build.ts`.
3. Migrate `examples/agentree-statusline/plugin.ts` to `examples/agentree-statusline/plugin.yaml`, delete `plugin.ts`, and update `src/cli.ts`, `flake.nix`, and unit tests.

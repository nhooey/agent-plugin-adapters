# agent-plugin-adapters

A cross-harness coding-agent plugin-bundle compiler that reads declarative `plugin.yaml` specifications and emits capability-resolved plugin bundles per harness using [`nhooey/agent-harness-specs`](https://github.com/nhooey/agent-harness-specs).
Each adapter degrades features according to verified capabilities from `agent-harness-specs` rather than limiting plugins to features every harness shares.
Nix, Rust, and Go tools that only need harness paths, schemas, or hook envelopes read `nhooey/agent-harness-specs` directly, and host installation lives in `nhooey/agent-plugins-nix`.
See `README.md`.

## Layout

- `src/`: the pure TypeScript compiler core (`types.ts`, `schema.ts` YAML + Valibot `plugin.yaml` loader, `registry.ts` `agent-harness-specs` reader, `capabilities.ts` registry-derived matrix and fallback resolver, `protocol.ts` unified `HookProtocol` seam, `build.ts` deterministic bundle builder, and `cli.ts`).
- `adapters/<harness>/`: per-harness target adapters (`antigravity-cli`, `claude-code`, `codex`, `opencode`) with `src/index.ts`, `src/protocol.ts`, and optional `runtime/` templates.
  Every branch on an empirical Antigravity harness behaviour carries a `// claim: <id>` comment checked against passing `results.json` records.
- `nix/`: pure Nix workspace helpers (`workspace.nix`) and the exported `flake.lib.mkPluginBundles` builder (`mk-plugin-bundles.nix`).
- `tests/`: consolidated unit suites (`tests/unit/`), per-harness claims (`tests/claims/<harness>/<category>/<slug>/{claim.toml,results.json,fixtures/}`), and probe fixtures (`tests/fixtures/<harness>/`).
- `scripts/`: repo-internal build and workspace shell scripts wired from `flake.nix` and `dev/flake-module.nix`.
- `examples/agentree-statusline/`: the `agentree-statusline` plugin declared in `plugin.yaml` and emitted for `claude-code` and `antigravity-cli`.
- `docs/reports/`: dated research and audits, one Markdown file each, named `<YYYY-MM-DD>-<slug>.md`, with `state: current` or `state: superseded` and `as-of:` in their frontmatter.
  A newer finding is a new report that supersedes the old one, never an edit to it.
- `plans/`: the declarative plan graph (`software-design-declarative-plan-graph`), domain-first directories of Markdown nodes with YAML frontmatter and inline `## Observed state`, `## Desired state`, and `## Transition` sections.
  A node links to the report that justifies it.
- `.agents/skills.yaml`: declares this repository's skill family (`claude-code-tools`), reconciled into `.agents/skills/` from the Home Manager `agent-skills-nixpkgs` catalog via `direnv`.
- `.agents/skills/*.preferences.md`: the project's preferences for the skills of the same name, committed; the skills beside them are reconciled links into the Nix store, ignored by git.

## Build and check

Enter the dev shell with `nix develop` (or direnv); it links `node_modules` from the Nix store, exports `AGENT_HARNESS_SPECS_REGISTRY` and `ESBUILD_BIN`, and `direnv` reconciles `.agents/skills.yaml` into `.agents/skills/`.
Then:

- `fmt`: `nix fmt`, treefmt with nixfmt and `markdown-sentence-per-line`.
- `check`: `nix flake check`, formatting, strict `tsc --noEmit`, `plans check`, and `node --test` suites included.
- `plugin-build`: emit per-harness plugin bundles (`plugin-build build examples/agentree-statusline/plugin.yaml --out dist`).
- `plans check` and `plans status`, from `software-design-declarative-plan-graph`, after every change to `plans/`.

`menu` lists the dev shell's other commands.

## Writing

Reports and plans are Markdown with one sentence per line.
A report names no local path and no private repository or configuration: it says what a thing is instead.

## Pushing

Changes land through pull requests against `master`, as `.agents/skills/git-workflow-push-mode.preferences.md` says.

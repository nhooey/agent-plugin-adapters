# agent-plugin-adapters

A coding-agent plugin written once, against a harness-agnostic API, with an adapter per harness: Claude Code, Antigravity CLI and OpenCode.
Each adapter degrades a feature by what its harness can do, such as a companion multi-line status command where a harness has no in-process mod API, rather than cutting the plugin down to the features every harness shares.
See `README.md`.

## Layout

- `src/`: the pure TypeScript plugin SDK (`definePlugin`, capability matrix and fallback resolution, deterministic bundle builder, and `cli.ts`).
- `adapters/<harness>/`: per-harness target adapters (`src/` and optional `runtime/`).
  Every branch on an empirical harness behaviour carries a `// claim: <id>` comment checked against passing `results.json` records.
- `tests/`: consolidated unit suites (`tests/unit/`), per-harness claims (`tests/claims/<harness>/<category>/<slug>/{claim.toml,results.json,fixtures/}`), and probe fixtures (`tests/fixtures/<harness>/`).
- `scripts/`: repo-internal build and workspace shell scripts wired from `flake.nix` and `dev/flake-module.nix`.
- `examples/agentree-statusline/`: the `agentree-statusline` plugin declared once against `src/` and emitted for `claude-code` and `antigravity-cli`.
- `docs/reports/`: dated research and audits, one Markdown file each, named `<YYYY-MM-DD>-<slug>.md`, with `state: current` or `state: superseded` and `as-of:` in their frontmatter.
  A newer finding is a new report that supersedes the old one, never an edit to it.
- `plans/`: the declarative plan graph (`software-design-declarative-plan-graph`), domain-first directories of Markdown nodes with YAML frontmatter and inline `## Observed state`, `## Desired state`, and `## Transition` sections.
  A node links to the report that justifies it.
- `.agents/skills.yaml`: declares this repository's skill family (`claude-code-tools`), reconciled into `.agents/skills/` from the Home Manager `agent-skills-nixpkgs` catalog via `direnv`.
- `.agents/skills/*.preferences.md`: the project's preferences for the skills of the same name, committed; the skills beside them are reconciled links into the Nix store, ignored by git.

## Build and check

Enter the dev shell with `nix develop` (or direnv); it links `node_modules` from the Nix store, and `direnv` reconciles `.agents/skills.yaml` into `.agents/skills/`.
Then:

- `fmt`: `nix fmt`, treefmt with nixfmt.
- `check`: `nix flake check`, formatting, strict `tsc --noEmit`, and `node --test` suites included.
- `plugin-build`: emit per-harness plugin bundles (`plugin-build build examples/agentree-statusline/plugin.ts --out dist`).
- `plans check` and `plans status`, from `software-design-declarative-plan-graph`, after every change to `plans/`.

`menu` lists the dev shell's other commands.

## Writing

Reports and plans are Markdown with one sentence per line.
A report names no local path and no private repository or configuration: it says what a thing is instead.

## Pushing

Changes land through pull requests against `master`, as `.agents/skills/git-workflow-push-mode.preferences.md` says.

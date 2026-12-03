# agent-plugin-adapters

A coding-agent plugin written once, against a harness-agnostic API, with adapters for Claude Code, Antigravity CLI and OpenCode.

Each harness offers a different set of extension points: hooks, tools, skills, status lines, panes, subagents.
An adapter maps the plugin's features onto its harness and degrades each one by what that harness has proven it can do, rather than limiting every harness to the features they all share.

The repository holds the two-target TypeScript SDK (`sdk/`), the Claude Code and Antigravity CLI adapters (`harnesses/`), empirically proven Antigravity CLI runtime claims (`harnesses/antigravity-cli/claims/`), the `agentree-statusline` dual-target plugin definition (`examples/agentree-statusline/`), research reports (`agents/reports/`), and the plan graph ([`agents/plans/`](agents/plans/README.md)).

## Development

`nix develop` enters the dev shell, links `node_modules` from the Nix store, and installs the project's agent skills.
`nix fmt` formats the repository and `nix flake check` runs formatting, strict TypeScript type-checking, and all SDK, adapter, claim-citation, and plugin-bundle tests.
`nix build .#agentree-statusline-bundles` emits deterministic `claude-code` and `antigravity-cli` plugin directories.

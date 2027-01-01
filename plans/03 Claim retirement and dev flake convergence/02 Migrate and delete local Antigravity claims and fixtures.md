---
state: proposed
needs:
  - 01 Declarative plugin specs and seam cleanup/goal
  - agent-harness-specs-citena-cutover-gate
touches:
  - flake.lock
  - src/capabilities.ts
  - src/types.ts
  - adapters/antigravity-cli/src/index.ts
  - adapters/antigravity-cli/src/protocol.mts
  - tests/claims/
  - tests/fixtures/
  - tests/unit/fixtures/
  - tests/unit/adapters/antigravity-cli.test.ts
  - tests/unit/sdk.test.ts
  - AGENTS.md
  - README.md
observed-commit: 78ecbd4
---

# Migrate and delete local Antigravity claims and fixtures

## Observed state

Five Antigravity CLI runtime claims remain tracked locally in `tests/claims/antigravity-cli/` alongside probe scripts in `tests/fixtures/antigravity-cli/`, and `src/capabilities.ts` retains hardcoded `ANTIGRAVITY_CLAIMS`, `CLAUDE_CLAIMS`, and `TARGET_CAPABILITY_CLAIMS` lookup tables plus a `// claim:` regex check in `tests/unit/adapters/antigravity-cli.test.ts`.

## Desired state

- Every empirical finding from the five local Antigravity claims (`statusline/stdin-and-multiline-stdout`, `hooks/pre-tool-use-invoke-subagent-overwrite`, `hooks/pre-invocation-system-message-and-user-markdown`, `transcripts/subagent-uri-and-token-steps`, `plugins/validate-strict-and-plugin-env`) is verified present in `nhooey/agent-harness-specs` and pinned in `flake.lock`.
- `tests/claims/` and `tests/fixtures/` are deleted, and pure protocol payload fixtures needed by unit tests live in standalone files under `tests/unit/fixtures/`.
- `src/capabilities.ts` populates capability provenance directly from `agent-harness-specs` `citations[].source_id` entries rather than hardcoded `ANTIGRAVITY_CLAIMS` / `CLAUDE_CLAIMS` maps.

### Check

- `tests/claims/` and `tests/fixtures/` no longer exist in git, and zero `// claim:` regex scans remain in `tests/unit/adapters/antigravity-cli.test.ts`.
- `nix flake check` passes all unit, protocol, and registry parity tests against the bumped `agent-harness-specs` pin.

## Transition

1. Audit all five Antigravity claims against `nhooey/agent-harness-specs` `dist/registry.json`, upstreaming any missing empirical details or probe notes into `nhooey/agent-harness-specs` first and bumping `flake.lock`.
2. Move the minimal JSON/JSONL protocol payload fixtures used by unit tests into `tests/unit/fixtures/` and delete `tests/claims/` and `tests/fixtures/` with `git rm`.
3. Replace `ANTIGRAVITY_CLAIMS`, `CLAUDE_CLAIMS`, and `TARGET_CAPABILITY_CLAIMS` in `src/capabilities.ts` with citation IDs read from `src/registry.ts`, and update `tests/unit/` plus `AGENTS.md` and `README.md`.

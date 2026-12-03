---
title: Five Antigravity CLI statusline, hook, transcript, and validation claims are proven
state: implemented
kind: implementation
part-of: agentree-statusline-runs-on-antigravity
touches: [harnesses/antigravity-cli/claims/, harnesses/antigravity-cli/fixtures/probe-plugin/, agents/reports/2026-12-03-antigravity-statusline-claims-and-slice.md]
implemented-by: "branch antigravity-statusline-vertical-slice"
---

# Five Antigravity CLI statusline, hook, transcript, and validation claims are proven

Rests on [the Antigravity statusline claims report](../../../reports/2026-12-03-antigravity-statusline-claims-and-slice.md).

- Each of the five claims (`statusline/stdin-and-multiline-stdout`, `hooks/pre-tool-use-invoke-subagent-overwrite`, `hooks/pre-invocation-system-message-and-user-markdown`, `transcripts/subagent-uri-and-token-steps`, and `plugins/validate-strict-and-plugin-env`) has a `claim.toml`, a `results.json` for `agy` 1.5.22, and a sanitized payload fixture.
- `harnesses/antigravity-cli/fixtures/probe-plugin` passes `agy plugin validate --strict --json`.
- No committed fixture or report contains a local home-directory path or account email.

Check: `agy plugin validate harnesses/antigravity-cli/fixtures/probe-plugin --strict --json` exits 0 and all five claim folders hold `claim.toml`, `results.json`, and `fixtures/`.

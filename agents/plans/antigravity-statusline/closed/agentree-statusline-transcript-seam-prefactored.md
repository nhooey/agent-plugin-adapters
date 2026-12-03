---
title: agentree-statusline prefactors model badges and pricing for multi-provider figures
state: implemented
kind: implementation
part-of: agentree-statusline-runs-on-antigravity
touches: [nhooey/agentree-statusline:plugin/src/transcript_math.ts, nhooey/agentree-statusline:plugin/src/claude_records.ts, nhooey/agentree-statusline:plugin/src/spec.ts, nhooey/agentree-statusline:plugin/src/cells.ts]
implemented-by: "nhooey/agentree-statusline#191"
---

# agentree-statusline prefactors model badges and pricing for multi-provider figures

Rests on [the Antigravity statusline claims report](../../../reports/2026-12-03-antigravity-statusline-claims-and-slice.md).

- `modelLabel` and `modelSpec` in `plugin/src/cells.ts` derive compact two-column badges for Gemini and Orchestrator model families alongside Opus, Sonnet, Haiku, Fable, and Mythos without changing any existing Claude model output.
- Shared transcript-math helpers (`etaFinish`, `tsEpoch`, `squash`, token weighting, and per-model pricing lookup) sit behind clean exports so a non-Claude transcript reader builds `FiguresDoc` and `TreeAgents` without duplicating `claude_records.ts`.
- Behaviour on every existing Claude fixture and test suite stays byte-for-byte unchanged, as `design-hygiene-refactoring-and-prefactoring` requires.

Check: `nix flake check` and `node --test 'test/*.test.ts'` in `nhooey/agentree-statusline` pass with zero fixture changes.

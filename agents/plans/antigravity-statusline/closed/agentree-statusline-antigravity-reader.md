---
title: agentree-statusline folds Antigravity transcripts, quota buckets, and subagent trees
state: implemented
kind: implementation
part-of: agentree-statusline-runs-on-antigravity
needs: [antigravity-statusline-claims-proven, agentree-statusline-transcript-seam-prefactored]
touches: [nhooey/agentree-statusline:plugin/src/antigravity_records.ts, nhooey/agentree-statusline:plugin/src/antigravity.ts, nhooey/agentree-statusline:plugin/tools/antigravity-statusline.ts, nhooey/agentree-statusline:plugin/test/antigravity.test.ts]
implemented-by: "nhooey/agentree-statusline#191"
---

# agentree-statusline folds Antigravity transcripts, quota buckets, and subagent trees

Rests on [the Antigravity statusline claims report](../../../reports/2026-12-03-antigravity-statusline-claims-and-slice.md).

- `antigravity_records.ts` parses Antigravity `statusLine` JSON payloads (normalizing `.gemini/antigravity/brain` to `.gemini/antigravity-cli/brain` when needed), `quota` / `agy usage --json` windows (`gemini-5h`, `gemini-weekly`), and `transcript.jsonl` steps (`USER_INPUT`, `PLANNER_RESPONSE`, `GENERIC`, `SYSTEM_MESSAGE`).
- Child subagent conversations discovered from `invoke_subagent` `GENERIC` results (`conversationId` and `logAbsoluteUri`) fold into `TreeAgents` with live phase, thinking/tool/waiting gauges, diffs from `(+N/-M lines)` tool summaries, and `⛳ ETA` countdowns.
- `antigravity.ts` and `antigravity-statusline.ts` render the multi-row ANSI band at `terminal_width` from `stdin` or `--transcript` for on-demand skill invocation.

Check: `node --test 'test/*.test.ts'` in `nhooey/agentree-statusline` passes unit and golden tests over the sanitized Antigravity fixtures.

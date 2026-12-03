---
name: agentree
description: Print an on-demand ANSI snapshot of the current Antigravity conversation tree, subagents, token usage, cost, quota, and ETAs when a persistent statusLine command is not configured.
---

# Agentree snapshot

Run this skill when the user asks to inspect the session tree, token usage, quota, or subagent ETAs on demand.

1. Locate this plugin's `bin/agentree-statusline` executable relative to this skill directory (`../../bin/agentree-statusline`).
2. Run `../../bin/agentree-statusline --transcript <transcript-path> --width 120` against the current conversation's `transcript.jsonl` path from `<conversation_transcript>`.
3. Show the rendered tree output to the user verbatim inside a code fence, and note that setting `statusLine.command` in `settings.json` to that `bin/agentree-statusline` path keeps the multi-row status panel live at the bottom of the terminal.

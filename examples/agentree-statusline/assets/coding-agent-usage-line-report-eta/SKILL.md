---
name: coding-agent-usage-line-report-eta
description: Report a running ETA while working on any task expected to take more than about a minute, as the main agent or as a subagent. Use it at the start of such a task. agentree-statusline reads the report from the transcript and draws it on the agent's row in the agent panel, and on the status line, as a countdown and a progress bar.
---

# Report an ETA

Say how long your task has left by writing this line on its own, outside any code block or quote, with a number and a unit (`s`, `m` or `h`) in place of `<n><s|m|h>`:

    ⛳ skills/coding-agent-usage-line-report-eta: ETA <n><s|m|h>

- The number is the wall-clock time left on your whole task, not the total.
- Write it once you have a plan, again after each milestone, and whenever your estimate changes by a quarter or more.
- Write one last line with `ETA 0s` when you finish.
- Write `ETA ∞` while waiting on anything with no time estimate, but not on subagents.
- Never write the line for any other reason.

## When told to `recurse`

1. Send each running subagent a message instructing it to load `coding-agent-usage-line-report-eta` with `recurse`, write its ETA line in its own reply, and send back the same number.
2. Wait up to 5 minutes for every reply, falling back to the last reported ETA or your own estimate for any subagent that has not answered.
3. Compute `max(your parallel work, each subagent's ETA) + your work after they finish`, or `∞` if any path is `∞`.
4. Write that aggregate as your own ETA line, and send it to your parent agent if you have one.

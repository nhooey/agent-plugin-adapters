---
state: proposed
---

# Agent harness specs Citena cutover gate

## Desired state

- `nhooey/agent-harness-specs` has completed its lockstep migration onto `nhooey/citena`'s final W3C Web Annotation (`CssSelector`, `TextQuoteSelector`, `RangeSelector`), Robust Links (`version_url`, `version_date`), and `cited | original | uncited` schema.
- `flake.lock` in `nhooey/agent-plugin-adapters` can bump `agent-harness-specs` cleanly to the post-cutover revision with `dist/registry.json` verified offline.

### Check

- `nhooey/agent-harness-specs` passes `nix flake check` on `master` against the updated `citena` schemas with zero legacy schema fields.
- Explicit sign-off confirms downstream claim additions to `nhooey/agent-harness-specs` target the final schema without follow-up rewrites.

# Decisions — Four-harness adapters and Nix builder API

## Reuse and dependency verification

| Sub-capability | Tier | Pinned library / tool | Verified public API entry point |
| --- | --- | --- | --- |
| Codex `PreToolUse` wire schema, gaps (`no_ask_decision`), and packaging | 2 | `nhooey/agent-harness-specs` (`flake.lock`) | `harnesses.codex.lifecycle.events["tool.before_execute"]`, `harnesses.codex.plugins.packaging` |
| OpenCode V2 plugin module contract (`execute.before`, `package.json`) | 2 | `nhooey/agent-harness-specs` (`flake.lock`) | `harnesses.opencode.lifecycle.events["tool.before_execute"]`, `harnesses.opencode.plugins.packaging` |
| Subprocess execution inside generated OpenCode shim | 1 | Node / Bun standard library (`node:child_process`) | `execFile` / `spawn` over stdin/stdout JSON |
| Pure Nix derivation assembly without IFD | 1 | `nixpkgs` (`pkgs.runCommand`, `lib.fileset`) | `pkgs.runCommand`, `flake.lib.mkPluginBundles` |

## Fail-closed `ask` and `force_ask` lowering on Codex

- **Decision:** Lower `GuardAnswer` variants `ask` and `force_ask` to `hookSpecificOutput.permissionDecision: "deny"` (preserving the reason string and noting interactive approval is unavailable on Codex) whenever a guard runs on `codex`.
- **Drivers:** `nhooey/agent-harness-specs` verifies gap `no_ask_decision` on `codex`: emitting `permissionDecision: "ask"` fails the hook run and lets the guarded tool execute unfiltered. Fail-closed lowering preserves safety for `command-guard` and policy hooks.

### Alternatives Considered

- **Emit `permissionDecision: "ask"` and hope future Codex versions adopt it:** Rejected because live Codex probes fail open on `"ask"`, violating fail-closed guard semantics.
- **Reject all plugins containing `ask` at build time on Codex:** Rejected because policy engines return `ask` dynamically at runtime for borderline commands while allowing safe commands and denying dangerous ones; lowering `ask` → `deny` lets the same policy binary protect Codex sessions safely.

## OpenCode V2 ESM adapter with subprocess-forwarding shim

- **Decision:** Emit a minimal OpenCode V2 `package.json` plus ESM `index.mjs` exporting `{ id, setup(ctx) }` over `ctx.tool.hook("execute.before")`, supporting both native in-process ESM handlers and a generated shim that spawns a declared executable binary over stdin/stdout JSON and maps its canonical `GuardAnswer` (`deny` → throw `Tool.Error`, `rewrite` → mutate `event.input`, `ask`/`force_ask` → `ctx.permission.assert`).
- **Drivers:** OpenCode plugins execute strictly in-process (`wire_protocol.transport: "in_process"`), whereas deterministic policy tools (Rust/Go/Clojure binaries) communicate via stdin/stdout JSON. Providing a thin generated shim lets language-agnostic guards work across all four harnesses from one `plugin.yaml`.

### Alternatives Considered

- **Require every plugin author to write a bespoke TypeScript OpenCode plugin by hand:** Rejected because it defeats the single-declaration cross-harness goal for CLI-backed guards and hooks.
- **Target OpenCode V1 `tool.execute.before`:** Rejected because `agent-harness-specs` verifies V2 `ctx.tool.hook("execute.before")` on `opencode 2.5.1+`.

## `flake.lib.mkPluginBundles` boundary vs `agent-plugins-nix`

- **Decision:** Export `flake.lib.mkPluginBundles { pkgs, src, targets ? ..., extraEnv ? ... }` returning an attrset of per-harness bundle derivations (plus a combined `all` derivation) without touching host config paths, Home Manager options, or `AGENT_HOOK_MODES`.
- **Drivers:** Keeps a cycle-free leaf boundary between bundle compilation (`agent-plugin-adapters`) and host installation (`agent-plugins-nix`), matching the separation principle used across the Nix library flakes.

### Alternatives Considered

- **Merge bundle compilation into `agent-plugins-nix`:** Rejected because `agent-plugins-nix` is pure Nix with no Node 26 / TypeScript build toolchain, and keeping compilation isolated prevents pulling Node into unrelated pure-Nix plugin flakes.

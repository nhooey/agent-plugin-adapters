# Decisions — Clojure in-process plugins and live REPL dev loop

## Reuse and dependency verification

| Sub-capability | Tier | Pinned library / tool | Verified public API entry point |
| --- | --- | --- | --- |
| Clojure-with-persistent-data to ESM + `#jsx` compilation | 4 | `cherry-cljs` (`~0.6.x`, npm) | `cherry compile`, `compileString` (JS API), `#jsx` reader tag |
| Minimal-runtime Clojure-syntax to ESM + `#jsx` compilation | 4 | `squint-cljs` (npm) | `squint compile`, `import { compileString } from "squint-cljs"`, `#jsx` |
| Single-file ESM bundling for zero-`node_modules` Nix plugins | 4 | `nixpkgs#esbuild` (`0.27.2`) | `esbuild --bundle --format=esm --platform=node` |
| Subprocess `.cljc` execution and local dev nREPL | 1 | `nixpkgs#babashka` (already in dev shell) | `bb`, `bb nrepl-server` |
| Optional in-process Node ClojureScript nREPL | 4 | `nbb` (npm, borkdude) | `nbb nrepl-server` |

## Cherry versus Squint for in-process surfaces

- **Status:** Open (blocks `add-hermetic-cherry-and-squint-nix-module-builders`).
- **Recommended default:** Provide both `mkCherryModule` (for `.cljc` shared-core plugins that rely on persistent Clojure maps, vectors, and keywords) and `mkSquintModule` (for thin JS/JSX UI mods or OpenCode shims where near-zero runtime overhead and direct JS object interop matter most).
- **Drivers:** Cherry preserves `clojure.core` immutable semantics so the same `.cljc` file runs identically in Babashka/JVM Clojure and in ESM, whereas Squint compiles directly to native JS arrays and objects with near-zero bundle overhead and direct mutation of OpenCode event objects.

### Alternatives Considered

- **Standardize on full ClojureScript (`shadow-cljs` + Google Closure Compiler):** Rejected because JVM + Closure compilation adds heavy Nix build machinery and large cold-start footprints for small harness plugins.
- **Pick only Squint:** Rejected because JS object/array mutability breaks clean `.cljc` sharing with Babashka and JVM Clojure codebases.

## Opt-in dev REPL architecture: external Unix-socket bridge plus atom hot-swap

- **Decision:** Keep production Nix bundles 100% static with zero sockets or embedded compilers; provide an opt-in dev shim that (a) forwards subprocess/OpenCode hook JSON over a local Unix socket to a standard Babashka/Clojure nREPL process, and (b) supports an atom-watched render/handler wrapper for live React/Ink UI tweaking inside `claude-code` mods.
- **Drivers:** Forwarding hook events to an external Babashka/Clojure REPL avoids embedding a compiler inside Bun/Node and works seamlessly with existing editor nREPL workflows, while atom indirection handles the one case that must execute inside the harness process (live React/Ink rendering).

### Alternatives Considered

- **Always bundle an embedded nREPL server in emitted plugins:** Rejected because shipped plugins must stay sandbox-safe, minimal, and open no listening sockets by default.
- **Restart the agent session after every edit:** Rejected because slow session restarts break tight interactive feedback loops when iterating on hooks and status-line layouts.

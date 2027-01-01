import assert from "node:assert/strict";
import path from "node:path";
import { describe, it } from "node:test";
import {
  claudeCodeAdapter,
  claudeCodeProtocol,
} from "../../../adapters/claude-code/src/index.ts";
import {
  buildTargetBundle,
  definePlugin,
  guard,
} from "../../../src/index.ts";

const REPO_ROOT = path.resolve(import.meta.dirname, "..", "..", "..");

describe("Claude Code HookProtocol", () => {
  it("decodes Agent PreToolUse and merges rewrite patches without losing fields", () => {
    const raw = {
      hook_event_name: "PreToolUse",
      tool_name: "Agent",
      tool_input: {
        prompt: "Inspect repo",
        description: "Repo Inspector",
        subagent_type: "Explore",
        run_in_background: true,
      },
    };
    const decoded = claudeCodeProtocol.decodePreTool(raw);
    if (!decoded.ok || decoded.value.operation !== "subagent") {
      throw new Error(decoded.ok ? "Expected subagent" : decoded.error);
    }
    assert.equal(decoded.value.input.prompt, "Inspect repo");
    assert.equal(decoded.value.input.description, "Repo Inspector");
    assert.equal(decoded.value.input.agentType, "Explore");

    const encoded = claudeCodeProtocol.encodePreTool(decoded.value, {
      decision: "rewrite",
      patch: { prompt: "Inspect repo\n\nETA line" },
    });
    assert.deepEqual(encoded, {
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "allow",
        updatedInput: {
          prompt: "Inspect repo\n\nETA line",
          description: "Repo Inspector",
          subagent_type: "Explore",
          run_in_background: true,
        },
      },
    });
  });

  it("encodes all six GuardAnswer variants over Bash shell guards", () => {
    const decoded = claudeCodeProtocol.decodePreTool({
      hook_event_name: "PreToolUse",
      tool_name: "Bash",
      tool_input: { command: "rm -rf /tmp/demo" },
    });
    if (!decoded.ok || decoded.value.operation !== "shell") {
      throw new Error(decoded.ok ? "Expected shell" : decoded.error);
    }

    assert.deepEqual(
      claudeCodeProtocol.encodePreTool(decoded.value, { decision: "allow" }),
      {},
    );
    assert.deepEqual(
      claudeCodeProtocol.encodePreTool(decoded.value, {
        decision: "deny",
        reason: "blocked",
      }),
      {
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          permissionDecision: "deny",
          permissionDecisionReason: "blocked",
        },
      },
    );
    assert.deepEqual(
      claudeCodeProtocol.encodePreTool(decoded.value, {
        decision: "ask",
        reason: "confirm",
      }),
      {
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          permissionDecision: "ask",
          permissionDecisionReason: "confirm",
        },
      },
    );
    assert.deepEqual(
      claudeCodeProtocol.encodePreTool(decoded.value, {
        decision: "force_ask",
        reason: "must confirm",
      }),
      {
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          permissionDecision: "ask",
          permissionDecisionReason: "must confirm",
        },
      },
    );
    assert.deepEqual(
      claudeCodeProtocol.encodePreTool(decoded.value, {
        decision: "remind",
        message: "remember checks",
      }),
      {
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          additionalContext: "remember checks",
        },
      },
    );
  });

  it("encodes UserPromptSubmit additionalContext", () => {
    const decoded = claudeCodeProtocol.decodePrompt(
      {
        session_id: "sess-1",
        prompt: "Hello",
        cwd: "/workspace/project",
      },
      0,
    );
    assert.equal(decoded.ok, true);
    const encoded = claudeCodeProtocol.encodePrompt({
      kind: "addContext",
      text: "Report ETA",
    });
    assert.deepEqual(encoded, {
      hookSpecificOutput: {
        hookEventName: "UserPromptSubmit",
        additionalContext: "Report ETA",
      },
    });
  });

  it("emits non-Node executable shell guard hooks with zero node references", () => {
    const fixtureScript = path.join(
      REPO_ROOT,
      "tests",
      "unit",
      "fixtures",
      "deny-guard.sh",
    );
    const spec = definePlugin({
      name: "sh-guard-demo",
      version: "0.1.0",
      description: "POSIX shell guard",
      features: [
        guard({
          id: "shell-guard",
          operation: "shell",
          action: {
            kind: "exec",
            executable: {
              command: "./bin/deny-guard.sh",
              timeoutSeconds: 5,
              assets: [
                {
                  relativePath: "bin/deny-guard.sh",
                  sourcePath: fixtureScript,
                  executable: true,
                },
              ],
            },
          },
          capability: {
            requires: ["tool.before.deny"],
          },
        }),
      ],
    });

    const built = buildTargetBundle(spec, claudeCodeAdapter, {
      nodeBin: "/should/not/appear/node",
    });
    if (!built.ok) {
      throw new Error(built.error.message);
    }
    const hooksFile = built.value.files.find(
      (file) => file.relativePath === "hooks/hooks.json",
    );
    assert.ok(hooksFile !== undefined && hooksFile.kind === "text");
    if (hooksFile !== undefined && hooksFile.kind === "text") {
      assert.equal(hooksFile.content.includes("node"), false);
      const parsed = JSON.parse(hooksFile.content) as {
        readonly hooks: {
          readonly PreToolUse: ReadonlyArray<{
            readonly matcher: string;
            readonly hooks: ReadonlyArray<{ readonly command: string }>;
          }>;
        };
      };
      assert.equal(parsed.hooks.PreToolUse[0]?.matcher, "Bash|PowerShell");
      assert.equal(
        parsed.hooks.PreToolUse[0]?.hooks[0]?.command,
        "./bin/deny-guard.sh",
      );
    }
  });
});

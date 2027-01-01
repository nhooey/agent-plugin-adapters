import assert from "node:assert/strict";
import path from "node:path";
import { describe, it } from "node:test";
import {
  codexAdapter,
  codexProtocol,
  codexToolConfigFromSpec,
  createCodexProtocol,
} from "../../../adapters/codex/src/index.ts";
import {
  buildTargetBundle,
  DEFAULT_CAPABILITY_MATRIX,
  extractHarnessHookPluginSpec,
  loadDefaultHarnessRegistryOrThrow,
  loadPluginYaml,
} from "../../../src/index.ts";

const REPO_ROOT = path.resolve(import.meta.dirname, "..", "..", "..");

describe("Codex HookProtocol and fail-closed ask-to-deny lowering", () => {
  it("decodes Bash, exec_command, apply_patch, and spawn_agent PreToolUse payloads", () => {
    const registry = loadDefaultHarnessRegistryOrThrow();
    const spec = extractHarnessHookPluginSpec(registry, "codex");
    if (!spec.ok) {
      throw new Error(spec.error);
    }
    const proto = createCodexProtocol(codexToolConfigFromSpec(spec.value));

    const bashDecoded = proto.decodePreTool({
      tool_name: "Bash",
      tool_input: { command: "git status" },
    });
    if (!bashDecoded.ok) {
      throw new Error(bashDecoded.error);
    }
    assert.equal(bashDecoded.value.operation, "shell");
    if (bashDecoded.value.operation === "shell") {
      assert.equal(bashDecoded.value.input.command, "git status");
    }

    const execDecoded = proto.decodePreTool({
      tool_name: "exec_command",
      tool_input: { cmd: "ls -la" },
    });
    if (!execDecoded.ok) {
      throw new Error(execDecoded.error);
    }
    assert.equal(execDecoded.value.operation, "shell");
    if (execDecoded.value.operation === "shell") {
      assert.equal(execDecoded.value.input.command, "ls -la");
    }

    const patchDecoded = proto.decodePreTool({
      tool_name: "apply_patch",
      tool_input: { command: "*** Begin Patch" },
    });
    if (!patchDecoded.ok) {
      throw new Error(patchDecoded.error);
    }
    assert.equal(patchDecoded.value.operation, "edit");

    const subagentDecoded = proto.decodePreTool({
      tool_name: "spawn_agent",
      tool_input: {
        message: "inspect repo",
        agent_type: "explorer",
        task_name: "Repo scan",
      },
    });
    if (!subagentDecoded.ok) {
      throw new Error(subagentDecoded.error);
    }
    assert.equal(subagentDecoded.value.operation, "subagent");
    if (subagentDecoded.value.operation === "subagent") {
      assert.equal(subagentDecoded.value.input.prompt, "inspect repo");
      assert.equal(subagentDecoded.value.input.agentType, "explorer");
      assert.equal(subagentDecoded.value.input.description, "Repo scan");
    }
  });

  it("lowers ask and force_ask fail-closed to deny and encodes deny, remind, and rewrite", () => {
    const bashDecoded = codexProtocol.decodePreTool({
      tool_name: "Bash",
      tool_input: { command: "rm -rf /tmp/demo" },
    });
    if (!bashDecoded.ok) {
      throw new Error(bashDecoded.error);
    }

    assert.deepEqual(
      codexProtocol.encodePreTool(bashDecoded.value, { decision: "allow" }),
      {},
    );

    assert.deepEqual(
      codexProtocol.encodePreTool(bashDecoded.value, {
        decision: "deny",
        reason: "destructive command",
      }),
      {
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          permissionDecision: "deny",
          permissionDecisionReason: "destructive command",
        },
      },
    );

    const askEncoded = codexProtocol.encodePreTool(bashDecoded.value, {
      decision: "ask",
      reason: "confirm deletion",
    }) as {
      readonly hookSpecificOutput: {
        readonly hookEventName: string;
        readonly permissionDecision: string;
        readonly permissionDecisionReason: string;
      };
    };
    assert.equal(askEncoded.hookSpecificOutput.hookEventName, "PreToolUse");
    assert.equal(askEncoded.hookSpecificOutput.permissionDecision, "deny");
    assert.ok(
      askEncoded.hookSpecificOutput.permissionDecisionReason.includes(
        "confirm deletion",
      ),
    );
    assert.ok(
      askEncoded.hookSpecificOutput.permissionDecisionReason.includes(
        "no_ask_decision",
      ),
    );

    const forceAskEncoded = codexProtocol.encodePreTool(bashDecoded.value, {
      decision: "force_ask",
      reason: "force confirm",
    }) as {
      readonly hookSpecificOutput: {
        readonly permissionDecision: string;
        readonly permissionDecisionReason: string;
      };
    };
    assert.equal(forceAskEncoded.hookSpecificOutput.permissionDecision, "deny");
    assert.ok(
      forceAskEncoded.hookSpecificOutput.permissionDecisionReason.includes(
        "force confirm",
      ),
    );

    assert.deepEqual(
      codexProtocol.encodePreTool(bashDecoded.value, {
        decision: "remind",
        message: "prefer trash over rm",
      }),
      {
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          additionalContext: "prefer trash over rm",
        },
      },
    );

    assert.deepEqual(
      codexProtocol.encodePreTool(bashDecoded.value, {
        decision: "rewrite",
        patch: { command: "trash /tmp/demo" },
      }),
      {
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          permissionDecision: "allow",
          updatedInput: { command: "trash /tmp/demo" },
        },
      },
    );
  });

  it("derives tool.before.ask as false from agent-harness-specs and emits Agent Plugins 1.0.0 bundles", () => {
    assert.equal(DEFAULT_CAPABILITY_MATRIX.codex["tool.before.deny"].supported, true);
    assert.equal(DEFAULT_CAPABILITY_MATRIX.codex["tool.before.ask"].supported, false);
    assert.equal(DEFAULT_CAPABILITY_MATRIX.codex["tool.before.rewrite"].supported, true);
    assert.equal(DEFAULT_CAPABILITY_MATRIX.codex["prompt.addContext"].supported, true);

    const loaded = loadPluginYaml(
      path.join(
        REPO_ROOT,
        "tests",
        "unit",
        "fixtures",
        "four-harness-guard",
        "plugin.yaml",
      ),
    );
    if (!loaded.ok) {
      throw new Error(loaded.error);
    }

    const built = buildTargetBundle(loaded.value, codexAdapter, {
      nodeBin: "node",
    });
    if (!built.ok) {
      throw new Error(built.error.message);
    }

    const manifest = built.value.files.find(
      (f) => f.relativePath === "plugin.json",
    );
    assert.ok(manifest !== undefined && manifest.kind === "text");
    if (manifest !== undefined && manifest.kind === "text") {
      const parsed = JSON.parse(manifest.content) as {
        readonly name: string;
        readonly hooks: string;
      };
      assert.equal(parsed.name, "four-harness-guard");
      assert.equal(parsed.hooks, "./hooks/hooks.json");
    }

    const hooksFile = built.value.files.find(
      (f) => f.relativePath === "hooks/hooks.json",
    );
    assert.ok(hooksFile !== undefined && hooksFile.kind === "text");
    if (hooksFile !== undefined && hooksFile.kind === "text") {
      const parsed = JSON.parse(hooksFile.content) as {
        readonly hooks: {
          readonly PreToolUse: ReadonlyArray<{
            readonly matcher: string;
            readonly hooks: ReadonlyArray<{ readonly command: string }>;
          }>;
        };
      };
      const entry = parsed.hooks.PreToolUse[0];
      assert.ok(entry !== undefined);
      assert.ok(entry.matcher.includes("Bash"));
      assert.ok(entry.matcher.includes("exec_command"));
      assert.equal(entry.hooks[0]?.command, "./scripts/guard.sh");
    }
  });
});

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  claudeCodeAdapter,
  decodeClaudePreTool,
  decodeClaudePrompt,
  encodeClaudePreToolSubagent,
  encodeClaudePrompt,
} from "../../../adapters/claude-code/src/index.ts";

describe("Claude Code wire protocol", () => {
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
    const decoded = decodeClaudePreTool(raw);
    assert.equal(decoded.ok, true);
    if (decoded.ok && decoded.value.operation === "subagent") {
      assert.equal(decoded.value.input.prompt, "Inspect repo");
      assert.equal(decoded.value.input.description, "Repo Inspector");
      assert.equal(decoded.value.input.agentType, "Explore");

      const encoded = encodeClaudePreToolSubagent(decoded.value.rawInput, {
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
    }
  });

  it("encodes UserPromptSubmit additionalContext", () => {
    const decoded = decodeClaudePrompt(
      {
        session_id: "sess-1",
        prompt: "Hello",
        cwd: "/workspace/project",
      },
      0,
    );
    assert.equal(decoded.ok, true);
    const encoded = encodeClaudePrompt({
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

  it("exposes target id claude-code", () => {
    assert.equal(claudeCodeAdapter.target, "claude-code");
  });
});

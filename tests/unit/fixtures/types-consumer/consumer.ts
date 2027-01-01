import type {
  AntigravityStatusLineInput,
  ClaudePreToolUseInput,
  CodexPreToolUseInput,
  OpenCodePluginModule,
} from "agent-plugin-adapters";
import type { AntigravityStatusLineInput as DirectHookType } from "agent-plugin-adapters/hook-types";
import type { AntigravityStatusLineInput as JsSpecifierHookType } from "agent-plugin-adapters/hook-types.js";
import statuslineStdinFixture from "./statusline-stdin.json" with {
  type: "json",
};

export const checkStatusLine = (
  input: AntigravityStatusLineInput,
): DirectHookType & JsSpecifierHookType => input;

export const validatedFixture: AntigravityStatusLineInput = checkStatusLine(
  statuslineStdinFixture satisfies AntigravityStatusLineInput,
);

export const rejectLegacyCamelCase: AntigravityStatusLineInput = {
  // @ts-expect-error Antigravity statusLine stdin uses snake_case conversation_id
  conversationId: "legacy-camel-case",
};

export const sampleClaude: ClaudePreToolUseInput = {
  session_id: "s1",
  cwd: "/workspace",
  hook_event_name: "PreToolUse",
  tool_name: "Bash",
  tool_input: { command: "echo hi" },
};

export const sampleCodex: CodexPreToolUseInput = {
  session_id: "s2",
  cwd: "/workspace",
  hook_event_name: "PreToolUse",
  tool_name: "Bash",
  tool_input: { command: "echo hi" },
};

export const sampleOpenCode: OpenCodePluginModule = {
  id: "demo",
  setup: () => undefined,
};

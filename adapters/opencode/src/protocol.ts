import {
  buildStandardToolConfig,
  decodePreToolEnvelope,
  type HookProtocol,
  isRecord,
  mapSubagentPatch,
  optionalString,
  type PreToolFieldMap,
  type StandardToolConfig,
  type SubagentPatchKeyMap,
} from "../../../src/protocol.ts";
import type { HarnessHookPluginSpec } from "../../../src/registry.ts";
import { err, ok } from "../../../src/types.ts";

export type OpenCodeToolConfig = StandardToolConfig;

export const DEFAULT_OPENCODE_TOOL_CONFIG: OpenCodeToolConfig = {
  toolOperations: {
    subagent: "subagent",
    shell: "shell",
    read: "read",
    edit: "edit",
    patch: "edit",
    write: "write",
    grep: "grep",
    glob: "glob",
    webfetch: "fetch",
    websearch: "websearch",
  },
  preToolEventName: 'ctx.tool.hook("execute.before")',
  promptEventName: 'ctx.session.hook("prompt")',
};

const OPENCODE_FIELD_MAP: PreToolFieldMap = {
  harnessLabel: "OpenCode",
  payloadLabel: "execute.before event",
  toolNameKey: "tool",
  inputKey: "input",
  shellCommandKeys: ["command"],
  subagentPromptKeys: ["prompt"],
  subagentDescriptionKeys: ["description"],
  subagentAgentTypeKeys: ["agent"],
  subagentModelKeys: ["model"],
};

const OPENCODE_SUBAGENT_PATCH_KEYS: SubagentPatchKeyMap = {
  prompt: "prompt",
  description: "description",
  agentType: "agent",
  model: "model",
};

export const openCodeToolConfigFromSpec = (
  spec: HarnessHookPluginSpec,
): OpenCodeToolConfig =>
  buildStandardToolConfig(spec, DEFAULT_OPENCODE_TOOL_CONFIG);

export const createOpenCodeProtocol = (
  config: OpenCodeToolConfig = DEFAULT_OPENCODE_TOOL_CONFIG,
): HookProtocol => ({
  target: "opencode",

  decodePreTool: (raw) =>
    decodePreToolEnvelope(raw, config.toolOperations, OPENCODE_FIELD_MAP),

  encodePreTool: (decoded, answer) => {
    switch (answer.decision) {
      case "allow":
        return { action: "allow" };
      case "deny":
        return {
          action: "throw",
          errorName: "Tool.Error",
          reason: answer.reason,
        };
      case "ask":
      case "force_ask":
        return {
          action: "permission.assert",
          permission: decoded.toolName,
          reason: answer.reason,
          force: answer.decision === "force_ask",
        };
      case "remind":
        return {
          action: "remind",
          message: answer.message,
        };
      case "rewrite": {
        const mapped =
          decoded.operation === "subagent"
            ? mapSubagentPatch(
                answer.patch as Readonly<Record<string, unknown>>,
                OPENCODE_SUBAGENT_PATCH_KEYS,
              )
            : (answer.patch as Readonly<Record<string, unknown>>);
        return {
          action: "mutate_input",
          input: {
            ...decoded.rawInput,
            ...mapped,
          },
          ...(answer.reason !== undefined ? { reason: answer.reason } : {}),
        };
      }
      default: {
        const exhaustive: never = answer;
        return exhaustive;
      }
    }
  },

  decodePrompt: (raw, invocationIndex = 0) => {
    if (!isRecord(raw)) {
      return err("OpenCode session prompt event must be an object");
    }
    const sessionId = optionalString(raw, "sessionID") ?? "unknown";
    const promptObj = isRecord(raw["prompt"]) ? raw["prompt"] : {};
    const userText = optionalString(promptObj, "text") ?? "";
    const cwd = optionalString(raw, "cwd") ?? "";
    return ok({
      conversationId: sessionId,
      rootConversationId: sessionId,
      invocationIndex,
      userText,
      cwd,
    });
  },

  encodePrompt: (answer) => {
    switch (answer.kind) {
      case "pass":
        return { action: "pass" };
      case "addContext":
        return {
          action: "inject_context",
          text: answer.text,
        };
      default: {
        const exhaustive: never = answer;
        return exhaustive;
      }
    }
  },
});

export const openCodeProtocol: HookProtocol = createOpenCodeProtocol();

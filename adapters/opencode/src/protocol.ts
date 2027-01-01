import {
  buildToolOperationLookup,
  type DecodedPreTool,
  type HookProtocol,
  isRecord,
  optionalString,
} from "../../../src/protocol.ts";
import type { HarnessHookPluginSpec } from "../../../src/registry.ts";
import {
  type CanonicalOperation,
  err,
  type GuardAnswer,
  ok,
  type PromptAnswer,
  type PromptEvent,
  type Result,
} from "../../../src/types.ts";

export type OpenCodeToolConfig = {
  readonly toolOperations: Readonly<Record<string, CanonicalOperation>>;
  readonly preToolEventName: string;
  readonly promptEventName: string;
};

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

export const openCodeToolConfigFromSpec = (
  spec: HarnessHookPluginSpec,
): OpenCodeToolConfig => ({
  toolOperations: buildToolOperationLookup(spec),
  preToolEventName:
    spec.events["tool.before_execute"]?.nativeName ??
    DEFAULT_OPENCODE_TOOL_CONFIG.preToolEventName,
  promptEventName:
    spec.events["prompt.before_submit"]?.nativeName ??
    DEFAULT_OPENCODE_TOOL_CONFIG.promptEventName,
});

const mapOpenCodePatch = (
  operation: CanonicalOperation,
  patch: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> => {
  if (operation === "subagent") {
    return {
      ...(patch["prompt"] !== undefined ? { prompt: patch["prompt"] } : {}),
      ...(patch["description"] !== undefined
        ? { description: patch["description"] }
        : {}),
      ...(patch["agentType"] !== undefined ? { agent: patch["agentType"] } : {}),
      ...(patch["model"] !== undefined ? { model: patch["model"] } : {}),
    };
  }
  return patch;
};

export const createOpenCodeProtocol = (
  config: OpenCodeToolConfig = DEFAULT_OPENCODE_TOOL_CONFIG,
): HookProtocol => ({
  target: "opencode",

  decodePreTool: (raw: unknown): Result<DecodedPreTool, string> => {
    if (!isRecord(raw)) {
      return err("OpenCode execute.before event must be an object");
    }
    const toolName = optionalString(raw, "tool");
    const rawInput = raw["input"];
    if (!isRecord(rawInput)) {
      return err("OpenCode execute.before event missing object input");
    }
    const operation =
      toolName !== undefined ? config.toolOperations[toolName] : undefined;
    if (operation === undefined || toolName === undefined) {
      return err(`Unsupported OpenCode tool '${toolName ?? "unknown"}'`);
    }

    if (operation === "shell") {
      const command = optionalString(rawInput, "command");
      if (command === undefined) {
        return err(`OpenCode ${toolName} input missing string command`);
      }
      return ok({
        operation: "shell",
        toolName,
        input: { command },
        rawInput,
      });
    }

    if (operation === "subagent") {
      const prompt = optionalString(rawInput, "prompt");
      if (prompt === undefined) {
        return err(`OpenCode ${toolName} input missing string prompt`);
      }
      const description = optionalString(rawInput, "description");
      const agentType = optionalString(rawInput, "agent");
      const model = optionalString(rawInput, "model");
      return ok({
        operation: "subagent",
        toolName,
        input: {
          prompt,
          ...(description !== undefined ? { description } : {}),
          ...(agentType !== undefined ? { agentType } : {}),
          ...(model !== undefined ? { model } : {}),
        },
        rawInput,
      });
    }

    return ok({
      operation,
      toolName,
      input: rawInput,
      rawInput,
    });
  },

  encodePreTool: (
    decoded: DecodedPreTool,
    answer: GuardAnswer,
  ): Readonly<Record<string, unknown>> => {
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
        const mapped = mapOpenCodePatch(
          decoded.operation,
          answer.patch as Readonly<Record<string, unknown>>,
        );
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

  decodePrompt: (
    raw: unknown,
    invocationIndex = 0,
  ): Result<PromptEvent, string> => {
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

  encodePrompt: (answer: PromptAnswer): Readonly<Record<string, unknown>> => {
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

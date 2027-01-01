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

export type ClaudeToolConfig = {
  readonly toolOperations: Readonly<Record<string, CanonicalOperation>>;
  readonly preToolEventName: string;
  readonly promptEventName: string;
};

export const CLAUDE_EXTRA_TOOL_ALIASES: Readonly<
  Partial<Record<CanonicalOperation, ReadonlyArray<string>>>
> = {
  subagent: ["Task"],
};

export const DEFAULT_CLAUDE_TOOL_CONFIG: ClaudeToolConfig = {
  toolOperations: {
    Agent: "subagent",
    Task: "subagent",
    Bash: "shell",
    PowerShell: "shell",
    Read: "read",
    Edit: "edit",
    Write: "write",
    Grep: "grep",
    Glob: "glob",
    WebFetch: "fetch",
    WebSearch: "websearch",
  },
  preToolEventName: "PreToolUse",
  promptEventName: "UserPromptSubmit",
};

export const claudeToolConfigFromSpec = (
  spec: HarnessHookPluginSpec,
): ClaudeToolConfig => ({
  toolOperations: buildToolOperationLookup(spec, CLAUDE_EXTRA_TOOL_ALIASES),
  preToolEventName:
    spec.events["tool.before_execute"]?.nativeName ??
    DEFAULT_CLAUDE_TOOL_CONFIG.preToolEventName,
  promptEventName:
    spec.events["prompt.before_submit"]?.nativeName ??
    DEFAULT_CLAUDE_TOOL_CONFIG.promptEventName,
});

const mapPatchForOperation = (
  operation: CanonicalOperation,
  patch: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> => {
  if (operation === "subagent") {
    return {
      ...(patch["prompt"] !== undefined ? { prompt: patch["prompt"] } : {}),
      ...(patch["description"] !== undefined
        ? { description: patch["description"] }
        : {}),
      ...(patch["agentType"] !== undefined
        ? { subagent_type: patch["agentType"] }
        : {}),
      ...(patch["model"] !== undefined ? { model: patch["model"] } : {}),
    };
  }
  return patch;
};

export const createClaudeCodeProtocol = (
  config: ClaudeToolConfig = DEFAULT_CLAUDE_TOOL_CONFIG,
): HookProtocol => ({
  target: "claude-code",

  decodePreTool: (raw: unknown): Result<DecodedPreTool, string> => {
    if (!isRecord(raw)) {
      return err("Claude PreToolUse payload must be an object");
    }
    const toolName = optionalString(raw, "tool_name");
    const rawInput = raw["tool_input"];
    if (!isRecord(rawInput)) {
      return err("Claude PreToolUse payload missing object tool_input");
    }
    const operation =
      toolName !== undefined ? config.toolOperations[toolName] : undefined;
    if (operation === undefined || toolName === undefined) {
      return err(`Unsupported Claude tool_name '${toolName ?? "unknown"}'`);
    }

    if (operation === "subagent") {
      const prompt = optionalString(rawInput, "prompt");
      if (prompt === undefined) {
        return err(`Claude ${toolName} tool_input missing string prompt`);
      }
      const description = optionalString(rawInput, "description");
      const agentType = optionalString(rawInput, "subagent_type");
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

    if (operation === "shell") {
      const command = optionalString(rawInput, "command");
      if (command === undefined) {
        return err(`Claude ${toolName} tool_input missing string command`);
      }
      return ok({
        operation: "shell",
        toolName,
        input: { command },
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
        return {};
      case "deny":
        return {
          hookSpecificOutput: {
            hookEventName: config.preToolEventName,
            permissionDecision: "deny",
            permissionDecisionReason: answer.reason,
          },
        };
      case "ask":
      case "force_ask":
        return {
          hookSpecificOutput: {
            hookEventName: config.preToolEventName,
            permissionDecision: "ask",
            permissionDecisionReason: answer.reason,
          },
        };
      case "remind":
        return {
          hookSpecificOutput: {
            hookEventName: config.preToolEventName,
            additionalContext: answer.message,
          },
        };
      case "rewrite": {
        const mapped = mapPatchForOperation(
          decoded.operation,
          answer.patch as Readonly<Record<string, unknown>>,
        );
        return {
          hookSpecificOutput: {
            hookEventName: config.preToolEventName,
            permissionDecision: "allow",
            updatedInput: {
              ...decoded.rawInput,
              ...mapped,
            },
            ...(answer.reason !== undefined
              ? { permissionDecisionReason: answer.reason }
              : {}),
          },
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
      return err("Claude UserPromptSubmit payload must be an object");
    }
    const sessionId = optionalString(raw, "session_id") ?? "unknown";
    const prompt = optionalString(raw, "prompt") ?? "";
    const cwd = optionalString(raw, "cwd") ?? "";
    return ok({
      conversationId: sessionId,
      rootConversationId: sessionId,
      invocationIndex,
      userText: prompt,
      cwd,
    });
  },

  encodePrompt: (answer: PromptAnswer): Readonly<Record<string, unknown>> => {
    switch (answer.kind) {
      case "pass":
        return {};
      case "addContext":
        return {
          hookSpecificOutput: {
            hookEventName: config.promptEventName,
            additionalContext: answer.text,
          },
        };
      default: {
        const exhaustive: never = answer;
        return exhaustive;
      }
    }
  },
});

export const claudeCodeProtocol: HookProtocol = createClaudeCodeProtocol();

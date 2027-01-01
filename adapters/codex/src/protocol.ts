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

export type CodexToolConfig = {
  readonly toolOperations: Readonly<Record<string, CanonicalOperation>>;
  readonly preToolEventName: string;
  readonly promptEventName: string;
  readonly askFallbackDecision: "deny" | "ask";
};

export const CODEX_EXTRA_TOOL_ALIASES: Readonly<
  Partial<Record<CanonicalOperation, ReadonlyArray<string>>>
> = {
  subagent: ["Agent"],
};

export const DEFAULT_CODEX_TOOL_CONFIG: CodexToolConfig = {
  toolOperations: {
    spawn_agent: "subagent",
    Agent: "subagent",
    send_input: "subagent",
    send_message: "subagent",
    exec_command: "shell",
    Bash: "shell",
    write_stdin: "shell",
    view_image: "read",
    apply_patch: "edit",
    Edit: "edit",
    Write: "write",
    web_search: "websearch",
    read_mcp_resource: "mcp",
  },
  preToolEventName: "PreToolUse",
  promptEventName: "UserPromptSubmit",
  askFallbackDecision: "deny",
};

export const codexToolConfigFromSpec = (
  spec: HarnessHookPluginSpec,
): CodexToolConfig => ({
  toolOperations: buildToolOperationLookup(spec, CODEX_EXTRA_TOOL_ALIASES),
  preToolEventName:
    spec.events["tool.before_execute"]?.nativeName ??
    DEFAULT_CODEX_TOOL_CONFIG.preToolEventName,
  promptEventName:
    spec.events["prompt.before_submit"]?.nativeName ??
    DEFAULT_CODEX_TOOL_CONFIG.promptEventName,
  askFallbackDecision:
    spec.executionModel.wireSchema?.askFallback === "ask" ? "ask" : "deny",
});

const mapCodexPatch = (
  decoded: DecodedPreTool,
  patch: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> => {
  if (decoded.operation === "shell") {
    const command = patch["command"];
    if (command === undefined) {
      return patch;
    }
    const usesCmdKey =
      decoded.toolName === "exec_command" &&
      "cmd" in decoded.rawInput &&
      !("command" in decoded.rawInput);
    return usesCmdKey ? { cmd: command } : { command };
  }
  if (decoded.operation === "subagent") {
    const usesMessageKey =
      decoded.toolName === "spawn_agent" || "message" in decoded.rawInput;
    return {
      ...(patch["prompt"] !== undefined
        ? usesMessageKey
          ? { message: patch["prompt"] }
          : { prompt: patch["prompt"] }
        : {}),
      ...(patch["description"] !== undefined
        ? usesMessageKey
          ? { task_name: patch["description"] }
          : { description: patch["description"] }
        : {}),
      ...(patch["agentType"] !== undefined
        ? { agent_type: patch["agentType"] }
        : {}),
      ...(patch["model"] !== undefined ? { model: patch["model"] } : {}),
    };
  }
  return patch;
};

export const createCodexProtocol = (
  config: CodexToolConfig = DEFAULT_CODEX_TOOL_CONFIG,
): HookProtocol => ({
  target: "codex",

  decodePreTool: (raw: unknown): Result<DecodedPreTool, string> => {
    if (!isRecord(raw)) {
      return err("Codex PreToolUse payload must be an object");
    }
    const toolName = optionalString(raw, "tool_name");
    const rawInput = raw["tool_input"];
    if (!isRecord(rawInput)) {
      return err("Codex PreToolUse payload missing object tool_input");
    }
    const operation =
      toolName !== undefined ? config.toolOperations[toolName] : undefined;
    if (operation === undefined || toolName === undefined) {
      return err(`Unsupported Codex tool_name '${toolName ?? "unknown"}'`);
    }

    if (operation === "shell") {
      const command =
        optionalString(rawInput, "command") ?? optionalString(rawInput, "cmd");
      if (command === undefined) {
        return err(
          `Codex ${toolName} tool_input missing string command or cmd`,
        );
      }
      return ok({
        operation: "shell",
        toolName,
        input: { command },
        rawInput,
      });
    }

    if (operation === "subagent") {
      const prompt =
        optionalString(rawInput, "message") ??
        optionalString(rawInput, "prompt");
      if (prompt === undefined) {
        return err(
          `Codex ${toolName} tool_input missing string message or prompt`,
        );
      }
      const description =
        optionalString(rawInput, "task_name") ??
        optionalString(rawInput, "description");
      const agentType = optionalString(rawInput, "agent_type");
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
        // Codex gap `no_ask_decision` (`wire_schema.ask_fallback: "deny"`):
        // emitting "ask" fails open, so lower fail-closed to the registry's
        // configured fallback decision while preserving the policy reason.
        return {
          hookSpecificOutput: {
            hookEventName: config.preToolEventName,
            permissionDecision: config.askFallbackDecision,
            permissionDecisionReason: `${answer.reason} (lowered from ${answer.decision} to ${config.askFallbackDecision}: Codex gap no_ask_decision)`,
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
        const mapped = mapCodexPatch(
          decoded,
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
      return err("Codex UserPromptSubmit payload must be an object");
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

export const codexProtocol: HookProtocol = createCodexProtocol();

import {
  err,
  type GuardAnswer,
  ok,
  type PromptAnswer,
  type PromptEvent,
  type Result,
  type ShellInput,
  type SubagentInput,
} from "../../../../sdk/src/index.ts";

const isRecord = (
  value: unknown,
): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const optionalString = (
  record: Readonly<Record<string, unknown>>,
  key: string,
): string | undefined => {
  const val = record[key];
  return typeof val === "string" ? val : undefined;
};

export type DecodedClaudePreTool =
  | {
      readonly operation: "subagent";
      readonly input: SubagentInput;
      readonly rawInput: Readonly<Record<string, unknown>>;
    }
  | {
      readonly operation: "shell";
      readonly input: ShellInput;
      readonly rawInput: Readonly<Record<string, unknown>>;
    };

export const decodeClaudePreTool = (
  raw: unknown,
): Result<DecodedClaudePreTool, string> => {
  if (!isRecord(raw)) {
    return err("Claude PreToolUse payload must be an object");
  }
  const toolName = optionalString(raw, "tool_name");
  const rawInput = raw["tool_input"];
  if (!isRecord(rawInput)) {
    return err("Claude PreToolUse payload missing object tool_input");
  }

  if (toolName === "Agent" || toolName === "Task") {
    const prompt = optionalString(rawInput, "prompt");
    if (prompt === undefined) {
      return err(`Claude ${toolName} tool_input missing string prompt`);
    }
    const description = optionalString(rawInput, "description");
    const agentType = optionalString(rawInput, "subagent_type");
    const model = optionalString(rawInput, "model");
    return ok({
      operation: "subagent",
      input: {
        prompt,
        ...(description !== undefined ? { description } : {}),
        ...(agentType !== undefined ? { agentType } : {}),
        ...(model !== undefined ? { model } : {}),
      },
      rawInput,
    });
  }

  if (toolName === "Bash") {
    const command = optionalString(rawInput, "command");
    if (command === undefined) {
      return err("Claude Bash tool_input missing string command");
    }
    return ok({
      operation: "shell",
      input: { command },
      rawInput,
    });
  }

  return err(`Unsupported Claude tool_name '${toolName ?? "unknown"}'`);
};

export const encodeClaudePreToolSubagent = (
  originalInput: Readonly<Record<string, unknown>>,
  answer: GuardAnswer<"subagent">,
): Readonly<Record<string, unknown>> => {
  switch (answer.decision) {
    case "allow":
      return {};
    case "deny":
      return {
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          permissionDecision: "deny",
          permissionDecisionReason: answer.reason,
        },
      };
    case "ask":
      return {
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          permissionDecision: "ask",
          permissionDecisionReason: answer.reason,
        },
      };
    case "rewrite": {
      const updatedInput: Readonly<Record<string, unknown>> = {
        ...originalInput,
        ...(answer.patch.prompt !== undefined
          ? { prompt: answer.patch.prompt }
          : {}),
        ...(answer.patch.description !== undefined
          ? { description: answer.patch.description }
          : {}),
        ...(answer.patch.agentType !== undefined
          ? { subagent_type: answer.patch.agentType }
          : {}),
        ...(answer.patch.model !== undefined
          ? { model: answer.patch.model }
          : {}),
      };
      return {
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          permissionDecision: "allow",
          updatedInput,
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
};

export const decodeClaudePrompt = (
  raw: unknown,
  invocationIndex: number,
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
};

export const encodeClaudePrompt = (
  answer: PromptAnswer,
): Readonly<Record<string, unknown>> => {
  switch (answer.kind) {
    case "pass":
      return {};
    case "addContext":
      return {
        hookSpecificOutput: {
          hookEventName: "UserPromptSubmit",
          additionalContext: answer.text,
        },
      };
    default: {
      const exhaustive: never = answer;
      return exhaustive;
    }
  }
};

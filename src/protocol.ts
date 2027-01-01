import type { HarnessHookPluginSpec } from "./registry.ts";
import {
  type CanonicalOperation,
  err,
  type GuardAnswer,
  ok,
  type PromptAnswer,
  type PromptEvent,
  type Result,
  type ShellInput,
  type SubagentInput,
  type TargetId,
} from "./types.ts";

export const CANONICAL_OPERATION_TO_REGISTRY_TOOL: Readonly<
  Record<CanonicalOperation, string>
> = {
  shell: "tool.shell",
  read: "tool.file_read",
  edit: "tool.file_edit",
  write: "tool.file_write",
  grep: "tool.content_search",
  glob: "tool.file_search",
  fetch: "tool.web_fetch",
  websearch: "tool.web_search",
  subagent: "tool.subagent",
  mcp: "tool.mcp",
};

export type GenericOperation = Exclude<
  CanonicalOperation,
  "subagent" | "shell"
>;

export type DecodedPreTool =
  | {
      readonly operation: "subagent";
      readonly toolName: string;
      readonly input: SubagentInput;
      readonly rawInput: Readonly<Record<string, unknown>>;
    }
  | {
      readonly operation: "shell";
      readonly toolName: string;
      readonly input: ShellInput;
      readonly rawInput: Readonly<Record<string, unknown>>;
    }
  | {
      readonly operation: GenericOperation;
      readonly toolName: string;
      readonly input: Readonly<Record<string, unknown>>;
      readonly rawInput: Readonly<Record<string, unknown>>;
    };

export interface HookProtocol {
  readonly target: TargetId;
  readonly decodePreTool: (raw: unknown) => Result<DecodedPreTool, string>;
  readonly encodePreTool: (
    decoded: DecodedPreTool,
    answer: GuardAnswer,
  ) => Readonly<Record<string, unknown>>;
  readonly decodePrompt: (
    raw: unknown,
    invocationIndex?: number,
  ) => Result<PromptEvent, string>;
  readonly encodePrompt: (
    answer: PromptAnswer,
  ) => Readonly<Record<string, unknown>>;
}

export const isRecord = (
  value: unknown,
): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const optionalString = (
  record: Readonly<Record<string, unknown>>,
  key: string,
): string | undefined => {
  const val = record[key];
  return typeof val === "string" ? val : undefined;
};

export const optionalNumber = (
  record: Readonly<Record<string, unknown>>,
  key: string,
): number | undefined => {
  const val = record[key];
  return typeof val === "number" && Number.isFinite(val) ? val : undefined;
};

export const parseJsonSafe = (rawJson: string): Result<unknown, string> => {
  try {
    return ok(JSON.parse(rawJson) as unknown);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return err(`Invalid hook JSON: ${message}`);
  }
};

export const appendMissingText = (current: string, addition: string): string => {
  const trimmed = addition.trim();
  if (trimmed.length === 0 || current.includes(trimmed)) {
    return current;
  }
  const separator = current.endsWith("\n") ? "\n" : "\n\n";
  return `${current}${separator}${trimmed}`;
};

export const resolveToolMatcherNames = (
  spec: HarnessHookPluginSpec,
  operation: CanonicalOperation,
  extraAliases: Readonly<Partial<Record<CanonicalOperation, ReadonlyArray<string>>>> = {},
): ReadonlyArray<string> => {
  const registryKey = CANONICAL_OPERATION_TO_REGISTRY_TOOL[operation];
  const fromRegistry = (spec.tools[registryKey]?.mappings ?? [])
    .map((mapping) => mapping.nativeName)
    .filter((name) => !name.includes("<"));
  const fromHookAliases = spec.hookToolAliases[registryKey] ?? [];
  const aliases = extraAliases[operation] ?? [];
  return Array.from(new Set([...fromRegistry, ...fromHookAliases, ...aliases]));
};

export const buildToolOperationLookup = (
  spec: HarnessHookPluginSpec,
  extraAliases: Readonly<Partial<Record<CanonicalOperation, ReadonlyArray<string>>>> = {},
): Readonly<Record<string, CanonicalOperation>> => {
  const orderedOps: ReadonlyArray<CanonicalOperation> = [
    "subagent",
    "shell",
    "read",
    "edit",
    "write",
    "grep",
    "glob",
    "fetch",
    "websearch",
    "mcp",
  ];
  return orderedOps.reduce<Readonly<Record<string, CanonicalOperation>>>(
    (acc, operation) => {
      const names = resolveToolMatcherNames(spec, operation, extraAliases);
      const nextEntries = names
        .filter((name) => acc[name] === undefined)
        .map((name) => [name, operation] as const);
      return {
        ...acc,
        ...Object.fromEntries(nextEntries),
      };
    },
    {},
  );
};

export const formatShellCommand = (
  command: string,
  args: ReadonlyArray<string> = [],
): string => {
  const quoteArg = (token: string): string =>
    /^[A-Za-z0-9_./:@%+=,-]+$/.test(token)
      ? token
      : `'${token.replaceAll("'", "'\\''")}'`;
  return [command, ...args].map(quoteArg).join(" ");
};

export const firstOptionalString = (
  record: Readonly<Record<string, unknown>>,
  keys: ReadonlyArray<string>,
): string | undefined =>
  keys.reduce<string | undefined>(
    (found, key) => found ?? optionalString(record, key),
    undefined,
  );

export type StandardToolConfig = {
  readonly toolOperations: Readonly<Record<string, CanonicalOperation>>;
  readonly preToolEventName: string;
  readonly promptEventName: string;
};

export const buildStandardToolConfig = (
  spec: HarnessHookPluginSpec,
  defaults: Pick<StandardToolConfig, "preToolEventName" | "promptEventName">,
  extraAliases: Readonly<
    Partial<Record<CanonicalOperation, ReadonlyArray<string>>>
  > = {},
): StandardToolConfig => ({
  toolOperations: buildToolOperationLookup(spec, extraAliases),
  preToolEventName:
    spec.events["tool.before_execute"]?.nativeName ?? defaults.preToolEventName,
  promptEventName:
    spec.events["prompt.before_submit"]?.nativeName ?? defaults.promptEventName,
});

export type PreToolFieldMap = {
  readonly harnessLabel: string;
  readonly payloadLabel: string;
  readonly toolNameKey: string;
  readonly inputKey: string;
  readonly shellCommandKeys: ReadonlyArray<string>;
  readonly subagentPromptKeys: ReadonlyArray<string>;
  readonly subagentDescriptionKeys: ReadonlyArray<string>;
  readonly subagentAgentTypeKeys: ReadonlyArray<string>;
  readonly subagentModelKeys: ReadonlyArray<string>;
};

export const decodePreToolOperation = (
  operation: CanonicalOperation,
  toolName: string,
  rawInput: Readonly<Record<string, unknown>>,
  spec: Pick<
    PreToolFieldMap,
    | "harnessLabel"
    | "inputKey"
    | "shellCommandKeys"
    | "subagentPromptKeys"
    | "subagentDescriptionKeys"
    | "subagentAgentTypeKeys"
    | "subagentModelKeys"
  >,
): Result<DecodedPreTool, string> => {
  if (operation === "subagent") {
    const prompt = firstOptionalString(rawInput, spec.subagentPromptKeys);
    if (prompt === undefined) {
      return err(
        `${spec.harnessLabel} ${toolName} ${spec.inputKey} missing string ${spec.subagentPromptKeys.join(" or ")}`,
      );
    }
    const description = firstOptionalString(
      rawInput,
      spec.subagentDescriptionKeys,
    );
    const agentType = firstOptionalString(rawInput, spec.subagentAgentTypeKeys);
    const model = firstOptionalString(rawInput, spec.subagentModelKeys);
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
    const command = firstOptionalString(rawInput, spec.shellCommandKeys);
    if (command === undefined) {
      return err(
        `${spec.harnessLabel} ${toolName} ${spec.inputKey} missing string ${spec.shellCommandKeys.join(" or ")}`,
      );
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
};

export const decodePreToolEnvelope = (
  raw: unknown,
  toolOperations: Readonly<Record<string, CanonicalOperation>>,
  spec: PreToolFieldMap,
): Result<DecodedPreTool, string> => {
  if (!isRecord(raw)) {
    return err(`${spec.harnessLabel} ${spec.payloadLabel} must be an object`);
  }
  const toolName = optionalString(raw, spec.toolNameKey);
  const rawInput = raw[spec.inputKey];
  if (!isRecord(rawInput)) {
    return err(
      `${spec.harnessLabel} ${spec.payloadLabel} missing object ${spec.inputKey}`,
    );
  }
  const operation =
    toolName !== undefined ? toolOperations[toolName] : undefined;
  if (operation === undefined || toolName === undefined) {
    return err(
      `Unsupported ${spec.harnessLabel} ${spec.toolNameKey} '${toolName ?? "unknown"}'`,
    );
  }
  return decodePreToolOperation(operation, toolName, rawInput, spec);
};

export type SubagentPatchKeyMap = {
  readonly prompt: string;
  readonly description: string;
  readonly agentType: string;
  readonly model: string;
};

export const mapSubagentPatch = (
  patch: Readonly<Record<string, unknown>>,
  keys: SubagentPatchKeyMap,
): Readonly<Record<string, unknown>> => ({
  ...(patch["prompt"] !== undefined ? { [keys.prompt]: patch["prompt"] } : {}),
  ...(patch["description"] !== undefined
    ? { [keys.description]: patch["description"] }
    : {}),
  ...(patch["agentType"] !== undefined
    ? { [keys.agentType]: patch["agentType"] }
    : {}),
  ...(patch["model"] !== undefined ? { [keys.model]: patch["model"] } : {}),
});

export const decodeUserPromptSubmit = (
  raw: unknown,
  harnessLabel: string,
  invocationIndex = 0,
): Result<PromptEvent, string> => {
  if (!isRecord(raw)) {
    return err(`${harnessLabel} UserPromptSubmit payload must be an object`);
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

export const encodeHookSpecificPrompt = (
  promptEventName: string,
  answer: PromptAnswer,
): Readonly<Record<string, unknown>> => {
  switch (answer.kind) {
    case "pass":
      return {};
    case "addContext":
      return {
        hookSpecificOutput: {
          hookEventName: promptEventName,
          additionalContext: answer.text,
        },
      };
    default: {
      const exhaustive: never = answer;
      return exhaustive;
    }
  }
};

export const encodeHookSpecificPreTool = (
  preToolEventName: string,
  decoded: DecodedPreTool,
  answer: GuardAnswer,
  options: {
    readonly resolveAsk: (
      decision: "ask" | "force_ask",
      reason: string,
    ) => {
      readonly permissionDecision: string;
      readonly permissionDecisionReason: string;
    };
    readonly mapRewritePatch: (
      decoded: DecodedPreTool,
      patch: Readonly<Record<string, unknown>>,
    ) => Readonly<Record<string, unknown>>;
  },
): Readonly<Record<string, unknown>> => {
  switch (answer.decision) {
    case "allow":
      return {};
    case "deny":
      return {
        hookSpecificOutput: {
          hookEventName: preToolEventName,
          permissionDecision: "deny",
          permissionDecisionReason: answer.reason,
        },
      };
    case "ask":
    case "force_ask": {
      const resolved = options.resolveAsk(answer.decision, answer.reason);
      return {
        hookSpecificOutput: {
          hookEventName: preToolEventName,
          permissionDecision: resolved.permissionDecision,
          permissionDecisionReason: resolved.permissionDecisionReason,
        },
      };
    }
    case "remind":
      return {
        hookSpecificOutput: {
          hookEventName: preToolEventName,
          additionalContext: answer.message,
        },
      };
    case "rewrite": {
      const mapped = options.mapRewritePatch(
        decoded,
        answer.patch as Readonly<Record<string, unknown>>,
      );
      return {
        hookSpecificOutput: {
          hookEventName: preToolEventName,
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
};

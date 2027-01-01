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

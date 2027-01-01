import path from "node:path";

export type WireResult<T, E> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E };

const wireOk = <T,>(value: T): WireResult<T, never> => ({
  ok: true,
  value,
});

const wireErr = <E,>(error: E): WireResult<never, E> => ({
  ok: false,
  error,
});

export type AntigravitySubagentInput = {
  readonly prompt: string;
  readonly description?: string;
  readonly agentType?: string;
  readonly model?: string;
};

export type AntigravityShellInput = {
  readonly command: string;
};

export type AntigravitySubagentGuardAnswer =
  | { readonly decision: "allow" }
  | { readonly decision: "deny"; readonly reason: string }
  | { readonly decision: "ask"; readonly reason: string }
  | {
      readonly decision: "rewrite";
      readonly patch: Partial<AntigravitySubagentInput>;
      readonly reason?: string;
    };

export type AntigravityPromptEvent = {
  readonly conversationId: string;
  readonly rootConversationId: string;
  readonly invocationIndex: number;
  readonly userText: string;
  readonly cwd: string;
};

export type AntigravityPromptAnswer =
  | { readonly kind: "pass" }
  | { readonly kind: "addContext"; readonly text: string };

export type DecodedAntigravityPreTool =
  | {
      readonly operation: "subagent";
      readonly input: AntigravitySubagentInput;
      readonly rawArgs: Readonly<Record<string, unknown>>;
    }
  | {
      readonly operation: "shell";
      readonly input: AntigravityShellInput;
      readonly rawArgs: Readonly<Record<string, unknown>>;
    };

export type HookManifest = {
  readonly pluginName: string;
  readonly promptHooks: ReadonlyArray<{
    readonly id: string;
    readonly oncePerConversation: boolean;
    readonly bundlePath: string;
  }>;
  readonly subagentGuards: ReadonlyArray<{
    readonly id: string;
    readonly bundlePath: string;
  }>;
};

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

const optionalNumber = (
  record: Readonly<Record<string, unknown>>,
  key: string,
): number | undefined => {
  const val = record[key];
  return typeof val === "number" && Number.isFinite(val) ? val : undefined;
};

export const decodeAntigravityPreTool = (
  raw: unknown,
): WireResult<DecodedAntigravityPreTool, string> => {
  if (!isRecord(raw)) {
    return wireErr("Antigravity PreToolUse payload must be an object");
  }
  const toolCall = raw["toolCall"];
  if (!isRecord(toolCall)) {
    return wireErr("Antigravity PreToolUse payload missing object toolCall");
  }
  const toolName = optionalString(toolCall, "name");
  const rawArgs = toolCall["args"];
  if (!isRecord(rawArgs)) {
    return wireErr("Antigravity PreToolUse toolCall missing object args");
  }

  // claim: antigravity-cli/hooks/pre-tool-use-invoke-subagent-overwrite
  if (toolName === "invoke_subagent") {
    const prompt = optionalString(rawArgs, "Prompt");
    if (prompt === undefined) {
      return wireErr("Antigravity invoke_subagent args missing string Prompt");
    }
    const description = optionalString(rawArgs, "Role");
    const agentType = optionalString(rawArgs, "TypeName");
    const model = optionalString(rawArgs, "Model");
    return wireOk({
      operation: "subagent",
      input: {
        prompt,
        ...(description !== undefined ? { description } : {}),
        ...(agentType !== undefined ? { agentType } : {}),
        ...(model !== undefined ? { model } : {}),
      },
      rawArgs,
    });
  }

  if (toolName === "run_command") {
    const command = optionalString(rawArgs, "CommandLine");
    if (command === undefined) {
      return wireErr("Antigravity run_command args missing string CommandLine");
    }
    return wireOk({
      operation: "shell",
      input: { command },
      rawArgs,
    });
  }

  return wireErr(`Unsupported Antigravity toolCall.name '${toolName ?? "unknown"}'`);
};

export const encodeAntigravityPreToolSubagent = (
  answer: AntigravitySubagentGuardAnswer,
): Readonly<Record<string, unknown>> => {
  switch (answer.decision) {
    case "allow":
      return {};
    case "deny":
      return {
        decision: "deny",
        reason: answer.reason,
      };
    case "ask":
      return {
        decision: "ask",
        reason: answer.reason,
      };
    case "rewrite": {
      // claim: antigravity-cli/hooks/pre-tool-use-invoke-subagent-overwrite
      const overwrite: Readonly<Record<string, unknown>> = {
        ...(answer.patch.prompt !== undefined
          ? { Prompt: answer.patch.prompt }
          : {}),
        ...(answer.patch.description !== undefined
          ? { Role: answer.patch.description }
          : {}),
        ...(answer.patch.agentType !== undefined
          ? { TypeName: answer.patch.agentType }
          : {}),
        ...(answer.patch.model !== undefined
          ? { Model: answer.patch.model }
          : {}),
      };
      return {
        decision: "allow",
        overwrite,
        ...(answer.reason !== undefined ? { reason: answer.reason } : {}),
      };
    }
    default: {
      const exhaustive: never = answer;
      return exhaustive;
    }
  }
};

export const decodeAntigravityPrompt = (
  raw: unknown,
): WireResult<AntigravityPromptEvent, string> => {
  if (!isRecord(raw)) {
    return wireErr("Antigravity PreInvocation payload must be an object");
  }
  // claim: antigravity-cli/hooks/pre-invocation-system-message-and-user-markdown
  const invocationNum = optionalNumber(raw, "invocationNum");
  if (invocationNum === undefined) {
    return wireErr(
      "Antigravity PreInvocation payload missing numeric invocationNum",
    );
  }
  const conversationId = optionalString(raw, "conversationId") ?? "unknown";
  const rootConversationId =
    optionalString(raw, "rootConversationId") ?? conversationId;
  const userText = optionalString(raw, "lastUserInput") ?? "";
  const cwd = optionalString(raw, "cwd") ?? "";
  return wireOk({
    conversationId,
    rootConversationId,
    invocationIndex: invocationNum,
    userText,
    cwd,
  });
};

export const encodeAntigravityPrompt = (
  answer: AntigravityPromptAnswer,
): Readonly<Record<string, unknown>> => {
  switch (answer.kind) {
    case "pass":
      return {};
    case "addContext":
      // claim: antigravity-cli/hooks/pre-invocation-system-message-and-user-markdown
      return {
        injectSteps: [
          {
            systemMessage: {
              systemMessage: answer.text,
            },
          },
        ],
      };
    default: {
      const exhaustive: never = answer;
      return exhaustive;
    }
  }
};

export const resolveAntigravityStoreDir = (
  env: Readonly<Record<string, string | undefined>>,
  pluginName: string,
  homeDir: string,
): string => {
  // claim: antigravity-cli/plugins/validate-strict-and-plugin-env
  const pluginData = env["PLUGIN_DATA"];
  if (pluginData !== undefined && pluginData.length > 0) {
    return pluginData;
  }
  const xdgData = env["XDG_DATA_HOME"];
  const baseDir =
    xdgData !== undefined && xdgData.length > 0
      ? xdgData
      : path.join(homeDir, ".local", "share");
  return path.join(baseDir, pluginName);
};

export const normalizeAntigravityStatuslineTranscriptPath = (
  transcriptPath: string,
): ReadonlyArray<string> => {
  // claim: antigravity-cli/statusline/stdin-and-multiline-stdout
  // claim: antigravity-cli/transcripts/subagent-uri-and-token-steps
  const marker = "/.gemini/antigravity/brain/";
  if (!transcriptPath.includes(marker)) {
    return [transcriptPath];
  }
  const cliPath = transcriptPath.replace(
    marker,
    "/.gemini/antigravity-cli/brain/",
  );
  return [cliPath, transcriptPath];
};

const parseJsonSafe = (rawJson: string): WireResult<unknown, string> => {
  try {
    return wireOk(JSON.parse(rawJson) as unknown);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return wireErr(`Invalid hook JSON: ${message}`);
  }
};

export const parseHookManifest = (
  raw: unknown,
): WireResult<HookManifest, string> => {
  if (!isRecord(raw)) {
    return wireErr("Hook manifest must be an object");
  }
  const pluginName = optionalString(raw, "pluginName");
  const promptHooksRaw = raw["promptHooks"];
  const subagentGuardsRaw = raw["subagentGuards"];
  if (
    pluginName === undefined ||
    !Array.isArray(promptHooksRaw) ||
    !Array.isArray(subagentGuardsRaw)
  ) {
    return wireErr("Hook manifest missing pluginName, promptHooks, or subagentGuards");
  }
  const promptHooks = promptHooksRaw.flatMap((entry) => {
    if (!isRecord(entry)) {
      return [];
    }
    const id = optionalString(entry, "id");
    const bundlePath = optionalString(entry, "bundlePath");
    const oncePerConversation = entry["oncePerConversation"] === true;
    return id !== undefined && bundlePath !== undefined
      ? [{ id, oncePerConversation, bundlePath }]
      : [];
  });
  const subagentGuards = subagentGuardsRaw.flatMap((entry) => {
    if (!isRecord(entry)) {
      return [];
    }
    const id = optionalString(entry, "id");
    const bundlePath = optionalString(entry, "bundlePath");
    return id !== undefined && bundlePath !== undefined
      ? [{ id, bundlePath }]
      : [];
  });
  return wireOk({
    pluginName,
    promptHooks,
    subagentGuards,
  });
};

const appendMissingText = (current: string, addition: string): string => {
  const trimmed = addition.trim();
  if (trimmed.length === 0 || current.includes(trimmed)) {
    return current;
  }
  const separator = current.endsWith("\n") ? "\n" : "\n\n";
  return `${current}${separator}${trimmed}`;
};

export const dispatchAntigravityHookJson = (
  rawStdin: string,
  manifest: HookManifest,
  assetsByBundlePath: Readonly<Record<string, string>>,
): WireResult<string, string> => {
  const parsed = parseJsonSafe(rawStdin);
  if (!parsed.ok) {
    return parsed;
  }
  if (!isRecord(parsed.value)) {
    return wireOk("{}\n");
  }
  const eventName = optionalString(parsed.value, "hookEventName");

  if (eventName === "PreInvocation") {
    const promptEvent = decodeAntigravityPrompt(parsed.value);
    if (!promptEvent.ok) {
      return wireOk("{}\n");
    }
    const texts = manifest.promptHooks.flatMap((hook) => {
      if (hook.oncePerConversation && promptEvent.value.invocationIndex !== 0) {
        return [];
      }
      const text = assetsByBundlePath[hook.bundlePath]?.trim() ?? "";
      return text.length > 0 ? [text] : [];
    });
    const answer: AntigravityPromptAnswer =
      texts.length > 0
        ? { kind: "addContext", text: texts.join("\n\n") }
        : { kind: "pass" };
    return wireOk(`${JSON.stringify(encodeAntigravityPrompt(answer))}\n`);
  }

  if (eventName === "PreToolUse") {
    const decoded = decodeAntigravityPreTool(parsed.value);
    if (!decoded.ok || decoded.value.operation !== "subagent") {
      return wireOk("{}\n");
    }
    const initialPrompt = decoded.value.input.prompt;
    const nextPrompt = manifest.subagentGuards.reduce((accPrompt, guard) => {
      const assetText = assetsByBundlePath[guard.bundlePath] ?? "";
      return appendMissingText(accPrompt, assetText);
    }, initialPrompt);
    const answer: AntigravitySubagentGuardAnswer =
      nextPrompt === initialPrompt
        ? { decision: "allow" }
        : { decision: "rewrite", patch: { prompt: nextPrompt } };
    return wireOk(
      `${JSON.stringify(encodeAntigravityPreToolSubagent(answer))}\n`,
    );
  }

  return wireOk("{}\n");
};

import path from "node:path";
import {
  appendMissingText,
  buildToolOperationLookup,
  type DecodedPreTool,
  type HookProtocol,
  isRecord,
  optionalNumber,
  optionalString,
  parseJsonSafe,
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

export type AntigravityToolConfig = {
  readonly toolOperations: Readonly<Record<string, CanonicalOperation>>;
  readonly preInvocationEventName: string;
  readonly preToolEventName: string;
};

export const DEFAULT_ANTIGRAVITY_TOOL_CONFIG: AntigravityToolConfig = {
  toolOperations: {
    invoke_subagent: "subagent",
    send_message: "subagent",
    run_command: "shell",
    read_file: "read",
    edit_file: "edit",
    write_file: "write",
    read_url_content: "fetch",
    search_web: "websearch",
    call_mcp_tool: "mcp",
    list_resources: "mcp",
    read_resource: "mcp",
  },
  preInvocationEventName: "PreInvocation",
  preToolEventName: "PreToolUse",
};

export const antigravityToolConfigFromSpec = (
  spec: HarnessHookPluginSpec,
): AntigravityToolConfig => ({
  toolOperations: buildToolOperationLookup(spec),
  preInvocationEventName:
    spec.events["model.before_call"]?.nativeName ??
    DEFAULT_ANTIGRAVITY_TOOL_CONFIG.preInvocationEventName,
  preToolEventName:
    spec.events["tool.before_execute"]?.nativeName ??
    DEFAULT_ANTIGRAVITY_TOOL_CONFIG.preToolEventName,
});

const mapOverwriteForOperation = (
  operation: CanonicalOperation,
  patch: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> => {
  if (operation === "subagent") {
    // claim: antigravity-cli/hooks/pre-tool-use-invoke-subagent-overwrite
    return {
      ...(patch["prompt"] !== undefined ? { Prompt: patch["prompt"] } : {}),
      ...(patch["description"] !== undefined
        ? { Role: patch["description"] }
        : {}),
      ...(patch["agentType"] !== undefined
        ? { TypeName: patch["agentType"] }
        : {}),
      ...(patch["model"] !== undefined ? { Model: patch["model"] } : {}),
    };
  }
  if (operation === "shell") {
    return {
      ...(patch["command"] !== undefined
        ? { CommandLine: patch["command"] }
        : {}),
    };
  }
  return patch;
};

export const createAntigravityProtocol = (
  config: AntigravityToolConfig = DEFAULT_ANTIGRAVITY_TOOL_CONFIG,
): HookProtocol => ({
  target: "antigravity-cli",

  decodePreTool: (raw: unknown): Result<DecodedPreTool, string> => {
    if (!isRecord(raw)) {
      return err("Antigravity PreToolUse payload must be an object");
    }
    const toolCall = raw["toolCall"];
    if (!isRecord(toolCall)) {
      return err("Antigravity PreToolUse payload missing object toolCall");
    }
    const toolName = optionalString(toolCall, "name");
    const rawArgs = toolCall["args"];
    if (!isRecord(rawArgs)) {
      return err("Antigravity PreToolUse toolCall missing object args");
    }
    const operation =
      toolName !== undefined ? config.toolOperations[toolName] : undefined;
    if (operation === undefined || toolName === undefined) {
      return err(
        `Unsupported Antigravity toolCall.name '${toolName ?? "unknown"}'`,
      );
    }

    // claim: antigravity-cli/hooks/pre-tool-use-invoke-subagent-overwrite
    if (operation === "subagent") {
      const prompt = optionalString(rawArgs, "Prompt");
      if (prompt === undefined) {
        return err("Antigravity invoke_subagent args missing string Prompt");
      }
      const description = optionalString(rawArgs, "Role");
      const agentType = optionalString(rawArgs, "TypeName");
      const model = optionalString(rawArgs, "Model");
      return ok({
        operation: "subagent",
        toolName,
        input: {
          prompt,
          ...(description !== undefined ? { description } : {}),
          ...(agentType !== undefined ? { agentType } : {}),
          ...(model !== undefined ? { model } : {}),
        },
        rawInput: rawArgs,
      });
    }

    if (operation === "shell") {
      const command = optionalString(rawArgs, "CommandLine");
      if (command === undefined) {
        return err("Antigravity run_command args missing string CommandLine");
      }
      return ok({
        operation: "shell",
        toolName,
        input: { command },
        rawInput: rawArgs,
      });
    }

    return ok({
      operation,
      toolName,
      input: rawArgs,
      rawInput: rawArgs,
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
          decision: "deny",
          reason: answer.reason,
        };
      case "ask":
        return {
          decision: "ask",
          reason: answer.reason,
        };
      case "force_ask":
        return {
          decision: "force_ask",
          reason: answer.reason,
        };
      case "remind":
        return {
          decision: "allow",
          reason: answer.message,
        };
      case "rewrite": {
        const overwrite = mapOverwriteForOperation(
          decoded.operation,
          answer.patch as Readonly<Record<string, unknown>>,
        );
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
  },

  decodePrompt: (raw: unknown): Result<PromptEvent, string> => {
    if (!isRecord(raw)) {
      return err("Antigravity PreInvocation payload must be an object");
    }
    // claim: antigravity-cli/hooks/pre-invocation-system-message-and-user-markdown
    const invocationNum = optionalNumber(raw, "invocationNum");
    if (invocationNum === undefined) {
      return err(
        "Antigravity PreInvocation payload missing numeric invocationNum",
      );
    }
    const conversationId = optionalString(raw, "conversationId") ?? "unknown";
    const rootConversationId =
      optionalString(raw, "rootConversationId") ?? conversationId;
    const userText = optionalString(raw, "lastUserInput") ?? "";
    const cwd = optionalString(raw, "cwd") ?? "";
    return ok({
      conversationId,
      rootConversationId,
      invocationIndex: invocationNum,
      userText,
      cwd,
    });
  },

  encodePrompt: (answer: PromptAnswer): Readonly<Record<string, unknown>> => {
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
  },
});

export const antigravityProtocol: HookProtocol = createAntigravityProtocol();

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

export const parseHookManifest = (
  raw: unknown,
): Result<HookManifest, string> => {
  if (!isRecord(raw)) {
    return err("Hook manifest must be an object");
  }
  const pluginName = optionalString(raw, "pluginName");
  const promptHooksRaw = raw["promptHooks"];
  const subagentGuardsRaw = raw["subagentGuards"];
  if (
    pluginName === undefined ||
    !Array.isArray(promptHooksRaw) ||
    !Array.isArray(subagentGuardsRaw)
  ) {
    return err(
      "Hook manifest missing pluginName, promptHooks, or subagentGuards",
    );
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
  return ok({
    pluginName,
    promptHooks,
    subagentGuards,
  });
};

export const dispatchAntigravityHookJson = (
  rawStdin: string,
  manifest: HookManifest,
  assetsByBundlePath: Readonly<Record<string, string>>,
  protocol: HookProtocol = antigravityProtocol,
): Result<string, string> => {
  const parsed = parseJsonSafe(rawStdin);
  if (!parsed.ok) {
    return parsed;
  }
  if (!isRecord(parsed.value)) {
    return ok("{}\n");
  }
  const eventName = optionalString(parsed.value, "hookEventName");

  if (eventName === "PreInvocation") {
    const promptEvent = protocol.decodePrompt(parsed.value);
    if (!promptEvent.ok) {
      return ok("{}\n");
    }
    const texts = manifest.promptHooks.flatMap((hook) => {
      if (hook.oncePerConversation && promptEvent.value.invocationIndex !== 0) {
        return [];
      }
      const text = assetsByBundlePath[hook.bundlePath]?.trim() ?? "";
      return text.length > 0 ? [text] : [];
    });
    const answer: PromptAnswer =
      texts.length > 0
        ? { kind: "addContext", text: texts.join("\n\n") }
        : { kind: "pass" };
    return ok(`${JSON.stringify(protocol.encodePrompt(answer))}\n`);
  }

  if (eventName === "PreToolUse") {
    const decoded = protocol.decodePreTool(parsed.value);
    if (!decoded.ok || decoded.value.operation !== "subagent") {
      return ok("{}\n");
    }
    const initialPrompt = decoded.value.input.prompt;
    const nextPrompt = manifest.subagentGuards.reduce((accPrompt, guard) => {
      const assetText = assetsByBundlePath[guard.bundlePath] ?? "";
      return appendMissingText(accPrompt, assetText);
    }, initialPrompt);
    const answer: GuardAnswer<"subagent"> =
      nextPrompt === initialPrompt
        ? { decision: "allow" }
        : { decision: "rewrite", patch: { prompt: nextPrompt } };
    return ok(`${JSON.stringify(protocol.encodePreTool(decoded.value, answer))}\n`);
  }

  return ok("{}\n");
};

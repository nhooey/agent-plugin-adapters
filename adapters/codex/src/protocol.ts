import {
  buildStandardToolConfig,
  type DecodedPreTool,
  decodePreToolEnvelope,
  decodeUserPromptSubmit,
  encodeHookSpecificPreTool,
  encodeHookSpecificPrompt,
  type HookProtocol,
  mapSubagentPatch,
  type PreToolFieldMap,
  type StandardToolConfig,
} from "../../../src/protocol.ts";
import type { HarnessHookPluginSpec } from "../../../src/registry.ts";
import type { CanonicalOperation } from "../../../src/types.ts";

export type CodexToolConfig = StandardToolConfig & {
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

const CODEX_FIELD_MAP: PreToolFieldMap = {
  harnessLabel: "Codex",
  payloadLabel: "PreToolUse payload",
  toolNameKey: "tool_name",
  inputKey: "tool_input",
  shellCommandKeys: ["command", "cmd"],
  subagentPromptKeys: ["message", "prompt"],
  subagentDescriptionKeys: ["task_name", "description"],
  subagentAgentTypeKeys: ["agent_type"],
  subagentModelKeys: ["model"],
};

export const codexToolConfigFromSpec = (
  spec: HarnessHookPluginSpec,
): CodexToolConfig => ({
  ...buildStandardToolConfig(
    spec,
    DEFAULT_CODEX_TOOL_CONFIG,
    CODEX_EXTRA_TOOL_ALIASES,
  ),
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
    return mapSubagentPatch(patch, {
      prompt: usesMessageKey ? "message" : "prompt",
      description: usesMessageKey ? "task_name" : "description",
      agentType: "agent_type",
      model: "model",
    });
  }
  return patch;
};

export const createCodexProtocol = (
  config: CodexToolConfig = DEFAULT_CODEX_TOOL_CONFIG,
): HookProtocol => ({
  target: "codex",

  decodePreTool: (raw) =>
    decodePreToolEnvelope(raw, config.toolOperations, CODEX_FIELD_MAP),

  encodePreTool: (decoded, answer) =>
    encodeHookSpecificPreTool(config.preToolEventName, decoded, answer, {
      // Codex gap `no_ask_decision` (`wire_schema.ask_fallback: "deny"`):
      // emitting "ask" fails open, so lower fail-closed to the registry's
      // configured fallback decision while preserving the policy reason.
      resolveAsk: (decision, reason) => ({
        permissionDecision: config.askFallbackDecision,
        permissionDecisionReason: `${reason} (lowered from ${decision} to ${config.askFallbackDecision}: Codex gap no_ask_decision)`,
      }),
      mapRewritePatch: mapCodexPatch,
    }),

  decodePrompt: (raw, invocationIndex = 0) =>
    decodeUserPromptSubmit(raw, "Codex", invocationIndex),

  encodePrompt: (answer) =>
    encodeHookSpecificPrompt(config.promptEventName, answer),
});

export const codexProtocol: HookProtocol = createCodexProtocol();

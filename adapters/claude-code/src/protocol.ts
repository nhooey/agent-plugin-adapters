import {
  buildStandardToolConfig,
  decodePreToolEnvelope,
  decodeUserPromptSubmit,
  encodeHookSpecificPreTool,
  encodeHookSpecificPrompt,
  type HookProtocol,
  mapSubagentPatch,
  type PreToolFieldMap,
  type StandardToolConfig,
  type SubagentPatchKeyMap,
} from "../../../src/protocol.ts";
import type { HarnessHookPluginSpec } from "../../../src/registry.ts";
import type { CanonicalOperation } from "../../../src/types.ts";

export type ClaudeToolConfig = StandardToolConfig;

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

const CLAUDE_FIELD_MAP: PreToolFieldMap = {
  harnessLabel: "Claude",
  payloadLabel: "PreToolUse payload",
  toolNameKey: "tool_name",
  inputKey: "tool_input",
  shellCommandKeys: ["command"],
  subagentPromptKeys: ["prompt"],
  subagentDescriptionKeys: ["description"],
  subagentAgentTypeKeys: ["subagent_type"],
  subagentModelKeys: ["model"],
};

const CLAUDE_SUBAGENT_PATCH_KEYS: SubagentPatchKeyMap = {
  prompt: "prompt",
  description: "description",
  agentType: "subagent_type",
  model: "model",
};

export const claudeToolConfigFromSpec = (
  spec: HarnessHookPluginSpec,
): ClaudeToolConfig =>
  buildStandardToolConfig(
    spec,
    DEFAULT_CLAUDE_TOOL_CONFIG,
    CLAUDE_EXTRA_TOOL_ALIASES,
  );

export const createClaudeCodeProtocol = (
  config: ClaudeToolConfig = DEFAULT_CLAUDE_TOOL_CONFIG,
): HookProtocol => ({
  target: "claude-code",

  decodePreTool: (raw) =>
    decodePreToolEnvelope(raw, config.toolOperations, CLAUDE_FIELD_MAP),

  encodePreTool: (decoded, answer) =>
    encodeHookSpecificPreTool(config.preToolEventName, decoded, answer, {
      resolveAsk: (_decision, reason) => ({
        permissionDecision: "ask",
        permissionDecisionReason: reason,
      }),
      mapRewritePatch: (target, patch) =>
        target.operation === "subagent"
          ? mapSubagentPatch(patch, CLAUDE_SUBAGENT_PATCH_KEYS)
          : patch,
    }),

  decodePrompt: (raw, invocationIndex = 0) =>
    decodeUserPromptSubmit(raw, "Claude", invocationIndex),

  encodePrompt: (answer) =>
    encodeHookSpecificPrompt(config.promptEventName, answer),
});

export const claudeCodeProtocol: HookProtocol = createClaudeCodeProtocol();

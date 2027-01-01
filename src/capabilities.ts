import {
  extractHarnessHookPluginSpec,
  type HarnessHookPluginSpec,
  type HarnessRegistry,
  loadDefaultHarnessRegistryOrThrow,
} from "./registry.ts";
import {
  type BuildError,
  type CapabilityFlag,
  type CapabilityMatrix,
  type CapabilityRequirement,
  type ClaimId,
  claimId,
  err,
  type FeatureDecl,
  ok,
  type PluginSpec,
  type ResolvedFeature,
  type Result,
  TARGET_IDS,
  type TargetCapabilities,
  type TargetId,
  type TargetResolution,
} from "./types.ts";

export const ANTIGRAVITY_CLAIMS = {
  statuslineStdinAndMultiline: claimId(
    "antigravity-cli/statusline/stdin-and-multiline-stdout",
  ),
  preToolUseSubagentOverwrite: claimId(
    "antigravity-cli/hooks/pre-tool-use-invoke-subagent-overwrite",
  ),
  preInvocationSystemAndUserMarkdown: claimId(
    "antigravity-cli/hooks/pre-invocation-system-message-and-user-markdown",
  ),
  transcriptSubagentAndTokens: claimId(
    "antigravity-cli/transcripts/subagent-uri-and-token-steps",
  ),
  pluginValidateStrictAndEnv: claimId(
    "antigravity-cli/plugins/validate-strict-and-plugin-env",
  ),
} as const;

export const CLAUDE_CLAIMS = {
  pluginSkillsDeclarative: claimId("claude-code/plugins/skills-declarative"),
  preToolUseDecisions: claimId("claude-code/hooks/pre-tool-use-decisions"),
  userPromptSubmitContext: claimId(
    "claude-code/hooks/user-prompt-submit-additional-context",
  ),
  modStatusSurface: claimId("claude-code/mods/status-panel-inprocess"),
  companionStatusline: claimId("claude-code/statusline/companion-command"),
  pluginDataDir: claimId("claude-code/plugins/plugin-data-dir"),
  transcriptJsonl: claimId("claude-code/transcripts/session-and-subagent-jsonl"),
} as const;

export const CODEX_CLAIMS = {
  pluginSkillsDeclarative: claimId("codex/plugins/agent-plugins-skills"),
  preToolUseDecisions: claimId("codex/hooks/pre-tool-use-decisions"),
  preToolUseNoAskGap: claimId("codex/hooks/no-ask-decision-gap"),
  userPromptSubmitContext: claimId("codex/hooks/user-prompt-submit-context"),
  companionStatusline: claimId("codex/statusline/companion-command"),
  pluginDataDir: claimId("codex/plugins/plugin-data-dir"),
  transcriptObservability: claimId("codex/transcripts/session-observability"),
} as const;

export const OPENCODE_CLAIMS = {
  pluginSkillsPartial: claimId("opencode/plugins/skills-partial"),
  executeBeforeHook: claimId("opencode/hooks/execute-before-v2"),
  sessionPromptHook: claimId("opencode/hooks/session-prompt-v2"),
  tuiInProcessSurface: claimId("opencode/plugins/tui-inprocess-surface"),
  statuslinePartial: claimId("opencode/statusline/ui-partial"),
  stateNonDurable: claimId("opencode/plugins/no-hook-data-env"),
  transcriptObservability: claimId(
    "opencode/transcripts/session-observability",
  ),
} as const;

const TARGET_CAPABILITY_CLAIMS: Readonly<
  Record<TargetId, Readonly<Record<CapabilityFlag, ReadonlyArray<ClaimId>>>>
> = {
  "claude-code": {
    "skill.declarative": [CLAUDE_CLAIMS.pluginSkillsDeclarative],
    "tool.before.deny": [CLAUDE_CLAIMS.preToolUseDecisions],
    "tool.before.ask": [CLAUDE_CLAIMS.preToolUseDecisions],
    "tool.before.rewrite": [CLAUDE_CLAIMS.preToolUseDecisions],
    "prompt.addContext": [CLAUDE_CLAIMS.userPromptSubmitContext],
    "ui.status.inprocess": [CLAUDE_CLAIMS.modStatusSurface],
    "ui.status.companion": [CLAUDE_CLAIMS.companionStatusline],
    "ui.receipt.inline": [CLAUDE_CLAIMS.modStatusSurface],
    "state.durable": [CLAUDE_CLAIMS.pluginDataDir],
    "transcript.tokens": [CLAUDE_CLAIMS.transcriptJsonl],
    "transcript.subagents": [CLAUDE_CLAIMS.transcriptJsonl],
  },
  "antigravity-cli": {
    // claim: antigravity-cli/plugins/validate-strict-and-plugin-env
    "skill.declarative": [ANTIGRAVITY_CLAIMS.pluginValidateStrictAndEnv],
    // claim: antigravity-cli/hooks/pre-tool-use-invoke-subagent-overwrite
    "tool.before.deny": [ANTIGRAVITY_CLAIMS.preToolUseSubagentOverwrite],
    "tool.before.ask": [ANTIGRAVITY_CLAIMS.preToolUseSubagentOverwrite],
    "tool.before.rewrite": [ANTIGRAVITY_CLAIMS.preToolUseSubagentOverwrite],
    // claim: antigravity-cli/hooks/pre-invocation-system-message-and-user-markdown
    "prompt.addContext": [
      ANTIGRAVITY_CLAIMS.preInvocationSystemAndUserMarkdown,
    ],
    // claim: antigravity-cli/statusline/stdin-and-multiline-stdout
    "ui.status.inprocess": [ANTIGRAVITY_CLAIMS.statuslineStdinAndMultiline],
    "ui.status.companion": [ANTIGRAVITY_CLAIMS.statuslineStdinAndMultiline],
    // claim: antigravity-cli/hooks/pre-invocation-system-message-and-user-markdown
    "ui.receipt.inline": [
      ANTIGRAVITY_CLAIMS.preInvocationSystemAndUserMarkdown,
    ],
    // claim: antigravity-cli/plugins/validate-strict-and-plugin-env
    "state.durable": [ANTIGRAVITY_CLAIMS.pluginValidateStrictAndEnv],
    // claim: antigravity-cli/transcripts/subagent-uri-and-token-steps
    "transcript.tokens": [ANTIGRAVITY_CLAIMS.transcriptSubagentAndTokens],
    // claim: antigravity-cli/transcripts/subagent-uri-and-token-steps
    "transcript.subagents": [ANTIGRAVITY_CLAIMS.transcriptSubagentAndTokens],
  },
  codex: {
    "skill.declarative": [CODEX_CLAIMS.pluginSkillsDeclarative],
    "tool.before.deny": [CODEX_CLAIMS.preToolUseDecisions],
    "tool.before.ask": [CODEX_CLAIMS.preToolUseNoAskGap],
    "tool.before.rewrite": [CODEX_CLAIMS.preToolUseDecisions],
    "prompt.addContext": [CODEX_CLAIMS.userPromptSubmitContext],
    "ui.status.inprocess": [CODEX_CLAIMS.companionStatusline],
    "ui.status.companion": [CODEX_CLAIMS.companionStatusline],
    "ui.receipt.inline": [CODEX_CLAIMS.companionStatusline],
    "state.durable": [CODEX_CLAIMS.pluginDataDir],
    "transcript.tokens": [CODEX_CLAIMS.transcriptObservability],
    "transcript.subagents": [CODEX_CLAIMS.transcriptObservability],
  },
  opencode: {
    "skill.declarative": [OPENCODE_CLAIMS.pluginSkillsPartial],
    "tool.before.deny": [OPENCODE_CLAIMS.executeBeforeHook],
    "tool.before.ask": [OPENCODE_CLAIMS.executeBeforeHook],
    "tool.before.rewrite": [OPENCODE_CLAIMS.executeBeforeHook],
    "prompt.addContext": [OPENCODE_CLAIMS.sessionPromptHook],
    "ui.status.inprocess": [OPENCODE_CLAIMS.tuiInProcessSurface],
    "ui.status.companion": [OPENCODE_CLAIMS.statuslinePartial],
    "ui.receipt.inline": [OPENCODE_CLAIMS.tuiInProcessSurface],
    "state.durable": [OPENCODE_CLAIMS.stateNonDurable],
    "transcript.tokens": [OPENCODE_CLAIMS.transcriptObservability],
    "transcript.subagents": [OPENCODE_CLAIMS.transcriptObservability],
  },
};

const hasVerifiedEventCapability = (
  spec: HarnessHookPluginSpec,
  eventKeys: ReadonlyArray<string>,
  capability: string,
): boolean =>
  eventKeys.some((key) => {
    const event = spec.events[key];
    return (
      event !== undefined &&
      event.verificationStatus === "verified" &&
      event.capabilities.includes(capability)
    );
  });

const evaluateCapabilityFlag = (
  spec: HarnessHookPluginSpec,
  flag: CapabilityFlag,
): boolean => {
  switch (flag) {
    case "skill.declarative":
      return spec.surfaces["plugin.skills"] === "verified";
    case "tool.before.deny":
      return hasVerifiedEventCapability(spec, ["tool.before_execute"], "block");
    case "tool.before.ask":
      return hasVerifiedEventCapability(
        spec,
        ["tool.before_execute"],
        "ask_user",
      );
    case "tool.before.rewrite":
      return hasVerifiedEventCapability(
        spec,
        ["tool.before_execute"],
        "mutate_input",
      );
    case "prompt.addContext":
      return hasVerifiedEventCapability(
        spec,
        ["prompt.before_submit", "model.before_call"],
        "inject_context",
      );
    case "ui.status.inprocess":
      return spec.surfaces["plugin.tui"] === "verified";
    case "ui.status.companion":
      return spec.ui["ui.status_line"] === "verified";
    case "ui.receipt.inline":
      return spec.surfaces["plugin.tui"] === "verified";
    case "state.durable":
      return (
        spec.executionModel.hookEnvVars["CLAUDE_PLUGIN_DATA"] !== undefined ||
        spec.executionModel.hookEnvVars["PLUGIN_DATA"] !== undefined
      );
    case "transcript.tokens":
      return spec.transcriptStores["session_jsonl"] === "verified";
    case "transcript.subagents":
      return (
        spec.transcriptElements["transcript.subagent_link"] === "verified"
      );
    default: {
      const exhaustive: never = flag;
      return exhaustive;
    }
  }
};

export const deriveTargetCapabilitiesFromRegistry = (
  registry: HarnessRegistry,
  target: TargetId,
): Result<TargetCapabilities, string> => {
  const spec = extractHarnessHookPluginSpec(registry, target);
  if (!spec.ok) {
    return spec;
  }
  const claimMap = TARGET_CAPABILITY_CLAIMS[target];
  const entries = (Object.keys(claimMap) as ReadonlyArray<CapabilityFlag>).map(
    (flag) =>
      [
        flag,
        {
          supported: evaluateCapabilityFlag(spec.value, flag),
          claims: claimMap[flag],
        },
      ] as const,
  );
  return ok(Object.fromEntries(entries) as TargetCapabilities);
};

export const deriveCapabilityMatrixFromRegistry = (
  registry: HarnessRegistry,
): Result<CapabilityMatrix, string> => {
  const entries = TARGET_IDS.reduce<
    Result<ReadonlyArray<readonly [TargetId, TargetCapabilities]>, string>
  >((acc, target) => {
    if (!acc.ok) {
      return acc;
    }
    const caps = deriveTargetCapabilitiesFromRegistry(registry, target);
    return caps.ok ? ok([...acc.value, [target, caps.value] as const]) : caps;
  }, ok([]));
  return entries.ok
    ? ok(Object.fromEntries(entries.value) as CapabilityMatrix)
    : entries;
};

const loadDefaultCapabilityMatrix = (): CapabilityMatrix => {
  const registry = loadDefaultHarnessRegistryOrThrow();
  const matrix = deriveCapabilityMatrixFromRegistry(registry);
  if (!matrix.ok) {
    throw new Error(matrix.error);
  }
  return matrix.value;
};

export const DEFAULT_CAPABILITY_MATRIX: CapabilityMatrix =
  loadDefaultCapabilityMatrix();

const uniqueClaims = (
  lists: ReadonlyArray<ReadonlyArray<ClaimId>>,
): ReadonlyArray<ClaimId> => Array.from(new Set(lists.flat())).toSorted();

const checkFlags = (
  flags: ReadonlyArray<CapabilityFlag>,
  caps: TargetCapabilities,
): {
  readonly allSupported: boolean;
  readonly missing: ReadonlyArray<CapabilityFlag>;
  readonly claims: ReadonlyArray<ClaimId>;
} => {
  const missing = flags.filter((flag) => !caps[flag].supported);
  const claims = uniqueClaims(flags.map((flag) => caps[flag].claims));
  return {
    allSupported: missing.length === 0,
    missing,
    claims,
  };
};

export const resolveFeatureForTarget = (
  target: TargetId,
  featureId: string,
  requirement: CapabilityRequirement,
  caps: TargetCapabilities,
): Result<ResolvedFeature, BuildError> => {
  const primary = checkFlags(requirement.requires, caps);
  if (primary.allSupported) {
    return ok({
      featureId,
      mode: "native",
      satisfiedFlags: requirement.requires,
      claims: primary.claims,
    });
  }

  const fallbacks = requirement.fallbacks ?? [];
  const matchedFallback = fallbacks.find(
    (branch) => checkFlags(branch.requires, caps).allSupported,
  );
  if (matchedFallback !== undefined) {
    const fbCheck = checkFlags(matchedFallback.requires, caps);
    return ok({
      featureId,
      mode: "fallback",
      fallbackId: matchedFallback.id,
      satisfiedFlags: matchedFallback.requires,
      claims: uniqueClaims([primary.claims, fbCheck.claims]),
    });
  }

  const elsePolicy = requirement.else ?? "fail-build";
  const allReferencedClaims = uniqueClaims([
    primary.claims,
    ...fallbacks.map((branch) => checkFlags(branch.requires, caps).claims),
  ]);

  switch (elsePolicy) {
    case "off":
      return ok({
        featureId,
        mode: "off",
        satisfiedFlags: [],
        claims: allReferencedClaims,
      });
    case "fail-build":
      return err({
        target,
        featureId,
        message: `Target '${target}' lacks required capabilities [${primary.missing.join(", ")}] for feature '${featureId}' and no fallback matched`,
        missingFlags: primary.missing,
      });
    default: {
      const exhaustive: never = elsePolicy;
      return exhaustive;
    }
  }
};

export const resolveTargetCapabilities = (
  plugin: PluginSpec,
  target: TargetId,
  matrix: CapabilityMatrix = DEFAULT_CAPABILITY_MATRIX,
): Result<TargetResolution, BuildError> => {
  const caps = matrix[target];
  const resolved = plugin.features.reduce<
    Result<ReadonlyArray<ResolvedFeature>, BuildError>
  >((acc, feature: FeatureDecl) => {
    if (!acc.ok) {
      return acc;
    }
    const next = resolveFeatureForTarget(
      target,
      feature.id,
      feature.capability,
      caps,
    );
    return next.ok ? ok([...acc.value, next.value]) : next;
  }, ok([]));
  return resolved.ok ? ok({ target, features: resolved.value }) : resolved;
};

export const resolveAllTargets = (
  plugin: PluginSpec,
  targets: ReadonlyArray<TargetId> = TARGET_IDS,
  matrix: CapabilityMatrix = DEFAULT_CAPABILITY_MATRIX,
): Result<ReadonlyArray<TargetResolution>, BuildError> =>
  targets.reduce<Result<ReadonlyArray<TargetResolution>, BuildError>>(
    (acc, target) => {
      if (!acc.ok) {
        return acc;
      }
      const resolved = resolveTargetCapabilities(plugin, target, matrix);
      return resolved.ok ? ok([...acc.value, resolved.value]) : resolved;
    },
    ok([]),
  );

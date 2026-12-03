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

export const DEFAULT_CAPABILITY_MATRIX: CapabilityMatrix = {
  "claude-code": {
    "skill.declarative": {
      supported: true,
      claims: [CLAUDE_CLAIMS.pluginSkillsDeclarative],
    },
    "tool.before.deny": {
      supported: true,
      claims: [CLAUDE_CLAIMS.preToolUseDecisions],
    },
    "tool.before.ask": {
      supported: true,
      claims: [CLAUDE_CLAIMS.preToolUseDecisions],
    },
    "tool.before.rewrite": {
      supported: true,
      claims: [CLAUDE_CLAIMS.preToolUseDecisions],
    },
    "prompt.addContext": {
      supported: true,
      claims: [CLAUDE_CLAIMS.userPromptSubmitContext],
    },
    "ui.status.inprocess": {
      supported: true,
      claims: [CLAUDE_CLAIMS.modStatusSurface],
    },
    "ui.status.companion": {
      supported: true,
      claims: [CLAUDE_CLAIMS.companionStatusline],
    },
    "ui.receipt.inline": {
      supported: true,
      claims: [CLAUDE_CLAIMS.modStatusSurface],
    },
    "state.durable": {
      supported: true,
      claims: [CLAUDE_CLAIMS.pluginDataDir],
    },
    "transcript.tokens": {
      supported: true,
      claims: [CLAUDE_CLAIMS.transcriptJsonl],
    },
    "transcript.subagents": {
      supported: true,
      claims: [CLAUDE_CLAIMS.transcriptJsonl],
    },
  },
  "antigravity-cli": {
    "skill.declarative": {
      supported: true,
      claims: [ANTIGRAVITY_CLAIMS.pluginValidateStrictAndEnv],
    },
    "tool.before.deny": {
      supported: true,
      claims: [ANTIGRAVITY_CLAIMS.preToolUseSubagentOverwrite],
    },
    "tool.before.ask": {
      supported: true,
      claims: [ANTIGRAVITY_CLAIMS.preToolUseSubagentOverwrite],
    },
    "tool.before.rewrite": {
      supported: true,
      claims: [ANTIGRAVITY_CLAIMS.preToolUseSubagentOverwrite],
    },
    "prompt.addContext": {
      supported: true,
      claims: [ANTIGRAVITY_CLAIMS.preInvocationSystemAndUserMarkdown],
    },
    "ui.status.inprocess": {
      supported: false,
      claims: [ANTIGRAVITY_CLAIMS.statuslineStdinAndMultiline],
    },
    "ui.status.companion": {
      supported: true,
      claims: [ANTIGRAVITY_CLAIMS.statuslineStdinAndMultiline],
    },
    // claim: antigravity-cli/hooks/pre-invocation-system-message-and-user-markdown
    "ui.receipt.inline": {
      supported: false,
      claims: [ANTIGRAVITY_CLAIMS.preInvocationSystemAndUserMarkdown],
    },
    // claim: antigravity-cli/plugins/validate-strict-and-plugin-env
    "state.durable": {
      supported: true,
      claims: [ANTIGRAVITY_CLAIMS.pluginValidateStrictAndEnv],
    },
    // claim: antigravity-cli/transcripts/subagent-uri-and-token-steps
    "transcript.tokens": {
      supported: true,
      claims: [ANTIGRAVITY_CLAIMS.transcriptSubagentAndTokens],
    },
    // claim: antigravity-cli/transcripts/subagent-uri-and-token-steps
    "transcript.subagents": {
      supported: true,
      claims: [ANTIGRAVITY_CLAIMS.transcriptSubagentAndTokens],
    },
  },
};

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
  return resolved.ok
    ? ok({ target, features: resolved.value })
    : resolved;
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

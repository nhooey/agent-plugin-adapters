export const TARGET_IDS = [
  "claude-code",
  "antigravity-cli",
  "codex",
  "opencode",
] as const;

export type TargetId = (typeof TARGET_IDS)[number];

export const CANONICAL_OPERATIONS = [
  "shell",
  "read",
  "edit",
  "write",
  "grep",
  "glob",
  "fetch",
  "websearch",
  "subagent",
  "mcp",
] as const;

export type CanonicalOperation = (typeof CANONICAL_OPERATIONS)[number];

export const CAPABILITY_FLAGS = [
  "skill.declarative",
  "tool.before.deny",
  "tool.before.ask",
  "tool.before.rewrite",
  "prompt.addContext",
  "ui.status.inprocess",
  "ui.status.companion",
  "ui.receipt.inline",
  "state.durable",
  "transcript.tokens",
  "transcript.subagents",
] as const;

export type CapabilityFlag = (typeof CAPABILITY_FLAGS)[number];

export const ELSE_POLICIES = [
  "off",
  "fail-build",
] as const;

export type ElsePolicy = (typeof ELSE_POLICIES)[number];

export const RESOLUTION_MODES = [
  "native",
  "fallback",
  "off",
] as const;

export type ResolutionMode = (typeof RESOLUTION_MODES)[number];

export type Result<T, E> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E };

export const ok = <T>(value: T): Result<T, never> => ({
  ok: true,
  value,
});

export const err = <E>(error: E): Result<never, E> => ({
  ok: false,
  error,
});

export type ClaimId = string & { readonly __claimIdBrand: unique symbol };
export type PluginName = string & { readonly __pluginNameBrand: unique symbol };

const CLAIM_ID_PATTERN = /^[a-z0-9-]+(?:\/[a-z0-9-]+){2,}$/;
const PLUGIN_NAME_PATTERN = /^[a-z0-9][a-z0-9-]*$/;

export const toClaimId = (raw: string): Result<ClaimId, string> =>
  CLAIM_ID_PATTERN.test(raw)
    ? ok(raw as ClaimId)
    : err(`Invalid ClaimId '${raw}': expected '<harness>/<category>/<slug>'`);

export const claimId = (raw: string): ClaimId => {
  const parsed = toClaimId(raw);
  if (!parsed.ok) {
    throw new Error(parsed.error);
  }
  return parsed.value;
};

export const toPluginName = (raw: string): Result<PluginName, string> =>
  PLUGIN_NAME_PATTERN.test(raw)
    ? ok(raw as PluginName)
    : err(`Invalid PluginName '${raw}': expected lowercase kebab-case`);

export const pluginName = (raw: string): PluginName => {
  const parsed = toPluginName(raw);
  if (!parsed.ok) {
    throw new Error(parsed.error);
  }
  return parsed.value;
};

export const isTargetId = (raw: string): raw is TargetId =>
  (TARGET_IDS as ReadonlyArray<string>).includes(raw);

export type SubagentInput = {
  readonly prompt: string;
  readonly description?: string;
  readonly agentType?: string;
  readonly model?: string;
};

export type ShellInput = {
  readonly command: string;
};

export type OperationInputMap = {
  readonly subagent: SubagentInput;
  readonly shell: ShellInput;
  readonly read: Readonly<Record<string, unknown>>;
  readonly edit: Readonly<Record<string, unknown>>;
  readonly write: Readonly<Record<string, unknown>>;
  readonly grep: Readonly<Record<string, unknown>>;
  readonly glob: Readonly<Record<string, unknown>>;
  readonly fetch: Readonly<Record<string, unknown>>;
  readonly websearch: Readonly<Record<string, unknown>>;
  readonly mcp: Readonly<Record<string, unknown>>;
};

export type GuardAnswer<Op extends CanonicalOperation = CanonicalOperation> =
  | { readonly decision: "allow" }
  | { readonly decision: "deny"; readonly reason: string }
  | { readonly decision: "ask"; readonly reason: string }
  | { readonly decision: "force_ask"; readonly reason: string }
  | { readonly decision: "remind"; readonly message: string }
  | {
      readonly decision: "rewrite";
      readonly patch: Partial<OperationInputMap[Op]>;
      readonly reason?: string;
    };

export type PromptEvent = {
  readonly conversationId: string;
  readonly rootConversationId: string;
  readonly invocationIndex: number;
  readonly userText: string;
  readonly cwd: string;
};

export type PromptAnswer =
  | { readonly kind: "pass" }
  | { readonly kind: "addContext"; readonly text: string };

export type FallbackBranch = {
  readonly id: string;
  readonly requires: ReadonlyArray<CapabilityFlag>;
};

export type CapabilityRequirement = {
  readonly requires: ReadonlyArray<CapabilityFlag>;
  readonly fallbacks?: ReadonlyArray<FallbackBranch>;
  readonly else?: ElsePolicy;
};

export type BundledAsset = {
  readonly relativePath: string;
  readonly sourcePath: string;
  readonly executable?: boolean;
};

export type ExecutableCommand = {
  readonly command: string;
  readonly args?: ReadonlyArray<string>;
  readonly timeoutSeconds?: number;
  readonly assets?: ReadonlyArray<BundledAsset>;
};

export type SkillDecl = {
  readonly kind: "skill";
  readonly id: string;
  readonly skillName: string;
  readonly files: ReadonlyArray<BundledAsset>;
  readonly capability: CapabilityRequirement;
};

export type PromptHookAction =
  | {
      readonly kind: "injectContext";
      readonly contextAsset: {
        readonly bundlePath: string;
        readonly sourcePath: string;
      };
    }
  | {
      readonly kind: "exec";
      readonly executable: ExecutableCommand;
    };

export type PromptHookDecl = {
  readonly kind: "onPrompt";
  readonly id: string;
  readonly oncePerConversation: boolean;
  readonly action: PromptHookAction;
  readonly capability: CapabilityRequirement;
};

export type GuardAction =
  | {
      readonly kind: "appendPrompt";
      readonly appendAsset: {
        readonly bundlePath: string;
        readonly sourcePath: string;
      };
    }
  | {
      readonly kind: "exec";
      readonly executable: ExecutableCommand;
    };

export type GuardDecl = {
  readonly kind: "guard";
  readonly id: string;
  readonly operation: CanonicalOperation;
  readonly action: GuardAction;
  readonly capability: CapabilityRequirement;
};

export type CompanionCommandRuntime =
  | {
      readonly kind: "node";
      readonly toolPath: string;
      readonly runtimeSubdirs: ReadonlyArray<string>;
    }
  | {
      readonly kind: "exec";
      readonly command: string;
      readonly args?: ReadonlyArray<string>;
      readonly assets?: ReadonlyArray<BundledAsset>;
    };

export type CompanionCommandSpec = {
  readonly binName: string;
  readonly runtime: CompanionCommandRuntime;
};

export type InProcessUiSurface = {
  readonly entryModule: string;
  readonly typesEntry?: string;
  readonly runtimeSubdirs: ReadonlyArray<string>;
};

export type StatusSurfaceDecl = {
  readonly kind: "surface.status";
  readonly id: string;
  readonly inProcessUi?: InProcessUiSurface;
  readonly companionCommand?: CompanionCommandSpec;
  readonly fallbackSkill?: {
    readonly fallbackId: string;
    readonly skillName: string;
    readonly files: ReadonlyArray<BundledAsset>;
  };
  readonly capability: CapabilityRequirement;
};

export type ReceiptSurfaceDecl = {
  readonly kind: "surface.receipt";
  readonly id: string;
  readonly capability: CapabilityRequirement;
};

export type FeatureDecl =
  | SkillDecl
  | PromptHookDecl
  | GuardDecl
  | StatusSurfaceDecl
  | ReceiptSurfaceDecl;

export type PluginMetadata = {
  readonly name: PluginName;
  readonly version: string;
  readonly description: string;
  readonly author?: {
    readonly name: string;
    readonly url?: string;
  };
  readonly homepage?: string;
  readonly repository?: string;
  readonly keywords?: ReadonlyArray<string>;
};

export type PluginSpec = {
  readonly metadata: PluginMetadata;
  readonly features: ReadonlyArray<FeatureDecl>;
};

export type CapabilitySupport = {
  readonly supported: boolean;
  readonly claims: ReadonlyArray<ClaimId>;
};

export type TargetCapabilities = Readonly<
  Record<CapabilityFlag, CapabilitySupport>
>;

export type CapabilityMatrix = Readonly<Record<TargetId, TargetCapabilities>>;

export type ResolvedFeature = {
  readonly featureId: string;
  readonly mode: ResolutionMode;
  readonly fallbackId?: string;
  readonly satisfiedFlags: ReadonlyArray<CapabilityFlag>;
  readonly claims: ReadonlyArray<ClaimId>;
};

export type TargetResolution = {
  readonly target: TargetId;
  readonly features: ReadonlyArray<ResolvedFeature>;
};

export type EmittedFile =
  | {
      readonly relativePath: string;
      readonly kind: "text";
      readonly content: string;
      readonly executable?: boolean;
    }
  | {
      readonly relativePath: string;
      readonly kind: "copy";
      readonly sourcePath: string;
      readonly executable?: boolean;
    }
  | {
      readonly relativePath: string;
      readonly kind: "copyDir";
      readonly sourceDir: string;
    }
  | {
      readonly relativePath: string;
      readonly kind: "bundleEsbuild";
      readonly entryPoint: string;
      readonly executable?: boolean;
    };

export type EmitOptions = {
  readonly nodeBin: string;
  readonly runtimeDir?: string;
  readonly esbuildBin?: string;
};

export type BuildError = {
  readonly target: TargetId;
  readonly featureId: string;
  readonly message: string;
  readonly missingFlags: ReadonlyArray<CapabilityFlag>;
};

export type BuiltTargetBundle = {
  readonly target: TargetId;
  readonly resolution: TargetResolution;
  readonly files: ReadonlyArray<EmittedFile>;
};

export interface TargetAdapter {
  readonly target: TargetId;
  readonly emit: (
    plugin: PluginSpec,
    resolution: TargetResolution,
    options: EmitOptions,
  ) => Result<ReadonlyArray<EmittedFile>, BuildError>;
}

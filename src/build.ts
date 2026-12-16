import path from "node:path";
import {
  DEFAULT_CAPABILITY_MATRIX,
  resolveTargetCapabilities,
} from "./capabilities.ts";
import {
  type BuildError,
  type BuiltTargetBundle,
  type CapabilityMatrix,
  type EmitOptions,
  type EmittedFile,
  err,
  type FeatureDecl,
  type GuardAnswer,
  type HostContext,
  ok,
  type PluginMetadata,
  type PluginName,
  pluginName,
  type PluginSpec,
  type PromptAnswer,
  type PromptEvent,
  type PromptHookDecl,
  type ReceiptSurfaceDecl,
  type Result,
  type SkillDecl,
  type StatusSurfaceDecl,
  type SubagentGuardDecl,
  type SubagentInput,
  type TargetAdapter,
  type TargetId,
} from "./types.ts";

export type DefinePluginInput = {
  readonly name: string;
  readonly version: string;
  readonly description: string;
  readonly author?: {
    readonly name: string;
    readonly url?: string;
  };
  readonly homepage?: string;
  readonly repository?: string;
  readonly keywords?: ReadonlyArray<string>;
  readonly features: ReadonlyArray<FeatureDecl>;
};

export const definePlugin = (input: DefinePluginInput): PluginSpec => {
  const metadata: PluginMetadata = {
    name: pluginName(input.name),
    version: input.version,
    description: input.description,
    ...(input.author !== undefined ? { author: input.author } : {}),
    ...(input.homepage !== undefined ? { homepage: input.homepage } : {}),
    ...(input.repository !== undefined ? { repository: input.repository } : {}),
    ...(input.keywords !== undefined ? { keywords: input.keywords } : {}),
  };
  return {
    metadata,
    features: input.features,
  };
};

export const skill = (
  input: Omit<SkillDecl, "kind">,
): SkillDecl => ({
  kind: "skill",
  ...input,
});

export const defaultOncePerConversationHandler = (
  event: PromptEvent,
  contextText: string,
  _host: HostContext,
): PromptAnswer =>
  event.invocationIndex === 0
    ? { kind: "addContext", text: contextText }
    : { kind: "pass" };

export const onPrompt = (input: {
  readonly id: string;
  readonly oncePerConversation: boolean;
  readonly contextAsset: {
    readonly bundlePath: string;
    readonly sourcePath: string;
  };
  readonly handler?: (
    event: PromptEvent,
    contextText: string,
    host: HostContext,
  ) => PromptAnswer;
  readonly capability: PromptHookDecl["capability"];
}): PromptHookDecl => ({
  kind: "onPrompt",
  id: input.id,
  oncePerConversation: input.oncePerConversation,
  contextAsset: input.contextAsset,
  handler:
    input.handler ??
    (input.oncePerConversation
      ? defaultOncePerConversationHandler
      : (_event, contextText) => ({ kind: "addContext", text: contextText })),
  capability: input.capability,
});

export const defaultAppendSubagentHandler = (
  input: SubagentInput,
  appendText: string,
  _host: HostContext,
): GuardAnswer<"subagent"> => {
  const trimmedAppend = appendText.trim();
  if (trimmedAppend.length === 0 || input.prompt.includes(trimmedAppend)) {
    return { decision: "allow" };
  }
  const separator = input.prompt.endsWith("\n") ? "\n" : "\n\n";
  return {
    decision: "rewrite",
    patch: {
      prompt: `${input.prompt}${separator}${trimmedAppend}`,
    },
  };
};

export const guardSubagent = (input: {
  readonly id: string;
  readonly appendAsset: {
    readonly bundlePath: string;
    readonly sourcePath: string;
  };
  readonly handler?: (
    subagentInput: SubagentInput,
    appendText: string,
    host: HostContext,
  ) => GuardAnswer<"subagent">;
  readonly capability: SubagentGuardDecl["capability"];
}): SubagentGuardDecl => ({
  kind: "guard",
  id: input.id,
  operation: "subagent",
  appendAsset: input.appendAsset,
  handler: input.handler ?? defaultAppendSubagentHandler,
  capability: input.capability,
});

export const statusSurface = (
  input: Omit<StatusSurfaceDecl, "kind">,
): StatusSurfaceDecl => ({
  kind: "surface.status",
  ...input,
});

export const receiptSurface = (
  input: Omit<ReceiptSurfaceDecl, "kind">,
): ReceiptSurfaceDecl => ({
  kind: "surface.receipt",
  ...input,
});

export const resolvePluginStoreDir = (
  env: Readonly<Record<string, string | undefined>>,
  name: PluginName,
  homeDir: string,
): string => {
  const explicit =
    env["CLAUDE_PLUGIN_DATA"] ?? env["PLUGIN_DATA"];
  if (explicit !== undefined && explicit.length > 0) {
    return explicit;
  }
  const xdgData = env["XDG_DATA_HOME"];
  const baseDir =
    xdgData !== undefined && xdgData.length > 0
      ? xdgData
      : path.join(homeDir, ".local", "share");
  return path.join(baseDir, name);
};

const sortEmittedFiles = (
  files: ReadonlyArray<EmittedFile>,
): ReadonlyArray<EmittedFile> =>
  files.toSorted((left, right) =>
    left.relativePath.localeCompare(right.relativePath),
  );

const hasDuplicatePaths = (
  files: ReadonlyArray<EmittedFile>,
): string | undefined => {
  const seen = files.map((file) => file.relativePath);
  return seen.find((relPath, idx) => idx > 0 && seen[idx - 1] === relPath);
};

export const buildTargetBundle = (
  plugin: PluginSpec,
  adapter: TargetAdapter,
  options: EmitOptions,
  matrix: CapabilityMatrix = DEFAULT_CAPABILITY_MATRIX,
): Result<BuiltTargetBundle, BuildError> => {
  const resolved = resolveTargetCapabilities(plugin, adapter.target, matrix);
  if (!resolved.ok) {
    return resolved;
  }
  const emitted = adapter.emit(plugin, resolved.value, options);
  if (!emitted.ok) {
    return emitted;
  }
  const sorted = sortEmittedFiles(emitted.value);
  const duplicate = hasDuplicatePaths(sorted);
  if (duplicate !== undefined) {
    return err({
      target: adapter.target,
      featureId: plugin.metadata.name,
      message: `Adapter '${adapter.target}' emitted duplicate path '${duplicate}'`,
      missingFlags: [],
    });
  }
  return ok({
    target: adapter.target,
    resolution: resolved.value,
    files: sorted,
  });
};

export const buildPluginBundles = (
  plugin: PluginSpec,
  adapters: ReadonlyArray<TargetAdapter>,
  options: EmitOptions,
  targets?: ReadonlyArray<TargetId>,
  matrix: CapabilityMatrix = DEFAULT_CAPABILITY_MATRIX,
): Result<ReadonlyArray<BuiltTargetBundle>, BuildError> => {
  const selectedAdapters =
    targets === undefined
      ? adapters
      : adapters.filter((adapter) => targets.includes(adapter.target));

  return selectedAdapters.reduce<
    Result<ReadonlyArray<BuiltTargetBundle>, BuildError>
  >((acc, adapter) => {
    if (!acc.ok) {
      return acc;
    }
    const built = buildTargetBundle(plugin, adapter, options, matrix);
    return built.ok ? ok([...acc.value, built.value]) : built;
  }, ok([]));
};

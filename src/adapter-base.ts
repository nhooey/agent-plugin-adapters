import path from "node:path";
import { formatShellCommand, resolveToolMatcherNames } from "./protocol.ts";
import {
  extractHarnessHookPluginSpec,
  type HarnessHookPluginSpec,
  type HarnessRegistry,
  type RegistryAdapterTarget,
} from "./registry.ts";
import {
  type BuildError,
  type BundledAsset,
  type CanonicalOperation,
  type EmitOptions,
  type EmittedFile,
  err,
  type ExecutableCommand,
  type FeatureDecl,
  type GuardDecl,
  ok,
  type PluginMetadata,
  type PluginSpec,
  type PromptHookDecl,
  type ResolvedFeature,
  type Result,
  type StatusSurfaceDecl,
  type TargetAdapter,
  type TargetResolution,
} from "./types.ts";

export type StatusSurfaceEmissionMode = "inProcess" | "fallbackSkill";

export type NativeStatusUi = {
  readonly entryModule: string | undefined;
  readonly typesEntry: string | undefined;
};

export type HarnessEmitContext = {
  readonly plugin: PluginSpec;
  readonly resolution: TargetResolution;
  readonly options: EmitOptions;
  readonly spec: HarnessHookPluginSpec;
  readonly manifestPath: string;
  readonly hookFilePath: string | null;
};

export type HarnessAdapterDescriptor = {
  readonly target: RegistryAdapterTarget;
  readonly requireHookFilePath?: boolean;
  readonly emitFiles: (
    context: HarnessEmitContext,
  ) => Result<ReadonlyArray<EmittedFile>, BuildError>;
};

export const findResolved = (
  resolution: TargetResolution,
  featureId: string,
): ResolvedFeature | undefined =>
  resolution.features.find((item) => item.featureId === featureId);

export const findStatusSurface = (
  features: ReadonlyArray<FeatureDecl>,
): StatusSurfaceDecl | undefined =>
  features.find(
    (feature): feature is StatusSurfaceDecl =>
      feature.kind === "surface.status",
  );

export const resolveNativeStatusUi = (
  plugin: PluginSpec,
  resolution: TargetResolution,
): NativeStatusUi => {
  const statusSurface = findStatusSurface(plugin.features);
  const statusResolved =
    statusSurface !== undefined
      ? findResolved(resolution, statusSurface.id)
      : undefined;
  return statusResolved?.mode === "native"
    ? {
        entryModule: statusSurface?.inProcessUi?.entryModule,
        typesEntry: statusSurface?.inProcessUi?.typesEntry,
      }
    : {
        entryModule: undefined,
        typesEntry: undefined,
      };
};

export const filterActivePromptHooks = (
  plugin: PluginSpec,
  resolution: TargetResolution,
  execOnly = false,
): ReadonlyArray<PromptHookDecl> =>
  plugin.features.filter(
    (feature): feature is PromptHookDecl =>
      feature.kind === "onPrompt" &&
      (!execOnly || feature.action.kind === "exec") &&
      findResolved(resolution, feature.id)?.mode !== "off",
  );

export const filterActiveGuards = (
  plugin: PluginSpec,
  resolution: TargetResolution,
  execOnly = false,
): ReadonlyArray<GuardDecl> =>
  plugin.features.filter(
    (feature): feature is GuardDecl =>
      feature.kind === "guard" &&
      (!execOnly || feature.action.kind === "exec") &&
      findResolved(resolution, feature.id)?.mode !== "off",
  );

export const formatJson = (value: unknown): string =>
  `${JSON.stringify(value, null, 2)}\n`;

export const normalizeRelativeDotPath = (entry: string): string =>
  entry.startsWith("./") ? entry : `./${entry}`;

export const optionalManifestMetadata = (
  metadata: PluginMetadata,
  options: { readonly includeKeywords?: boolean } = {},
): Readonly<Record<string, unknown>> => ({
  ...(metadata.author !== undefined ? { author: metadata.author } : {}),
  ...(metadata.homepage !== undefined ? { homepage: metadata.homepage } : {}),
  ...(metadata.repository !== undefined
    ? { repository: metadata.repository }
    : {}),
  ...(options.includeKeywords === true && metadata.keywords !== undefined
    ? { keywords: metadata.keywords }
    : {}),
});

export const baseManifestMetadata = (
  metadata: PluginMetadata,
  options: { readonly includeKeywords?: boolean } = {},
): Readonly<Record<string, unknown>> => ({
  name: metadata.name,
  version: metadata.version,
  description: metadata.description,
  ...optionalManifestMetadata(metadata, options),
});

const toCopyFile = (
  relativePath: string,
  asset: BundledAsset,
): EmittedFile => ({
  relativePath,
  kind: "copy",
  sourcePath: asset.sourcePath,
  ...(asset.executable !== undefined ? { executable: asset.executable } : {}),
});

export const emitAssetCopies = (
  assets: ReadonlyArray<BundledAsset>,
): ReadonlyArray<EmittedFile> =>
  assets.map((asset) => toCopyFile(asset.relativePath, asset));

export const emitSkillAssets = (
  skillName: string,
  files: ReadonlyArray<BundledAsset>,
): ReadonlyArray<EmittedFile> =>
  files.map((asset) =>
    toCopyFile(path.posix.join("skills", skillName, asset.relativePath), asset),
  );

export const emitStandardFeatureFiles = (
  feature: FeatureDecl,
  resolved: ResolvedFeature,
  options: EmitOptions,
  statusMode: StatusSurfaceEmissionMode,
): ReadonlyArray<EmittedFile> => {
  if (resolved.mode === "off") {
    return [];
  }
  switch (feature.kind) {
    case "skill":
      return emitSkillAssets(feature.skillName, feature.files);
    case "onPrompt":
      return feature.action.kind === "injectContext"
        ? [
            {
              relativePath: feature.action.contextAsset.bundlePath,
              kind: "copy",
              sourcePath: feature.action.contextAsset.sourcePath,
            },
          ]
        : emitAssetCopies(feature.action.executable.assets ?? []);
    case "guard":
      return feature.action.kind === "appendPrompt"
        ? [
            {
              relativePath: feature.action.appendAsset.bundlePath,
              kind: "copy",
              sourcePath: feature.action.appendAsset.sourcePath,
            },
          ]
        : emitAssetCopies(feature.action.executable.assets ?? []);
    case "surface.status":
      if (
        statusMode === "inProcess" &&
        resolved.mode === "native" &&
        feature.inProcessUi !== undefined
      ) {
        return options.runtimeDir !== undefined
          ? feature.inProcessUi.runtimeSubdirs.map((subdir) => ({
              relativePath: subdir,
              kind: "copyDir" as const,
              sourceDir: path.join(options.runtimeDir ?? "", subdir),
            }))
          : [];
      }
      if (
        statusMode === "fallbackSkill" &&
        resolved.mode === "fallback" &&
        feature.fallbackSkill !== undefined &&
        resolved.fallbackId === feature.fallbackSkill.fallbackId
      ) {
        return emitSkillAssets(
          feature.fallbackSkill.skillName,
          feature.fallbackSkill.files,
        );
      }
      return [];
    case "surface.receipt":
      return [];
    default: {
      const exhaustive: never = feature;
      return exhaustive;
    }
  }
};

export const collectStandardFeatureFiles = (
  plugin: PluginSpec,
  resolution: TargetResolution,
  options: EmitOptions,
  statusMode: StatusSurfaceEmissionMode,
): ReadonlyArray<EmittedFile> =>
  plugin.features.flatMap((feature) => {
    const resolved = findResolved(resolution, feature.id);
    return resolved !== undefined
      ? emitStandardFeatureFiles(feature, resolved, options, statusMode)
      : [];
  });

export const buildCommandHooksSection = (
  spec: HarnessHookPluginSpec,
  execPromptHooks: ReadonlyArray<PromptHookDecl>,
  execGuards: ReadonlyArray<GuardDecl>,
  extraAliases: Readonly<
    Partial<Record<CanonicalOperation, ReadonlyArray<string>>>
  > = {},
): Readonly<Record<string, unknown>> => {
  const promptEventName =
    spec.events["prompt.before_submit"]?.nativeName ?? "UserPromptSubmit";
  const preToolEventName =
    spec.events["tool.before_execute"]?.nativeName ?? "PreToolUse";

  const toCommandEntry = (
    executable: ExecutableCommand,
  ): Readonly<Record<string, unknown>> => ({
    type: "command",
    command: formatShellCommand(executable.command, executable.args),
    ...(executable.timeoutSeconds !== undefined
      ? { timeout: executable.timeoutSeconds }
      : {}),
  });

  const promptEntries = execPromptHooks.flatMap((hook) =>
    hook.action.kind === "exec"
      ? [{ hooks: [toCommandEntry(hook.action.executable)] }]
      : [],
  );

  const guardEntries = execGuards.flatMap((guard) => {
    if (guard.action.kind !== "exec") {
      return [];
    }
    const matchers = resolveToolMatcherNames(
      spec,
      guard.operation,
      extraAliases,
    );
    const matcher = matchers.length > 0 ? matchers.join("|") : "*";
    return [
      {
        matcher,
        hooks: [toCommandEntry(guard.action.executable)],
      },
    ];
  });

  return {
    ...(promptEntries.length > 0 ? { [promptEventName]: promptEntries } : {}),
    ...(guardEntries.length > 0 ? { [preToolEventName]: guardEntries } : {}),
  };
};

export const buildActiveCommandHooksSection = (
  spec: HarnessHookPluginSpec,
  plugin: PluginSpec,
  resolution: TargetResolution,
  extraAliases: Readonly<
    Partial<Record<CanonicalOperation, ReadonlyArray<string>>>
  > = {},
): Readonly<Record<string, unknown>> =>
  buildCommandHooksSection(
    spec,
    filterActivePromptHooks(plugin, resolution, true),
    filterActiveGuards(plugin, resolution, true),
    extraAliases,
  );

export const deduplicateEmittedFiles = (
  files: ReadonlyArray<EmittedFile>,
): ReadonlyArray<EmittedFile> =>
  files.reduce<ReadonlyArray<EmittedFile>>(
    (acc, file) =>
      acc.some((existing) => existing.relativePath === file.relativePath)
        ? acc
        : [...acc, file],
    [],
  );

export const createHarnessAdapter = (
  registry: HarnessRegistry,
  descriptor: HarnessAdapterDescriptor,
): TargetAdapter => ({
  target: descriptor.target,
  emit: (
    plugin: PluginSpec,
    resolution: TargetResolution,
    options: EmitOptions,
  ): Result<ReadonlyArray<EmittedFile>, BuildError> => {
    const specResult = extractHarnessHookPluginSpec(
      registry,
      descriptor.target,
    );
    if (!specResult.ok) {
      return err({
        target: descriptor.target,
        featureId: plugin.metadata.name,
        message: specResult.error,
        missingFlags: [],
      });
    }
    const manifestPath = specResult.value.packaging.manifest;
    const hookFilePath = specResult.value.packaging.hookFilePath;
    if (
      manifestPath === null ||
      (descriptor.requireHookFilePath === true && hookFilePath === null)
    ) {
      return err({
        target: descriptor.target,
        featureId: plugin.metadata.name,
        message:
          descriptor.requireHookFilePath === true
            ? `Registry entry for '${descriptor.target}' is missing packaging.manifest or packaging.hook_file_path`
            : `Registry entry for '${descriptor.target}' is missing packaging.manifest`,
        missingFlags: [],
      });
    }
    const emitted = descriptor.emitFiles({
      plugin,
      resolution,
      options,
      spec: specResult.value,
      manifestPath,
      hookFilePath,
    });
    return emitted.ok ? ok(deduplicateEmittedFiles(emitted.value)) : emitted;
  },
});

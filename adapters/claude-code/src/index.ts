import path from "node:path";
import {
  type BuildError,
  type EmitOptions,
  type EmittedFile,
  err,
  extractHarnessHookPluginSpec,
  type FeatureDecl,
  formatShellCommand,
  type GuardDecl,
  type HarnessHookPluginSpec,
  type HarnessRegistry,
  loadDefaultHarnessRegistryOrThrow,
  ok,
  type PluginSpec,
  type PromptHookDecl,
  type ResolvedFeature,
  resolveToolMatcherNames,
  type Result,
  type StatusSurfaceDecl,
  type TargetAdapter,
  type TargetResolution,
} from "../../../src/index.ts";
import { CLAUDE_EXTRA_TOOL_ALIASES } from "./protocol.ts";

export * from "./protocol.ts";

const findResolved = (
  resolution: TargetResolution,
  featureId: string,
): ResolvedFeature | undefined =>
  resolution.features.find((item) => item.featureId === featureId);

const findStatusSurface = (
  features: ReadonlyArray<FeatureDecl>,
): StatusSurfaceDecl | undefined =>
  features.find(
    (feature): feature is StatusSurfaceDecl =>
      feature.kind === "surface.status",
  );

const renderClaudeManifest = (
  plugin: PluginSpec,
  typesEntry: string | undefined,
): string => {
  const { metadata } = plugin;
  const manifest: Readonly<Record<string, unknown>> = {
    name: metadata.name,
    version: metadata.version,
    description: metadata.description,
    ...(metadata.author !== undefined ? { author: metadata.author } : {}),
    ...(metadata.homepage !== undefined ? { homepage: metadata.homepage } : {}),
    ...(metadata.repository !== undefined
      ? { repository: metadata.repository }
      : {}),
    ...(metadata.keywords !== undefined ? { keywords: metadata.keywords } : {}),
    ...(typesEntry !== undefined ? { types: typesEntry } : {}),
  };
  return `${JSON.stringify(manifest, null, 2)}\n`;
};

const renderClaudeHooksJson = (
  spec: HarnessHookPluginSpec,
  inProcessEntryModule: string | undefined,
  execPromptHooks: ReadonlyArray<PromptHookDecl>,
  execGuards: ReadonlyArray<GuardDecl>,
): string | undefined => {
  const promptEventName =
    spec.events["prompt.before_submit"]?.nativeName ?? "UserPromptSubmit";
  const preToolEventName =
    spec.events["tool.before_execute"]?.nativeName ?? "PreToolUse";

  const promptEntries = execPromptHooks.flatMap((hook) => {
    if (hook.action.kind !== "exec") {
      return [];
    }
    const { executable } = hook.action;
    return [
      {
        hooks: [
          {
            type: "command",
            command: formatShellCommand(executable.command, executable.args),
            ...(executable.timeoutSeconds !== undefined
              ? { timeout: executable.timeoutSeconds }
              : {}),
          },
        ],
      },
    ];
  });

  const guardEntries = execGuards.flatMap((guard) => {
    if (guard.action.kind !== "exec") {
      return [];
    }
    const { executable } = guard.action;
    const matchers = resolveToolMatcherNames(
      spec,
      guard.operation,
      CLAUDE_EXTRA_TOOL_ALIASES,
    );
    const matcher = matchers.length > 0 ? matchers.join("|") : "*";
    return [
      {
        matcher,
        hooks: [
          {
            type: "command",
            command: formatShellCommand(executable.command, executable.args),
            ...(executable.timeoutSeconds !== undefined
              ? { timeout: executable.timeoutSeconds }
              : {}),
          },
        ],
      },
    ];
  });

  const hooksSection: Readonly<Record<string, unknown>> = {
    ...(promptEntries.length > 0 ? { [promptEventName]: promptEntries } : {}),
    ...(guardEntries.length > 0 ? { [preToolEventName]: guardEntries } : {}),
  };
  const hasHooks = Object.keys(hooksSection).length > 0;
  if (inProcessEntryModule === undefined && !hasHooks) {
    return undefined;
  }

  const payload: Readonly<Record<string, unknown>> = {
    ...(inProcessEntryModule !== undefined
      ? { modules: [inProcessEntryModule] }
      : {}),
    ...(hasHooks ? { hooks: hooksSection } : {}),
  };
  return `${JSON.stringify(payload, null, 2)}\n`;
};

const emitFeatureFiles = (
  feature: FeatureDecl,
  resolved: ResolvedFeature,
  options: EmitOptions,
): ReadonlyArray<EmittedFile> => {
  if (resolved.mode === "off") {
    return [];
  }
  switch (feature.kind) {
    case "skill":
      return feature.files.map((asset) => ({
        relativePath: path.posix.join(
          "skills",
          feature.skillName,
          asset.relativePath,
        ),
        kind: "copy" as const,
        sourcePath: asset.sourcePath,
        ...(asset.executable !== undefined
          ? { executable: asset.executable }
          : {}),
      }));
    case "onPrompt":
      return feature.action.kind === "injectContext"
        ? [
            {
              relativePath: feature.action.contextAsset.bundlePath,
              kind: "copy",
              sourcePath: feature.action.contextAsset.sourcePath,
            },
          ]
        : (feature.action.executable.assets ?? []).map((asset) => ({
            relativePath: asset.relativePath,
            kind: "copy" as const,
            sourcePath: asset.sourcePath,
            ...(asset.executable !== undefined
              ? { executable: asset.executable }
              : {}),
          }));
    case "guard":
      return feature.action.kind === "appendPrompt"
        ? [
            {
              relativePath: feature.action.appendAsset.bundlePath,
              kind: "copy",
              sourcePath: feature.action.appendAsset.sourcePath,
            },
          ]
        : (feature.action.executable.assets ?? []).map((asset) => ({
            relativePath: asset.relativePath,
            kind: "copy" as const,
            sourcePath: asset.sourcePath,
            ...(asset.executable !== undefined
              ? { executable: asset.executable }
              : {}),
          }));
    case "surface.status": {
      if (resolved.mode === "native" && feature.inProcessUi !== undefined) {
        return options.runtimeDir !== undefined
          ? feature.inProcessUi.runtimeSubdirs.map((subdir) => ({
              relativePath: subdir,
              kind: "copyDir" as const,
              sourceDir: path.join(options.runtimeDir ?? "", subdir),
            }))
          : [];
      }
      return [];
    }
    case "surface.receipt":
      return [];
    default: {
      const exhaustive: never = feature;
      return exhaustive;
    }
  }
};

export const createClaudeCodeAdapter = (
  registry: HarnessRegistry,
): TargetAdapter => ({
  target: "claude-code",
  emit: (
    plugin: PluginSpec,
    resolution: TargetResolution,
    options: EmitOptions,
  ): Result<ReadonlyArray<EmittedFile>, BuildError> => {
    const specResult = extractHarnessHookPluginSpec(registry, "claude-code");
    if (!specResult.ok) {
      return err({
        target: "claude-code",
        featureId: plugin.metadata.name,
        message: specResult.error,
        missingFlags: [],
      });
    }
    const manifestPath = specResult.value.packaging.manifest;
    const hookFilePath = specResult.value.packaging.hookFilePath;
    if (manifestPath === null || hookFilePath === null) {
      return err({
        target: "claude-code",
        featureId: plugin.metadata.name,
        message:
          "Registry entry for 'claude-code' is missing packaging.manifest or packaging.hook_file_path",
        missingFlags: [],
      });
    }

    const statusSurface = findStatusSurface(plugin.features);
    const statusResolved =
      statusSurface !== undefined
        ? findResolved(resolution, statusSurface.id)
        : undefined;
    const inProcessEntryModule =
      statusResolved?.mode === "native"
        ? statusSurface?.inProcessUi?.entryModule
        : undefined;
    const typesEntry =
      statusResolved?.mode === "native"
        ? statusSurface?.inProcessUi?.typesEntry
        : undefined;

    const activeExecPromptHooks = plugin.features.filter(
      (feature): feature is PromptHookDecl =>
        feature.kind === "onPrompt" &&
        feature.action.kind === "exec" &&
        findResolved(resolution, feature.id)?.mode !== "off",
    );

    const activeExecGuards = plugin.features.filter(
      (feature): feature is GuardDecl =>
        feature.kind === "guard" &&
        feature.action.kind === "exec" &&
        findResolved(resolution, feature.id)?.mode !== "off",
    );

    const manifestFile: EmittedFile = {
      relativePath: manifestPath,
      kind: "text",
      content: renderClaudeManifest(plugin, typesEntry),
    };

    const hooksContent = renderClaudeHooksJson(
      specResult.value,
      inProcessEntryModule,
      activeExecPromptHooks,
      activeExecGuards,
    );
    const hooksFiles: ReadonlyArray<EmittedFile> =
      hooksContent !== undefined
        ? [
            {
              relativePath: hookFilePath,
              kind: "text",
              content: hooksContent,
            },
          ]
        : [];

    const featureFiles = plugin.features.flatMap((feature) => {
      const resolved = findResolved(resolution, feature.id);
      return resolved !== undefined
        ? emitFeatureFiles(feature, resolved, options)
        : [];
    });

    const uniqueFiles = [...hooksFiles, ...featureFiles].reduce<
      ReadonlyArray<EmittedFile>
    >(
      (acc, file) =>
        acc.some((existing) => existing.relativePath === file.relativePath)
          ? acc
          : [...acc, file],
      [manifestFile],
    );

    return ok(uniqueFiles);
  },
});

export const claudeCodeAdapter: TargetAdapter = createClaudeCodeAdapter(
  loadDefaultHarnessRegistryOrThrow(),
);

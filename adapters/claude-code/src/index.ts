import path from "node:path";
import {
  type BuildError,
  type EmitOptions,
  type EmittedFile,
  err,
  extractHarnessHookPluginSpec,
  type FeatureDecl,
  type HarnessRegistry,
  loadDefaultHarnessRegistryOrThrow,
  ok,
  type PluginSpec,
  type ResolvedFeature,
  type Result,
  type StatusSurfaceDecl,
  type TargetAdapter,
  type TargetResolution,
} from "../../../src/index.ts";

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

const emitFeatureFiles = (
  feature: FeatureDecl,
  resolved: ResolvedFeature,
  options: EmitOptions,
  hookFilePath: string,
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
      }));
    case "onPrompt":
      return [
        {
          relativePath: feature.contextAsset.bundlePath,
          kind: "copy",
          sourcePath: feature.contextAsset.sourcePath,
        },
      ];
    case "guard":
      return [
        {
          relativePath: feature.appendAsset.bundlePath,
          kind: "copy",
          sourcePath: feature.appendAsset.sourcePath,
        },
      ];
    case "surface.status": {
      if (resolved.mode === "native" && feature.claudeMod !== undefined) {
        const hooksJson: EmittedFile = {
          relativePath: hookFilePath,
          kind: "text",
          content: `${JSON.stringify({ modules: [feature.claudeMod.entryModule] })}\n`,
        };
        const runtimeDirs: ReadonlyArray<EmittedFile> =
          options.runtimeDir !== undefined
            ? feature.claudeMod.runtimeSubdirs.map((subdir) => ({
                relativePath: subdir,
                kind: "copyDir" as const,
                sourceDir: path.join(options.runtimeDir ?? "", subdir),
              }))
            : [];
        return [hooksJson, ...runtimeDirs];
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
    const typesEntry =
      statusResolved?.mode === "native"
        ? statusSurface?.claudeMod?.typesEntry
        : undefined;

    const manifestFile: EmittedFile = {
      relativePath: manifestPath,
      kind: "text",
      content: renderClaudeManifest(plugin, typesEntry),
    };

    const featureFiles = plugin.features.flatMap((feature) => {
      const resolved = findResolved(resolution, feature.id);
      return resolved !== undefined
        ? emitFeatureFiles(feature, resolved, options, hookFilePath)
        : [];
    });

    const uniqueFiles = featureFiles.reduce<ReadonlyArray<EmittedFile>>(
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

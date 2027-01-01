import path from "node:path";
import {
  type BuildError,
  type EmitOptions,
  type EmittedFile,
  err,
  extractHarnessHookPluginSpec,
  type FeatureDecl,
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

export * from "./protocol.ts";

const RUNTIME_DIR = path.resolve(import.meta.dirname, "..", "runtime");
const SHIM_SOURCE_PATH = path.join(RUNTIME_DIR, "shim.mjs");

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

const normalizeExportPath = (entry: string): string =>
  entry.startsWith("./") ? entry : `./${entry}`;

const renderOpenCodePackageJson = (
  plugin: PluginSpec,
  entryPoint: string,
  typesEntry: string | undefined,
): string => {
  const { metadata } = plugin;
  const manifest: Readonly<Record<string, unknown>> = {
    name: metadata.name,
    version: metadata.version,
    description: metadata.description,
    type: "module",
    exports: {
      ".": normalizeExportPath(entryPoint),
    },
    ...(typesEntry !== undefined ? { types: typesEntry } : {}),
    ...(metadata.author !== undefined ? { author: metadata.author } : {}),
    ...(metadata.homepage !== undefined ? { homepage: metadata.homepage } : {}),
    ...(metadata.repository !== undefined
      ? { repository: metadata.repository }
      : {}),
    ...(metadata.keywords !== undefined ? { keywords: metadata.keywords } : {}),
  };
  return `${JSON.stringify(manifest, null, 2)}\n`;
};

const buildShimConfig = (
  plugin: PluginSpec,
  spec: HarnessHookPluginSpec,
  activeGuards: ReadonlyArray<GuardDecl>,
  activePromptHooks: ReadonlyArray<PromptHookDecl>,
): Readonly<Record<string, unknown>> => ({
  id: plugin.metadata.name,
  guards: activeGuards.map((guard) => {
    const matchers = resolveToolMatcherNames(spec, guard.operation);
    return guard.action.kind === "appendPrompt"
      ? {
          id: guard.id,
          kind: "appendPrompt",
          operation: guard.operation,
          matchers,
          appendPath: guard.action.appendAsset.bundlePath,
        }
      : {
          id: guard.id,
          kind: "exec",
          operation: guard.operation,
          matchers,
          command: guard.action.executable.command,
          args: guard.action.executable.args ?? [],
          ...(guard.action.executable.timeoutSeconds !== undefined
            ? { timeoutSeconds: guard.action.executable.timeoutSeconds }
            : {}),
        };
  }),
  promptHooks: activePromptHooks.map((hook) =>
    hook.action.kind === "injectContext"
      ? {
          id: hook.id,
          kind: "injectContext",
          oncePerConversation: hook.oncePerConversation,
          contextPath: hook.action.contextAsset.bundlePath,
        }
      : {
          id: hook.id,
          kind: "exec",
          oncePerConversation: hook.oncePerConversation,
          command: hook.action.executable.command,
          args: hook.action.executable.args ?? [],
          ...(hook.action.executable.timeoutSeconds !== undefined
            ? { timeoutSeconds: hook.action.executable.timeoutSeconds }
            : {}),
        },
  ),
});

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
    case "surface.status":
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
    case "surface.receipt":
      return [];
    default: {
      const exhaustive: never = feature;
      return exhaustive;
    }
  }
};

export const createOpenCodeAdapter = (
  registry: HarnessRegistry,
): TargetAdapter => ({
  target: "opencode",
  emit: (
    plugin: PluginSpec,
    resolution: TargetResolution,
    options: EmitOptions,
  ): Result<ReadonlyArray<EmittedFile>, BuildError> => {
    const specResult = extractHarnessHookPluginSpec(registry, "opencode");
    if (!specResult.ok) {
      return err({
        target: "opencode",
        featureId: plugin.metadata.name,
        message: specResult.error,
        missingFlags: [],
      });
    }
    const manifestPath = specResult.value.packaging.manifest;
    if (manifestPath === null) {
      return err({
        target: "opencode",
        featureId: plugin.metadata.name,
        message:
          "Registry entry for 'opencode' is missing packaging.manifest",
        missingFlags: [],
      });
    }

    const activeGuards = plugin.features.filter(
      (feature): feature is GuardDecl =>
        feature.kind === "guard" &&
        findResolved(resolution, feature.id)?.mode !== "off",
    );

    const activePromptHooks = plugin.features.filter(
      (feature): feature is PromptHookDecl =>
        feature.kind === "onPrompt" &&
        findResolved(resolution, feature.id)?.mode !== "off",
    );

    const statusSurface = findStatusSurface(plugin.features);
    const statusResolved =
      statusSurface !== undefined
        ? findResolved(resolution, statusSurface.id)
        : undefined;
    const nativeEntryModule =
      statusResolved?.mode === "native"
        ? statusSurface?.inProcessUi?.entryModule
        : undefined;
    const typesEntry =
      statusResolved?.mode === "native"
        ? statusSurface?.inProcessUi?.typesEntry
        : undefined;

    const useShim =
      activeGuards.length > 0 ||
      activePromptHooks.length > 0 ||
      nativeEntryModule === undefined;

    const entryPoint = useShim ? "./index.mjs" : nativeEntryModule;

    const manifestFile: EmittedFile = {
      relativePath: manifestPath,
      kind: "text",
      content: renderOpenCodePackageJson(plugin, entryPoint, typesEntry),
    };

    const shimFiles: ReadonlyArray<EmittedFile> = useShim
      ? [
          {
            relativePath: "index.mjs",
            kind: "copy",
            sourcePath: SHIM_SOURCE_PATH,
          },
          {
            relativePath: "opencode-config.json",
            kind: "text",
            content: `${JSON.stringify(
              buildShimConfig(
                plugin,
                specResult.value,
                activeGuards,
                activePromptHooks,
              ),
              null,
              2,
            )}\n`,
          },
        ]
      : [];

    const featureFiles = plugin.features.flatMap((feature) => {
      const resolved = findResolved(resolution, feature.id);
      return resolved !== undefined
        ? emitFeatureFiles(feature, resolved, options)
        : [];
    });

    const uniqueFiles = [...shimFiles, ...featureFiles].reduce<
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

export const openCodeAdapter: TargetAdapter = createOpenCodeAdapter(
  loadDefaultHarnessRegistryOrThrow(),
);

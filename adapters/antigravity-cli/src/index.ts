import fs from "node:fs";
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
  type PromptHookDecl,
  type ResolvedFeature,
  type Result,
  type StatusSurfaceDecl,
  type SubagentGuardDecl,
  type TargetAdapter,
  type TargetResolution,
} from "../../../src/index.ts";
import { type HookManifest } from "./protocol.mts";

export * from "./protocol.mts";

const ADAPTER_SRC_DIR = import.meta.dirname;
const ADAPTER_RUNTIME_DIR = path.resolve(ADAPTER_SRC_DIR, "..", "runtime");

const findResolved = (
  resolution: TargetResolution,
  featureId: string,
): ResolvedFeature | undefined =>
  resolution.features.find((item) => item.featureId === featureId);

const renderAntigravityManifest = (plugin: PluginSpec): string => {
  const { metadata } = plugin;
  // claim: antigravity-cli/plugins/validate-strict-and-plugin-env
  const manifest: Readonly<Record<string, unknown>> = {
    name: metadata.name,
    version: metadata.version,
    description: metadata.description,
    ...(metadata.author !== undefined ? { author: metadata.author } : {}),
    ...(metadata.homepage !== undefined ? { homepage: metadata.homepage } : {}),
    ...(metadata.repository !== undefined
      ? { repository: metadata.repository }
      : {}),
  };
  return `${JSON.stringify(manifest, null, 2)}\n`;
};

const renderStatuslineWrapper = (
  nodeBin: string,
  toolRelPath: string,
): string => {
  const template = fs.readFileSync(
    path.join(ADAPTER_RUNTIME_DIR, "statusline-wrapper.sh"),
    "utf8",
  );
  return template
    .replaceAll("@NODE_BIN@", nodeBin)
    .replaceAll("@TOOL_REL_PATH@", toolRelPath);
};

const renderAntigravityHooksJson = (
  pluginName: string,
  nodeBin: string,
  preInvocationEventName: string,
  preToolUseEventName: string,
  hasPromptHooks: boolean,
  hasSubagentGuards: boolean,
): string => {
  const command = `${nodeBin} ./scripts/hook-entry.mts`;
  const hookSet: Readonly<Record<string, unknown>> = {
    // claim: antigravity-cli/hooks/pre-invocation-system-message-and-user-markdown
    ...(hasPromptHooks
      ? {
          [preInvocationEventName]: [
            {
              type: "command",
              command,
              timeout: 10,
            },
          ],
        }
      : {}),
    // claim: antigravity-cli/hooks/pre-tool-use-invoke-subagent-overwrite
    ...(hasSubagentGuards
      ? {
          [preToolUseEventName]: [
            {
              matcher: "invoke_subagent",
              hooks: [
                {
                  type: "command",
                  command,
                  timeout: 10,
                },
              ],
            },
          ],
        }
      : {}),
  };
  return `${JSON.stringify({ [pluginName]: hookSet }, null, 2)}\n`;
};

const emitStatusSurface = (
  feature: StatusSurfaceDecl,
  resolved: ResolvedFeature,
  options: EmitOptions,
): Result<ReadonlyArray<EmittedFile>, BuildError> => {
  if (resolved.mode === "off") {
    return ok([]);
  }
  // claim: antigravity-cli/statusline/stdin-and-multiline-stdout
  if (
    resolved.mode === "fallback" &&
    resolved.fallbackId === "companion" &&
    feature.companionCommand !== undefined
  ) {
    const { binName, runtimeToolPath, runtimeSubdirs } =
      feature.companionCommand;
    const toolRelPath = path.posix.join("runtime", runtimeToolPath);
    const wrapperFile: EmittedFile = {
      relativePath: path.posix.join("bin", binName),
      kind: "text",
      content: renderStatuslineWrapper(options.nodeBin, toolRelPath),
      executable: true,
    };
    const fallbackSkillFiles: ReadonlyArray<EmittedFile> =
      feature.fallbackSkill !== undefined
        ? feature.fallbackSkill.files.map((asset) => ({
            relativePath: path.posix.join(
              "skills",
              feature.fallbackSkill?.skillName ?? "agentree",
              asset.relativePath,
            ),
            kind: "copy" as const,
            sourcePath: asset.sourcePath,
          }))
        : [];
    const runtimeFiles: ReadonlyArray<EmittedFile> =
      options.runtimeDir !== undefined
        ? [
            {
              relativePath: "runtime/package.json",
              kind: "text" as const,
              content: `${JSON.stringify({ private: true, type: "module" }, null, 2)}\n`,
            },
            ...runtimeSubdirs.map((subdir) => ({
              relativePath: path.posix.join("runtime", subdir),
              kind: "copyDir" as const,
              sourceDir: path.join(options.runtimeDir ?? "", subdir),
            })),
          ]
        : [];
    return ok([wrapperFile, ...fallbackSkillFiles, ...runtimeFiles]);
  }

  if (
    resolved.mode === "fallback" &&
    feature.fallbackSkill !== undefined &&
    resolved.fallbackId === feature.fallbackSkill.fallbackId
  ) {
    return ok(
      feature.fallbackSkill.files.map((asset) => ({
        relativePath: path.posix.join(
          "skills",
          feature.fallbackSkill?.skillName ?? "agentree",
          asset.relativePath,
        ),
        kind: "copy" as const,
        sourcePath: asset.sourcePath,
      })),
    );
  }

  return err({
    target: "antigravity-cli",
    featureId: feature.id,
    message: `Unsupported status surface resolution mode '${resolved.mode}' (${resolved.fallbackId ?? "no-fallback"})`,
    missingFlags: [],
  });
};

export const createAntigravityCliAdapter = (
  registry: HarnessRegistry,
): TargetAdapter => ({
  target: "antigravity-cli",
  emit: (
    plugin: PluginSpec,
    resolution: TargetResolution,
    options: EmitOptions,
  ): Result<ReadonlyArray<EmittedFile>, BuildError> => {
    const specResult = extractHarnessHookPluginSpec(
      registry,
      "antigravity-cli",
    );
    if (!specResult.ok) {
      return err({
        target: "antigravity-cli",
        featureId: plugin.metadata.name,
        message: specResult.error,
        missingFlags: [],
      });
    }
    const manifestPath = specResult.value.packaging.manifest;
    const hookFilePath = specResult.value.packaging.hookFilePath;
    const preInvocationEventName =
      specResult.value.events["model.before_call"]?.nativeName ?? null;
    const preToolUseEventName =
      specResult.value.events["tool.before_execute"]?.nativeName ?? null;
    if (
      manifestPath === null ||
      hookFilePath === null ||
      preInvocationEventName === null ||
      preToolUseEventName === null
    ) {
      return err({
        target: "antigravity-cli",
        featureId: plugin.metadata.name,
        message:
          "Registry entry for 'antigravity-cli' is missing required packaging paths or hook event names",
        missingFlags: [],
      });
    }

    const manifestFile: EmittedFile = {
      relativePath: manifestPath,
      kind: "text",
      content: renderAntigravityManifest(plugin),
    };

    const activePromptHooks = plugin.features.filter(
      (feature): feature is PromptHookDecl =>
        feature.kind === "onPrompt" &&
        findResolved(resolution, feature.id)?.mode !== "off",
    );

    const activeSubagentGuards = plugin.features.filter(
      (feature): feature is SubagentGuardDecl =>
        feature.kind === "guard" &&
        findResolved(resolution, feature.id)?.mode !== "off",
    );

    const hookRuntimeFiles: ReadonlyArray<EmittedFile> =
      activePromptHooks.length > 0 || activeSubagentGuards.length > 0
        ? (() => {
            const hookManifest: HookManifest = {
              pluginName: plugin.metadata.name,
              promptHooks: activePromptHooks.map((hook) => ({
                id: hook.id,
                oncePerConversation: hook.oncePerConversation,
                bundlePath: hook.contextAsset.bundlePath,
              })),
              subagentGuards: activeSubagentGuards.map((guard) => ({
                id: guard.id,
                bundlePath: guard.appendAsset.bundlePath,
              })),
            };
            const hooksJson: EmittedFile = {
              relativePath: hookFilePath,
              kind: "text",
              content: renderAntigravityHooksJson(
                plugin.metadata.name,
                options.nodeBin,
                preInvocationEventName,
                preToolUseEventName,
                activePromptHooks.length > 0,
                activeSubagentGuards.length > 0,
              ),
            };
            const protocolCopy: EmittedFile = {
              relativePath: "scripts/protocol.mts",
              kind: "copy",
              sourcePath: path.join(ADAPTER_SRC_DIR, "protocol.mts"),
            };
            const hookEntryCopy: EmittedFile = {
              relativePath: "scripts/hook-entry.mts",
              kind: "copy",
              sourcePath: path.join(ADAPTER_SRC_DIR, "hook-entry.mts"),
            };
            const hookManifestFile: EmittedFile = {
              relativePath: "scripts/hook-manifest.json",
              kind: "text",
              content: `${JSON.stringify(hookManifest, null, 2)}\n`,
            };
            const promptAssets: ReadonlyArray<EmittedFile> =
              activePromptHooks.map((hook) => ({
                relativePath: hook.contextAsset.bundlePath,
                kind: "copy" as const,
                sourcePath: hook.contextAsset.sourcePath,
              }));
            const guardAssets: ReadonlyArray<EmittedFile> =
              activeSubagentGuards.map((guard) => ({
                relativePath: guard.appendAsset.bundlePath,
                kind: "copy" as const,
                sourcePath: guard.appendAsset.sourcePath,
              }));
            return [
              hooksJson,
              protocolCopy,
              hookEntryCopy,
              hookManifestFile,
              ...promptAssets,
              ...guardAssets,
            ];
          })()
        : [];

    const featureResults = plugin.features.reduce<
      Result<ReadonlyArray<EmittedFile>, BuildError>
    >((acc, feature: FeatureDecl) => {
      if (!acc.ok) {
        return acc;
      }
      const resolved = findResolved(resolution, feature.id);
      if (resolved === undefined || resolved.mode === "off") {
        return acc;
      }
      switch (feature.kind) {
        case "skill":
          return ok([
            ...acc.value,
            ...feature.files.map((asset) => ({
              relativePath: path.posix.join(
                "skills",
                feature.skillName,
                asset.relativePath,
              ),
              kind: "copy" as const,
              sourcePath: asset.sourcePath,
            })),
          ]);
        case "onPrompt":
        case "guard":
        case "surface.receipt":
          return acc;
        case "surface.status": {
          const surfaceEmitted = emitStatusSurface(feature, resolved, options);
          return surfaceEmitted.ok
            ? ok([...acc.value, ...surfaceEmitted.value])
            : surfaceEmitted;
        }
        default: {
          const exhaustive: never = feature;
          return exhaustive;
        }
      }
    }, ok([]));

    if (!featureResults.ok) {
      return featureResults;
    }

    const allFiles = [
      manifestFile,
      ...hookRuntimeFiles,
      ...featureResults.value,
    ];
    const deduplicated = allFiles.reduce<ReadonlyArray<EmittedFile>>(
      (acc, file) =>
        acc.some((existing) => existing.relativePath === file.relativePath)
          ? acc
          : [...acc, file],
      [],
    );

    return ok(deduplicated);
  },
});

export const antigravityCliAdapter: TargetAdapter = createAntigravityCliAdapter(
  loadDefaultHarnessRegistryOrThrow(),
);

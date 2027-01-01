import fs from "node:fs";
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
import { type HookManifest } from "./protocol.ts";

export * from "./protocol.ts";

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

const renderNodeStatuslineWrapper = (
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

const renderExecStatuslineWrapper = (
  command: string,
  args: ReadonlyArray<string> | undefined,
): string => {
  const template = fs.readFileSync(
    path.join(ADAPTER_RUNTIME_DIR, "exec-wrapper.sh"),
    "utf8",
  );
  return template.replaceAll(
    "@EXEC_COMMAND@",
    formatShellCommand(command, args),
  );
};

const renderAntigravityHooksJson = (
  pluginName: string,
  spec: HarnessHookPluginSpec,
  nodeBin: string,
  preInvocationEventName: string,
  preToolUseEventName: string,
  declarativePromptHooks: ReadonlyArray<PromptHookDecl>,
  execPromptHooks: ReadonlyArray<PromptHookDecl>,
  declarativeSubagentGuards: ReadonlyArray<GuardDecl>,
  execGuards: ReadonlyArray<GuardDecl>,
): string => {
  const bundledCommand = `${nodeBin} ./scripts/hook-entry.mjs`;

  const preInvocationHandlers: ReadonlyArray<Readonly<Record<string, unknown>>> =
    [
      // claim: antigravity-cli/hooks/pre-invocation-system-message-and-user-markdown
      ...(declarativePromptHooks.length > 0
        ? [
            {
              type: "command",
              command: bundledCommand,
              timeout: 10,
            },
          ]
        : []),
      ...execPromptHooks.flatMap((hook) =>
        hook.action.kind === "exec"
          ? [
              {
                type: "command",
                command: formatShellCommand(
                  hook.action.executable.command,
                  hook.action.executable.args,
                ),
                timeout: hook.action.executable.timeoutSeconds ?? 10,
              },
            ]
          : [],
      ),
    ];

  const subagentMatchers = resolveToolMatcherNames(spec, "subagent");
  const declarativeSubagentMatcher = subagentMatchers[0] ?? "invoke_subagent";

  const preToolUseGroups: ReadonlyArray<Readonly<Record<string, unknown>>> = [
    // claim: antigravity-cli/hooks/pre-tool-use-invoke-subagent-overwrite
    ...(declarativeSubagentGuards.length > 0
      ? [
          {
            matcher: declarativeSubagentMatcher,
            hooks: [
              {
                type: "command",
                command: bundledCommand,
                timeout: 10,
              },
            ],
          },
        ]
      : []),
    ...execGuards.flatMap((guard) => {
      if (guard.action.kind !== "exec") {
        return [];
      }
      const matchers = resolveToolMatcherNames(spec, guard.operation);
      const matcher = matchers.length > 0 ? matchers.join("|") : "*";
      return [
        {
          matcher,
          hooks: [
            {
              type: "command",
              command: formatShellCommand(
                guard.action.executable.command,
                guard.action.executable.args,
              ),
              timeout: guard.action.executable.timeoutSeconds ?? 10,
            },
          ],
        },
      ];
    }),
  ];

  const hookSet: Readonly<Record<string, unknown>> = {
    ...(preInvocationHandlers.length > 0
      ? { [preInvocationEventName]: preInvocationHandlers }
      : {}),
    ...(preToolUseGroups.length > 0
      ? { [preToolUseEventName]: preToolUseGroups }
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
    const { binName, runtime } = feature.companionCommand;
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
            ...(asset.executable !== undefined
              ? { executable: asset.executable }
              : {}),
          }))
        : [];

    if (runtime.kind === "node") {
      const toolRelPath = path.posix.join("runtime", runtime.toolPath);
      const wrapperFile: EmittedFile = {
        relativePath: path.posix.join("bin", binName),
        kind: "text",
        content: renderNodeStatuslineWrapper(options.nodeBin, toolRelPath),
        executable: true,
      };
      const runtimeFiles: ReadonlyArray<EmittedFile> =
        options.runtimeDir !== undefined
          ? [
              {
                relativePath: "runtime/package.json",
                kind: "text" as const,
                content: `${JSON.stringify({ private: true, type: "module" }, null, 2)}\n`,
              },
              ...runtime.runtimeSubdirs.map((subdir) => ({
                relativePath: path.posix.join("runtime", subdir),
                kind: "copyDir" as const,
                sourceDir: path.join(options.runtimeDir ?? "", subdir),
              })),
            ]
          : [];
      return ok([wrapperFile, ...fallbackSkillFiles, ...runtimeFiles]);
    }

    const wrapperFile: EmittedFile = {
      relativePath: path.posix.join("bin", binName),
      kind: "text",
      content: renderExecStatuslineWrapper(runtime.command, runtime.args),
      executable: true,
    };
    const execAssets: ReadonlyArray<EmittedFile> = (runtime.assets ?? []).map(
      (asset) => ({
        relativePath: asset.relativePath,
        kind: "copy" as const,
        sourcePath: asset.sourcePath,
        ...(asset.executable !== undefined
          ? { executable: asset.executable }
          : {}),
      }),
    );
    return ok([wrapperFile, ...fallbackSkillFiles, ...execAssets]);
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
        ...(asset.executable !== undefined
          ? { executable: asset.executable }
          : {}),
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
    const declarativePromptHooks = activePromptHooks.filter(
      (hook) => hook.action.kind === "injectContext",
    );
    const execPromptHooks = activePromptHooks.filter(
      (hook) => hook.action.kind === "exec",
    );

    const activeGuards = plugin.features.filter(
      (feature): feature is GuardDecl =>
        feature.kind === "guard" &&
        findResolved(resolution, feature.id)?.mode !== "off",
    );
    const declarativeSubagentGuards = activeGuards.filter(
      (guard) =>
        guard.operation === "subagent" && guard.action.kind === "appendPrompt",
    );
    const execGuards = activeGuards.filter(
      (guard) => guard.action.kind === "exec",
    );

    const hasDeclarativeRuntime =
      declarativePromptHooks.length > 0 ||
      declarativeSubagentGuards.length > 0;
    const hasAnyHooks =
      hasDeclarativeRuntime ||
      execPromptHooks.length > 0 ||
      execGuards.length > 0;

    const hookRuntimeFiles: ReadonlyArray<EmittedFile> = hasAnyHooks
      ? (() => {
          const hooksJson: EmittedFile = {
            relativePath: hookFilePath,
            kind: "text",
            content: renderAntigravityHooksJson(
              plugin.metadata.name,
              specResult.value,
              options.nodeBin,
              preInvocationEventName,
              preToolUseEventName,
              declarativePromptHooks,
              execPromptHooks,
              declarativeSubagentGuards,
              execGuards,
            ),
          };
          const bundledRuntimeFiles: ReadonlyArray<EmittedFile> =
            hasDeclarativeRuntime
              ? (() => {
                  const hookManifest: HookManifest = {
                    pluginName: plugin.metadata.name,
                    promptHooks: declarativePromptHooks.flatMap((hook) =>
                      hook.action.kind === "injectContext"
                        ? [
                            {
                              id: hook.id,
                              oncePerConversation: hook.oncePerConversation,
                              bundlePath: hook.action.contextAsset.bundlePath,
                            },
                          ]
                        : [],
                    ),
                    subagentGuards: declarativeSubagentGuards.flatMap((guard) =>
                      guard.action.kind === "appendPrompt"
                        ? [
                            {
                              id: guard.id,
                              bundlePath: guard.action.appendAsset.bundlePath,
                            },
                          ]
                        : [],
                    ),
                  };
                  const hookBundle: EmittedFile = {
                    relativePath: "scripts/hook-entry.mjs",
                    kind: "bundleEsbuild",
                    entryPoint: path.join(ADAPTER_SRC_DIR, "hook-entry.ts"),
                  };
                  const hookManifestFile: EmittedFile = {
                    relativePath: "scripts/hook-manifest.json",
                    kind: "text",
                    content: `${JSON.stringify(hookManifest, null, 2)}\n`,
                  };
                  const promptAssets: ReadonlyArray<EmittedFile> =
                    declarativePromptHooks.flatMap((hook) =>
                      hook.action.kind === "injectContext"
                        ? [
                            {
                              relativePath: hook.action.contextAsset.bundlePath,
                              kind: "copy" as const,
                              sourcePath: hook.action.contextAsset.sourcePath,
                            },
                          ]
                        : [],
                    );
                  const guardAssets: ReadonlyArray<EmittedFile> =
                    declarativeSubagentGuards.flatMap((guard) =>
                      guard.action.kind === "appendPrompt"
                        ? [
                            {
                              relativePath: guard.action.appendAsset.bundlePath,
                              kind: "copy" as const,
                              sourcePath: guard.action.appendAsset.sourcePath,
                            },
                          ]
                        : [],
                    );
                  return [
                    hookBundle,
                    hookManifestFile,
                    ...promptAssets,
                    ...guardAssets,
                  ];
                })()
              : [];

          const execAssets: ReadonlyArray<EmittedFile> = [
            ...execPromptHooks.flatMap((hook) =>
              hook.action.kind === "exec"
                ? (hook.action.executable.assets ?? [])
                : [],
            ),
            ...execGuards.flatMap((guard) =>
              guard.action.kind === "exec"
                ? (guard.action.executable.assets ?? [])
                : [],
            ),
          ].map((asset) => ({
            relativePath: asset.relativePath,
            kind: "copy" as const,
            sourcePath: asset.sourcePath,
            ...(asset.executable !== undefined
              ? { executable: asset.executable }
              : {}),
          }));

          return [hooksJson, ...bundledRuntimeFiles, ...execAssets];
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
              ...(asset.executable !== undefined
                ? { executable: asset.executable }
                : {}),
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

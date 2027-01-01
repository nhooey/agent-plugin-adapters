import path from "node:path";
import {
  collectStandardFeatureFiles,
  createHarnessAdapter,
  filterActiveGuards,
  filterActivePromptHooks,
  formatJson,
  normalizeRelativeDotPath,
  optionalManifestMetadata,
  resolveNativeStatusUi,
} from "../../../src/adapter-base.ts";
import {
  type EmittedFile,
  type GuardDecl,
  type HarnessHookPluginSpec,
  type HarnessRegistry,
  loadDefaultHarnessRegistryOrThrow,
  ok,
  type PluginSpec,
  type PromptHookDecl,
  resolveToolMatcherNames,
  type TargetAdapter,
} from "../../../src/index.ts";

export * from "./protocol.ts";

const RUNTIME_DIR = path.resolve(import.meta.dirname, "..", "runtime");
const SHIM_SOURCE_PATH = path.join(RUNTIME_DIR, "shim.mjs");

const renderOpenCodePackageJson = (
  plugin: PluginSpec,
  entryPoint: string,
  typesEntry: string | undefined,
): string =>
  formatJson({
    name: plugin.metadata.name,
    version: plugin.metadata.version,
    description: plugin.metadata.description,
    type: "module",
    exports: {
      ".": normalizeRelativeDotPath(entryPoint),
    },
    ...(typesEntry !== undefined ? { types: typesEntry } : {}),
    ...optionalManifestMetadata(plugin.metadata, { includeKeywords: true }),
  });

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

export const createOpenCodeAdapter = (
  registry: HarnessRegistry,
): TargetAdapter =>
  createHarnessAdapter(registry, {
    target: "opencode",
    emitFiles: ({ plugin, resolution, options, spec, manifestPath }) => {
      const activeGuards = filterActiveGuards(plugin, resolution);
      const activePromptHooks = filterActivePromptHooks(plugin, resolution);
      const { entryModule: nativeEntryModule, typesEntry } =
        resolveNativeStatusUi(plugin, resolution);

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
              content: formatJson(
                buildShimConfig(plugin, spec, activeGuards, activePromptHooks),
              ),
            },
          ]
        : [];

      return ok([
        manifestFile,
        ...shimFiles,
        ...collectStandardFeatureFiles(plugin, resolution, options, "inProcess"),
      ]);
    },
  });

export const openCodeAdapter: TargetAdapter = createOpenCodeAdapter(
  loadDefaultHarnessRegistryOrThrow(),
);

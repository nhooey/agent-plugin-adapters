import {
  baseManifestMetadata,
  buildActiveCommandHooksSection,
  collectStandardFeatureFiles,
  createHarnessAdapter,
  formatJson,
  resolveNativeStatusUi,
} from "../../../src/adapter-base.ts";
import {
  type EmittedFile,
  type HarnessRegistry,
  loadDefaultHarnessRegistryOrThrow,
  ok,
  type PluginSpec,
  type TargetAdapter,
} from "../../../src/index.ts";
import { CLAUDE_EXTRA_TOOL_ALIASES } from "./protocol.ts";

export * from "./protocol.ts";

const renderClaudeManifest = (
  plugin: PluginSpec,
  typesEntry: string | undefined,
): string =>
  formatJson({
    ...baseManifestMetadata(plugin.metadata, { includeKeywords: true }),
    ...(typesEntry !== undefined ? { types: typesEntry } : {}),
  });

const renderClaudeHooksJson = (
  inProcessEntryModule: string | undefined,
  hooksSection: Readonly<Record<string, unknown>>,
): string | undefined => {
  const hasHooks = Object.keys(hooksSection).length > 0;
  if (inProcessEntryModule === undefined && !hasHooks) {
    return undefined;
  }
  return formatJson({
    ...(inProcessEntryModule !== undefined
      ? { modules: [inProcessEntryModule] }
      : {}),
    ...(hasHooks ? { hooks: hooksSection } : {}),
  });
};

export const createClaudeCodeAdapter = (
  registry: HarnessRegistry,
): TargetAdapter =>
  createHarnessAdapter(registry, {
    target: "claude-code",
    requireHookFilePath: true,
    emitFiles: ({
      plugin,
      resolution,
      options,
      spec,
      manifestPath,
      hookFilePath,
    }) => {
      const { entryModule: inProcessEntryModule, typesEntry } =
        resolveNativeStatusUi(plugin, resolution);

      const hooksSection = buildActiveCommandHooksSection(
        spec,
        plugin,
        resolution,
        CLAUDE_EXTRA_TOOL_ALIASES,
      );

      const manifestFile: EmittedFile = {
        relativePath: manifestPath,
        kind: "text",
        content: renderClaudeManifest(plugin, typesEntry),
      };

      const hooksContent = renderClaudeHooksJson(
        inProcessEntryModule,
        hooksSection,
      );
      const hooksFiles: ReadonlyArray<EmittedFile> =
        hooksContent !== undefined && hookFilePath !== null
          ? [
              {
                relativePath: hookFilePath,
                kind: "text",
                content: hooksContent,
              },
            ]
          : [];

      return ok([
        manifestFile,
        ...hooksFiles,
        ...collectStandardFeatureFiles(plugin, resolution, options, "inProcess"),
      ]);
    },
  });

export const claudeCodeAdapter: TargetAdapter = createClaudeCodeAdapter(
  loadDefaultHarnessRegistryOrThrow(),
);

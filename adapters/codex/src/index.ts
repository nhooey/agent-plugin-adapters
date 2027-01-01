import {
  baseManifestMetadata,
  buildActiveCommandHooksSection,
  collectStandardFeatureFiles,
  createHarnessAdapter,
  formatJson,
  normalizeRelativeDotPath,
} from "../../../src/adapter-base.ts";
import {
  type EmittedFile,
  type HarnessRegistry,
  loadDefaultHarnessRegistryOrThrow,
  ok,
  type PluginSpec,
  type TargetAdapter,
} from "../../../src/index.ts";
import { CODEX_EXTRA_TOOL_ALIASES } from "./protocol.ts";

export * from "./protocol.ts";

const renderCodexManifest = (
  plugin: PluginSpec,
  hookFilePath: string | undefined,
  hasSkills: boolean,
): string =>
  formatJson({
    ...baseManifestMetadata(plugin.metadata, { includeKeywords: true }),
    ...(hasSkills ? { skills: "./skills" } : {}),
    ...(hookFilePath !== undefined
      ? { hooks: normalizeRelativeDotPath(hookFilePath) }
      : {}),
  });

export const createCodexAdapter = (
  registry: HarnessRegistry,
): TargetAdapter =>
  createHarnessAdapter(registry, {
    target: "codex",
    requireHookFilePath: true,
    emitFiles: ({
      plugin,
      resolution,
      options,
      spec,
      manifestPath,
      hookFilePath,
    }) => {
      const featureFiles = collectStandardFeatureFiles(
        plugin,
        resolution,
        options,
        "fallbackSkill",
      );
      const hasSkills = featureFiles.some((file) =>
        file.relativePath.startsWith("skills/"),
      );

      const hooksSection = buildActiveCommandHooksSection(
        spec,
        plugin,
        resolution,
        CODEX_EXTRA_TOOL_ALIASES,
      );
      const hasHooks = Object.keys(hooksSection).length > 0;
      const hooksFiles: ReadonlyArray<EmittedFile> =
        hasHooks && hookFilePath !== null
          ? [
              {
                relativePath: hookFilePath,
                kind: "text",
                content: formatJson({ hooks: hooksSection }),
              },
            ]
          : [];

      const manifestFile: EmittedFile = {
        relativePath: manifestPath,
        kind: "text",
        content: renderCodexManifest(
          plugin,
          hasHooks && hookFilePath !== null ? hookFilePath : undefined,
          hasSkills,
        ),
      };

      return ok([manifestFile, ...hooksFiles, ...featureFiles]);
    },
  });

export const codexAdapter: TargetAdapter = createCodexAdapter(
  loadDefaultHarnessRegistryOrThrow(),
);

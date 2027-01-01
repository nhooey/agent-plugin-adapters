import fs from "node:fs";
import path from "node:path";
import * as v from "valibot";
import { parseDocument } from "yaml";
import {
  CANONICAL_OPERATIONS,
  CAPABILITY_FLAGS,
  ELSE_POLICIES,
  err,
  ok,
  type BundledAsset,
  type CapabilityRequirement,
  type CompanionCommandSpec,
  type ExecutableCommand,
  type FeatureDecl,
  type PluginMetadata,
  type PluginSpec,
  type Result,
  toPluginName,
} from "./types.ts";

const CapabilityFlagSchema = v.picklist(CAPABILITY_FLAGS);
const CanonicalOperationSchema = v.picklist(CANONICAL_OPERATIONS);
const ElsePolicySchema = v.picklist(ELSE_POLICIES);

const FallbackBranchSchema = v.strictObject({
  id: v.pipe(v.string(), v.minLength(1)),
  requires: v.array(CapabilityFlagSchema),
});

const CapabilityRequirementSchema = v.strictObject({
  requires: v.array(CapabilityFlagSchema),
  fallbacks: v.optional(v.array(FallbackBranchSchema)),
  else: v.optional(ElsePolicySchema),
});

const BundledAssetSchema = v.strictObject({
  relativePath: v.pipe(v.string(), v.minLength(1)),
  sourcePath: v.pipe(v.string(), v.minLength(1)),
  executable: v.optional(v.boolean()),
});

const BundlePathAssetSchema = v.strictObject({
  bundlePath: v.pipe(v.string(), v.minLength(1)),
  sourcePath: v.pipe(v.string(), v.minLength(1)),
});

const ExecutableCommandSchema = v.strictObject({
  command: v.pipe(v.string(), v.minLength(1)),
  args: v.optional(v.array(v.string())),
  timeoutSeconds: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1))),
  assets: v.optional(v.array(BundledAssetSchema)),
});

const PromptHookActionSchema = v.variant("kind", [
  v.strictObject({
    kind: v.literal("injectContext"),
    contextAsset: BundlePathAssetSchema,
  }),
  v.strictObject({
    kind: v.literal("exec"),
    executable: ExecutableCommandSchema,
  }),
]);

const GuardActionSchema = v.variant("kind", [
  v.strictObject({
    kind: v.literal("appendPrompt"),
    appendAsset: BundlePathAssetSchema,
  }),
  v.strictObject({
    kind: v.literal("exec"),
    executable: ExecutableCommandSchema,
  }),
]);

const CompanionRuntimeSchema = v.variant("kind", [
  v.strictObject({
    kind: v.literal("node"),
    toolPath: v.pipe(v.string(), v.minLength(1)),
    runtimeSubdirs: v.array(v.pipe(v.string(), v.minLength(1))),
  }),
  v.strictObject({
    kind: v.literal("exec"),
    command: v.pipe(v.string(), v.minLength(1)),
    args: v.optional(v.array(v.string())),
    assets: v.optional(v.array(BundledAssetSchema)),
  }),
]);

const FeatureDeclSchema = v.variant("kind", [
  v.strictObject({
    kind: v.literal("skill"),
    id: v.pipe(v.string(), v.minLength(1)),
    skillName: v.pipe(v.string(), v.minLength(1)),
    files: v.pipe(v.array(BundledAssetSchema), v.minLength(1)),
    capability: CapabilityRequirementSchema,
  }),
  v.strictObject({
    kind: v.literal("onPrompt"),
    id: v.pipe(v.string(), v.minLength(1)),
    oncePerConversation: v.boolean(),
    action: PromptHookActionSchema,
    capability: CapabilityRequirementSchema,
  }),
  v.strictObject({
    kind: v.literal("guard"),
    id: v.pipe(v.string(), v.minLength(1)),
    operation: CanonicalOperationSchema,
    action: GuardActionSchema,
    capability: CapabilityRequirementSchema,
  }),
  v.strictObject({
    kind: v.literal("surface.status"),
    id: v.pipe(v.string(), v.minLength(1)),
    inProcessUi: v.optional(
      v.strictObject({
        entryModule: v.pipe(v.string(), v.minLength(1)),
        typesEntry: v.optional(v.pipe(v.string(), v.minLength(1))),
        runtimeSubdirs: v.array(v.pipe(v.string(), v.minLength(1))),
      }),
    ),
    companionCommand: v.optional(
      v.strictObject({
        binName: v.pipe(v.string(), v.minLength(1)),
        runtime: CompanionRuntimeSchema,
      }),
    ),
    fallbackSkill: v.optional(
      v.strictObject({
        fallbackId: v.pipe(v.string(), v.minLength(1)),
        skillName: v.pipe(v.string(), v.minLength(1)),
        files: v.pipe(v.array(BundledAssetSchema), v.minLength(1)),
      }),
    ),
    capability: CapabilityRequirementSchema,
  }),
  v.strictObject({
    kind: v.literal("surface.receipt"),
    id: v.pipe(v.string(), v.minLength(1)),
    capability: CapabilityRequirementSchema,
  }),
]);

export const PluginYamlSchema = v.strictObject({
  name: v.pipe(v.string(), v.minLength(1)),
  version: v.pipe(v.string(), v.minLength(1)),
  description: v.pipe(v.string(), v.minLength(1)),
  author: v.optional(
    v.strictObject({
      name: v.pipe(v.string(), v.minLength(1)),
      url: v.optional(v.pipe(v.string(), v.minLength(1))),
    }),
  ),
  homepage: v.optional(v.pipe(v.string(), v.minLength(1))),
  repository: v.optional(v.pipe(v.string(), v.minLength(1))),
  keywords: v.optional(v.array(v.pipe(v.string(), v.minLength(1)))),
  features: v.array(FeatureDeclSchema),
});

type RawPluginYaml = v.InferOutput<typeof PluginYamlSchema>;
type RawBundledAsset = v.InferOutput<typeof BundledAssetSchema>;
type RawExecutableCommand = v.InferOutput<typeof ExecutableCommandSchema>;
type RawCapability = v.InferOutput<typeof CapabilityRequirementSchema>;
type RawFeature = v.InferOutput<typeof FeatureDeclSchema>;

const resolveAssetPath = (baseDir: string, sourcePath: string): string =>
  path.isAbsolute(sourcePath) ? sourcePath : path.resolve(baseDir, sourcePath);

const normalizeAsset = (
  baseDir: string,
  asset: RawBundledAsset,
): BundledAsset => ({
  relativePath: asset.relativePath,
  sourcePath: resolveAssetPath(baseDir, asset.sourcePath),
  ...(asset.executable !== undefined ? { executable: asset.executable } : {}),
});

const normalizeExecutable = (
  baseDir: string,
  exec: RawExecutableCommand,
): ExecutableCommand => ({
  command: exec.command,
  ...(exec.args !== undefined ? { args: exec.args } : {}),
  ...(exec.timeoutSeconds !== undefined
    ? { timeoutSeconds: exec.timeoutSeconds }
    : {}),
  ...(exec.assets !== undefined
    ? { assets: exec.assets.map((asset) => normalizeAsset(baseDir, asset)) }
    : {}),
});

const normalizeCapability = (raw: RawCapability): CapabilityRequirement => ({
  requires: raw.requires,
  ...(raw.fallbacks !== undefined ? { fallbacks: raw.fallbacks } : {}),
  ...(raw.else !== undefined ? { else: raw.else } : {}),
});

const normalizeCompanion = (
  baseDir: string,
  raw: {
    readonly binName: string;
    readonly runtime: v.InferOutput<typeof CompanionRuntimeSchema>;
  },
): CompanionCommandSpec => ({
  binName: raw.binName,
  runtime:
    raw.runtime.kind === "node"
      ? {
          kind: "node",
          toolPath: raw.runtime.toolPath,
          runtimeSubdirs: raw.runtime.runtimeSubdirs,
        }
      : {
          kind: "exec",
          command: raw.runtime.command,
          ...(raw.runtime.args !== undefined ? { args: raw.runtime.args } : {}),
          ...(raw.runtime.assets !== undefined
            ? {
                assets: raw.runtime.assets.map((asset) =>
                  normalizeAsset(baseDir, asset),
                ),
              }
            : {}),
        },
});

const normalizeFeature = (
  baseDir: string,
  feature: RawFeature,
): FeatureDecl => {
  const capability = normalizeCapability(feature.capability);
  switch (feature.kind) {
    case "skill":
      return {
        kind: "skill",
        id: feature.id,
        skillName: feature.skillName,
        files: feature.files.map((asset) => normalizeAsset(baseDir, asset)),
        capability,
      };
    case "onPrompt":
      return {
        kind: "onPrompt",
        id: feature.id,
        oncePerConversation: feature.oncePerConversation,
        action:
          feature.action.kind === "injectContext"
            ? {
                kind: "injectContext",
                contextAsset: {
                  bundlePath: feature.action.contextAsset.bundlePath,
                  sourcePath: resolveAssetPath(
                    baseDir,
                    feature.action.contextAsset.sourcePath,
                  ),
                },
              }
            : {
                kind: "exec",
                executable: normalizeExecutable(
                  baseDir,
                  feature.action.executable,
                ),
              },
        capability,
      };
    case "guard":
      return {
        kind: "guard",
        id: feature.id,
        operation: feature.operation,
        action:
          feature.action.kind === "appendPrompt"
            ? {
                kind: "appendPrompt",
                appendAsset: {
                  bundlePath: feature.action.appendAsset.bundlePath,
                  sourcePath: resolveAssetPath(
                    baseDir,
                    feature.action.appendAsset.sourcePath,
                  ),
                },
              }
            : {
                kind: "exec",
                executable: normalizeExecutable(
                  baseDir,
                  feature.action.executable,
                ),
              },
        capability,
      };
    case "surface.status":
      return {
        kind: "surface.status",
        id: feature.id,
        ...(feature.inProcessUi !== undefined
          ? {
              inProcessUi: {
                entryModule: feature.inProcessUi.entryModule,
                ...(feature.inProcessUi.typesEntry !== undefined
                  ? { typesEntry: feature.inProcessUi.typesEntry }
                  : {}),
                runtimeSubdirs: feature.inProcessUi.runtimeSubdirs,
              },
            }
          : {}),
        ...(feature.companionCommand !== undefined
          ? {
              companionCommand: normalizeCompanion(
                baseDir,
                feature.companionCommand,
              ),
            }
          : {}),
        ...(feature.fallbackSkill !== undefined
          ? {
              fallbackSkill: {
                fallbackId: feature.fallbackSkill.fallbackId,
                skillName: feature.fallbackSkill.skillName,
                files: feature.fallbackSkill.files.map((asset) =>
                  normalizeAsset(baseDir, asset),
                ),
              },
            }
          : {}),
        capability,
      };
    case "surface.receipt":
      return {
        kind: "surface.receipt",
        id: feature.id,
        capability,
      };
    default: {
      const exhaustive: never = feature;
      return exhaustive;
    }
  }
};

const formatValibotIssues = (
  issues: ReadonlyArray<v.BaseIssue<unknown>>,
): string =>
  issues
    .map((issue) => {
      const issuePath =
        issue.path !== undefined
          ? issue.path
              .map((segment) => String(segment.key))
              .filter((segment) => segment.length > 0)
              .join(".")
          : "";
      return issuePath.length > 0
        ? `[${issuePath}] ${issue.message}`
        : issue.message;
    })
    .join("; ");

const toPluginSpec = (
  raw: RawPluginYaml,
  baseDir: string,
): Result<PluginSpec, string> => {
  const parsedName = toPluginName(raw.name);
  if (!parsedName.ok) {
    return parsedName;
  }
  const metadata: PluginMetadata = {
    name: parsedName.value,
    version: raw.version,
    description: raw.description,
    ...(raw.author !== undefined
      ? {
          author: {
            name: raw.author.name,
            ...(raw.author.url !== undefined ? { url: raw.author.url } : {}),
          },
        }
      : {}),
    ...(raw.homepage !== undefined ? { homepage: raw.homepage } : {}),
    ...(raw.repository !== undefined ? { repository: raw.repository } : {}),
    ...(raw.keywords !== undefined ? { keywords: raw.keywords } : {}),
  };
  return ok({
    metadata,
    features: raw.features.map((feature) => normalizeFeature(baseDir, feature)),
  });
};

export const parsePluginYaml = (
  rawYaml: string,
  baseDir: string,
): Result<PluginSpec, string> => {
  const doc = parseDocument(rawYaml);
  if (doc.errors.length > 0) {
    return err(
      `YAML parse error: ${doc.errors.map((e) => e.message).join("; ")}`,
    );
  }
  const validated = v.safeParse(PluginYamlSchema, doc.toJS());
  if (!validated.success) {
    return err(`Invalid plugin YAML: ${formatValibotIssues(validated.issues)}`);
  }
  return toPluginSpec(validated.output, baseDir);
};

export const loadPluginYaml = (
  yamlPath: string,
): Result<PluginSpec, string> => {
  try {
    const resolvedPath = path.resolve(yamlPath);
    const raw = fs.readFileSync(resolvedPath, "utf8");
    return parsePluginYaml(raw, path.dirname(resolvedPath));
  } catch (error) {
    return err(
      `Failed to read plugin YAML '${yamlPath}': ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
};

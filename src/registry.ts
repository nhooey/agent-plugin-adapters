import fs from "node:fs";
import { err, ok, type Result } from "./types.ts";

export const REGISTRY_ADAPTER_TARGETS = [
  "antigravity-cli",
  "claude-code",
  "codex",
  "opencode",
] as const;

export type RegistryAdapterTarget = (typeof REGISTRY_ADAPTER_TARGETS)[number];

export type HarnessFailPolicy = {
  readonly defaultPolicy: string;
  readonly byScope?: Readonly<Record<string, string>>;
};

export type HarnessWireProtocol = {
  readonly transport: string;
  readonly blockSignal: string;
  readonly input: string;
  readonly output: string;
};

export type HarnessWireSchema = {
  readonly envelopeStyle: string;
  readonly exitCodeBlock: number | null;
  readonly askFallback?: string;
  readonly verdictMap: Readonly<Record<string, string>>;
};

export type HarnessExecutionModel = {
  readonly configFiles: ReadonlyArray<string>;
  readonly configShapes: ReadonlyArray<string>;
  readonly handlerTypes: ReadonlyArray<string>;
  readonly hookEnvVars: Readonly<Record<string, string>>;
  readonly matcherModel: string | null;
  readonly failPolicy: HarnessFailPolicy;
  readonly timeoutConfigurable: boolean;
  readonly defaultTimeoutSeconds: number | null;
  readonly wireProtocol: HarnessWireProtocol;
  readonly wireSchema?: HarnessWireSchema;
};

export type HarnessLifecycleEventSpec = {
  readonly nativeName: string | null;
  readonly verificationStatus: string;
  readonly capabilities: ReadonlyArray<string>;
  readonly decisionEncodings: Readonly<Record<string, string>>;
};

export type HarnessToolEntry = {
  readonly nativeName: string;
  readonly argumentPaths: Readonly<Record<string, string>>;
};

export type HarnessToolMappingSpec = {
  readonly verificationStatus: string;
  readonly mappings: ReadonlyArray<HarnessToolEntry>;
};

export type HarnessPluginPackaging = {
  readonly manifest: string | null;
  readonly manifestFormat: string | null;
  readonly hookFilePath: string | null;
  readonly activationScopes: ReadonlyArray<string>;
  readonly agentPluginsStandard: boolean | string | null;
  readonly marketplace: boolean | null;
};

export type HarnessHookPluginSpec = {
  readonly harness: RegistryAdapterTarget;
  readonly executionModel: HarnessExecutionModel;
  readonly events: Readonly<Record<string, HarnessLifecycleEventSpec>>;
  readonly tools: Readonly<Record<string, HarnessToolMappingSpec>>;
  readonly hookToolAliases: Readonly<Record<string, ReadonlyArray<string>>>;
  readonly packaging: HarnessPluginPackaging;
  readonly surfaces: Readonly<Record<string, string>>;
  readonly ui: Readonly<Record<string, string>>;
  readonly transcriptStores: Readonly<Record<string, string>>;
  readonly transcriptElements: Readonly<Record<string, string>>;
};

export type HarnessRegistry = {
  readonly schemaVersion: number;
  readonly canonical: Readonly<Record<string, unknown>>;
  readonly harnesses: Readonly<
    Record<string, Readonly<Record<string, unknown>>>
  >;
  readonly experiments: Readonly<Record<string, unknown>>;
};

const isRecord = (
  value: unknown,
): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const asStringArray = (value: unknown): ReadonlyArray<string> =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];

const asStringRecord = (value: unknown): Readonly<Record<string, string>> =>
  isRecord(value)
    ? Object.fromEntries(
        Object.entries(value).filter(
          (pair): pair is [string, string] => typeof pair[1] === "string",
        ),
      )
    : {};

const asStringArrayRecord = (
  value: unknown,
): Readonly<Record<string, ReadonlyArray<string>>> =>
  isRecord(value)
    ? Object.fromEntries(
        Object.entries(value).map(([key, entry]) => [
          key,
          asStringArray(entry),
        ]),
      )
    : {};

const extractWireSchema = (value: unknown): HarnessWireSchema | undefined => {
  if (!isRecord(value)) {
    return undefined;
  }
  const envelopeStyle = asStringOrNull(value["envelope_style"]);
  if (envelopeStyle === null) {
    return undefined;
  }
  const askFallback = asStringOrNull(value["ask_fallback"]);
  return {
    envelopeStyle,
    exitCodeBlock: asNumberOrNull(value["exit_code_block"]),
    ...(askFallback !== null ? { askFallback } : {}),
    verdictMap: asStringRecord(value["verdict_map"]),
  };
};

const asStringOrNull = (value: unknown): string | null =>
  typeof value === "string" ? value : null;

const asBooleanOrNull = (value: unknown): boolean | null =>
  typeof value === "boolean" ? value : null;

const asBooleanOrStringOrNull = (value: unknown): boolean | string | null =>
  typeof value === "boolean" || typeof value === "string" ? value : null;

const asNumberOrNull = (value: unknown): number | null =>
  typeof value === "number" ? value : null;

const extractVerificationStatusMap = (
  value: unknown,
): Readonly<Record<string, string>> =>
  isRecord(value)
    ? Object.fromEntries(
        Object.entries(value).flatMap(([key, entry]) => {
          if (!isRecord(entry)) {
            return [];
          }
          const status = asStringOrNull(entry["verification_status"]);
          return status !== null ? [[key, status] as const] : [];
        }),
      )
    : {};

const extractLifecycleEvents = (
  value: unknown,
): Readonly<Record<string, HarnessLifecycleEventSpec>> =>
  isRecord(value)
    ? Object.fromEntries(
        Object.entries(value).flatMap(([key, entry]) => {
          if (!isRecord(entry)) {
            return [];
          }
          return [
            [
              key,
              {
                nativeName: asStringOrNull(entry["native_name"]),
                verificationStatus:
                  asStringOrNull(entry["verification_status"]) ?? "unverified",
                capabilities: asStringArray(entry["capabilities"]),
                decisionEncodings: asStringRecord(entry["decision_encodings"]),
              },
            ] as const,
          ];
        }),
      )
    : {};

const extractToolMappings = (
  value: unknown,
): Readonly<Record<string, HarnessToolMappingSpec>> =>
  isRecord(value)
    ? Object.fromEntries(
        Object.entries(value).flatMap(([key, entry]) => {
          if (!isRecord(entry)) {
            return [];
          }
          const rawMappings = Array.isArray(entry["mappings"])
            ? entry["mappings"]
            : [];
          const mappings: ReadonlyArray<HarnessToolEntry> = rawMappings.flatMap(
            (item) => {
              if (!isRecord(item)) {
                return [];
              }
              const nativeName = asStringOrNull(item["native_name"]);
              return nativeName !== null
                ? [
                    {
                      nativeName,
                      argumentPaths: asStringRecord(item["argument_paths"]),
                    },
                  ]
                : [];
            },
          );
          return [
            [
              key,
              {
                verificationStatus:
                  asStringOrNull(entry["verification_status"]) ?? "unverified",
                mappings,
              },
            ] as const,
          ];
        }),
      )
    : {};

export const parseHarnessRegistry = (
  raw: unknown,
): Result<HarnessRegistry, string> => {
  if (!isRecord(raw)) {
    return err("Registry JSON root must be an object");
  }
  const schemaVersion = raw["schema_version"];
  if (typeof schemaVersion !== "number") {
    return err("Registry JSON missing numeric 'schema_version'");
  }
  const canonical = raw["canonical"];
  const harnesses = raw["harnesses"];
  const experiments = raw["experiments"];
  if (!isRecord(canonical) || !isRecord(harnesses)) {
    return err("Registry JSON must contain 'canonical' and 'harnesses' objects");
  }
  const invalidHarness = Object.entries(harnesses).find(
    ([, entry]) => !isRecord(entry),
  );
  if (invalidHarness !== undefined) {
    return err(`Registry harness entry '${invalidHarness[0]}' must be an object`);
  }
  const harnessMap: Readonly<Record<string, Readonly<Record<string, unknown>>>> =
    Object.fromEntries(
      Object.entries(harnesses).filter(
        (pair): pair is [string, Readonly<Record<string, unknown>>] =>
          isRecord(pair[1]),
      ),
    );
  return ok({
    schemaVersion,
    canonical,
    harnesses: harnessMap,
    experiments: isRecord(experiments) ? experiments : {},
  });
};

export const resolveDefaultRegistryPath = (
  env: Readonly<Record<string, string | undefined>>,
): Result<string, string> => {
  const registryPath = env["AGENT_HARNESS_SPECS_REGISTRY"];
  return registryPath !== undefined && registryPath.length > 0
    ? ok(registryPath)
    : err(
        "AGENT_HARNESS_SPECS_REGISTRY is not set; run inside the Nix dev shell, plugin-build, or pass an explicit HarnessRegistry",
      );
};

export const loadHarnessRegistry = (
  registryJsonPath: string,
): Result<HarnessRegistry, string> => {
  try {
    const raw = fs.readFileSync(registryJsonPath, "utf8");
    return parseHarnessRegistry(JSON.parse(raw));
  } catch (error) {
    return err(
      `Failed to load registry from '${registryJsonPath}': ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
};

export const loadDefaultHarnessRegistry = (
  env: Readonly<Record<string, string | undefined>> = process.env,
): Result<HarnessRegistry, string> => {
  const resolved = resolveDefaultRegistryPath(env);
  return resolved.ok ? loadHarnessRegistry(resolved.value) : resolved;
};

export const loadDefaultHarnessRegistryOrThrow = (
  env: Readonly<Record<string, string | undefined>> = process.env,
): HarnessRegistry => {
  const loaded = loadDefaultHarnessRegistry(env);
  if (!loaded.ok) {
    throw new Error(loaded.error);
  }
  return loaded.value;
};

export const extractHarnessHookPluginSpec = (
  registry: HarnessRegistry,
  target: RegistryAdapterTarget,
): Result<HarnessHookPluginSpec, string> => {
  const entry = registry.harnesses[target];
  if (entry === undefined) {
    return err(`Harness '${target}' not found in registry`);
  }
  const lifecycle = entry["lifecycle"];
  const plugins = entry["plugins"];
  const observability = entry["observability"];
  const toolsSection = entry["tools"];
  if (!isRecord(lifecycle) || !isRecord(plugins)) {
    return err(
      `Harness '${target}' missing 'lifecycle' or 'plugins' section in registry`,
    );
  }
  const exec = lifecycle["execution_model"];
  const packaging = plugins["packaging"];
  if (!isRecord(exec) || !isRecord(packaging)) {
    return err(
      `Harness '${target}' missing 'lifecycle.execution_model' or 'plugins.packaging'`,
    );
  }

  const rawFailPolicy = isRecord(exec["fail_policy"]) ? exec["fail_policy"] : {};
  const rawByScope = isRecord(rawFailPolicy["by_scope"])
    ? asStringRecord(rawFailPolicy["by_scope"])
    : undefined;

  const rawTimeouts = isRecord(exec["timeout_defaults"])
    ? exec["timeout_defaults"]
    : {};
  const rawWire = isRecord(exec["wire_protocol"]) ? exec["wire_protocol"] : {};
  const wireSchema = extractWireSchema(exec["wire_schema"]);

  const manifestEntry = isRecord(packaging["packaging.manifest"])
    ? packaging["packaging.manifest"]
    : {};
  const hookPathEntry = isRecord(packaging["packaging.hook_file_path"])
    ? packaging["packaging.hook_file_path"]
    : {};
  const scopesEntry = isRecord(packaging["packaging.activation_scopes"])
    ? packaging["packaging.activation_scopes"]
    : {};
  const standardEntry = isRecord(packaging["packaging.agent_plugins_standard"])
    ? packaging["packaging.agent_plugins_standard"]
    : {};
  const marketplaceEntry = isRecord(packaging["packaging.marketplace"])
    ? packaging["packaging.marketplace"]
    : {};

  return ok({
    harness: target,
    executionModel: {
      configFiles: asStringArray(exec["config_files"]),
      configShapes: asStringArray(exec["config_shapes"]),
      handlerTypes: asStringArray(exec["handler_types"]),
      hookEnvVars: asStringRecord(exec["hook_env_vars"]),
      matcherModel: asStringOrNull(exec["matcher_model"]),
      failPolicy: {
        defaultPolicy: asStringOrNull(rawFailPolicy["default"]) ?? "unknown",
        ...(rawByScope !== undefined ? { byScope: rawByScope } : {}),
      },
      timeoutConfigurable: rawTimeouts["configurable"] === true,
      defaultTimeoutSeconds: asNumberOrNull(rawTimeouts["default_seconds"]),
      wireProtocol: {
        transport: asStringOrNull(rawWire["transport"]) ?? "unknown",
        blockSignal: asStringOrNull(rawWire["block_signal"]) ?? "",
        input: asStringOrNull(rawWire["input"]) ?? "",
        output: asStringOrNull(rawWire["output"]) ?? "",
      },
      ...(wireSchema !== undefined ? { wireSchema } : {}),
    },
    events: extractLifecycleEvents(lifecycle["events"]),
    tools: isRecord(toolsSection)
      ? extractToolMappings(toolsSection["tools"])
      : {},
    hookToolAliases: isRecord(toolsSection)
      ? asStringArrayRecord(toolsSection["hook_tool_aliases"])
      : {},
    packaging: {
      manifest: asStringOrNull(manifestEntry["value"]),
      manifestFormat: asStringOrNull(manifestEntry["format"]),
      hookFilePath: asStringOrNull(hookPathEntry["value"]),
      activationScopes: asStringArray(scopesEntry["scopes"]),
      agentPluginsStandard: asBooleanOrStringOrNull(standardEntry["value"]),
      marketplace: asBooleanOrNull(marketplaceEntry["value"]),
    },
    surfaces: extractVerificationStatusMap(plugins["surfaces"]),
    ui: isRecord(observability)
      ? extractVerificationStatusMap(observability["ui"])
      : {},
    transcriptStores: isRecord(observability)
      ? extractVerificationStatusMap(observability["transcript_stores"])
      : {},
    transcriptElements: isRecord(observability)
      ? extractVerificationStatusMap(observability["transcript_elements"])
      : {},
  });
};

export const extractAllHarnessHookPluginSpecs = (
  registry: HarnessRegistry,
  targets: ReadonlyArray<RegistryAdapterTarget> = REGISTRY_ADAPTER_TARGETS,
): Result<
  Readonly<Record<RegistryAdapterTarget, HarnessHookPluginSpec>>,
  string
> => {
  const entries = targets.reduce<
    Result<
      ReadonlyArray<readonly [RegistryAdapterTarget, HarnessHookPluginSpec]>,
      string
    >
  >((acc, target) => {
    if (!acc.ok) {
      return acc;
    }
    const spec = extractHarnessHookPluginSpec(registry, target);
    return spec.ok ? ok([...acc.value, [target, spec.value] as const]) : spec;
  }, ok([]));

  return entries.ok
    ? ok(
        Object.fromEntries(entries.value) as Readonly<
          Record<RegistryAdapterTarget, HarnessHookPluginSpec>
        >,
      )
    : entries;
};

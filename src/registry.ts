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

export type HarnessExecutionModel = {
  readonly configFiles: ReadonlyArray<string>;
  readonly configShapes: ReadonlyArray<string>;
  readonly handlerTypes: ReadonlyArray<string>;
  readonly matcherModel: string | null;
  readonly failPolicy: HarnessFailPolicy;
  readonly timeoutConfigurable: boolean;
  readonly defaultTimeoutSeconds: number | null;
  readonly wireProtocol: HarnessWireProtocol;
};

export type HarnessPluginPackaging = {
  readonly manifest: string | null;
  readonly manifestFormat: string | null;
  readonly hookFilePath: string | null;
  readonly activationScopes: ReadonlyArray<string>;
  readonly agentPluginsStandard: boolean | null;
  readonly marketplace: boolean | null;
};

export type HarnessHookPluginSpec = {
  readonly harness: RegistryAdapterTarget;
  readonly executionModel: HarnessExecutionModel;
  readonly packaging: HarnessPluginPackaging;
};

export type HarnessRegistry = {
  readonly schemaVersion: number;
  readonly canonical: Readonly<Record<string, unknown>>;
  readonly harnesses: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
  readonly experiments: Readonly<Record<string, unknown>>;
};

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const asStringArray = (value: unknown): ReadonlyArray<string> =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];

const asStringOrNull = (value: unknown): string | null =>
  typeof value === "string" ? value : null;

const asBooleanOrNull = (value: unknown): boolean | null =>
  typeof value === "boolean" ? value : null;

const asNumberOrNull = (value: unknown): number | null =>
  typeof value === "number" ? value : null;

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
  const harnessMap: Record<string, Readonly<Record<string, unknown>>> = {};
  for (const [name, entry] of Object.entries(harnesses)) {
    if (!isRecord(entry)) {
      return err(`Registry harness entry '${name}' must be an object`);
    }
    harnessMap[name] = entry;
  }
  return ok({
    schemaVersion,
    canonical,
    harnesses: harnessMap,
    experiments: isRecord(experiments) ? experiments : {},
  });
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
    ? Object.fromEntries(
        Object.entries(rawFailPolicy["by_scope"]).filter(
          (pair): pair is [string, string] => typeof pair[1] === "string",
        ),
      )
    : undefined;

  const rawTimeouts = isRecord(exec["timeout_defaults"])
    ? exec["timeout_defaults"]
    : {};
  const rawWire = isRecord(exec["wire_protocol"]) ? exec["wire_protocol"] : {};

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
    },
    packaging: {
      manifest: asStringOrNull(manifestEntry["value"]),
      manifestFormat: asStringOrNull(manifestEntry["format"]),
      hookFilePath: asStringOrNull(hookPathEntry["value"]),
      activationScopes: asStringArray(scopesEntry["scopes"]),
      agentPluginsStandard: asBooleanOrNull(standardEntry["value"]),
      marketplace: asBooleanOrNull(marketplaceEntry["value"]),
    },
  });
};

export const extractAllHarnessHookPluginSpecs = (
  registry: HarnessRegistry,
  targets: ReadonlyArray<RegistryAdapterTarget> = REGISTRY_ADAPTER_TARGETS,
): Result<Readonly<Record<RegistryAdapterTarget, HarnessHookPluginSpec>>, string> => {
  const out: Partial<Record<RegistryAdapterTarget, HarnessHookPluginSpec>> = {};
  for (const target of targets) {
    const spec = extractHarnessHookPluginSpec(registry, target);
    if (!spec.ok) {
      return spec;
    }
    out[target] = spec.value;
  }
  return ok(out as Record<RegistryAdapterTarget, HarnessHookPluginSpec>);
};

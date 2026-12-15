import fs from "node:fs";
import path from "node:path";
import {
  dispatchAntigravityHookJson,
  type HookManifest,
  parseHookManifest,
} from "./protocol.mts";

const resolvePluginRoot = (
  env: Readonly<Record<string, string | undefined>>,
): string => {
  // claim: antigravity-cli/plugins/validate-strict-and-plugin-env
  const fromEnv = env["PLUGIN_ROOT"];
  return fromEnv !== undefined && fromEnv.length > 0
    ? fromEnv
    : path.resolve(import.meta.dirname, "..");
};

const loadAssets = (
  pluginRoot: string,
  manifest: HookManifest,
): Readonly<Record<string, string>> => {
  const bundlePaths = Array.from(
    new Set([
      ...manifest.promptHooks.map((hook) => hook.bundlePath),
      ...manifest.subagentGuards.map((guard) => guard.bundlePath),
    ]),
  );
  return Object.fromEntries(
    bundlePaths.map((bundlePath) => {
      const fullPath = path.join(pluginRoot, bundlePath);
      const content = fs.existsSync(fullPath)
        ? fs.readFileSync(fullPath, "utf8")
        : "";
      return [bundlePath, content] as const;
    }),
  );
};

const run = (): void => {
  const pluginRoot = resolvePluginRoot(process.env);
  const manifestPath = path.join(pluginRoot, "scripts", "hook-manifest.json");
  const rawManifest: unknown = JSON.parse(
    fs.readFileSync(manifestPath, "utf8"),
  );
  const manifestResult = parseHookManifest(rawManifest);
  if (!manifestResult.ok) {
    process.stdout.write("{}\n");
    return;
  }
  const rawStdin = fs.readFileSync(0, "utf8");
  const assets = loadAssets(pluginRoot, manifestResult.value);
  const output = dispatchAntigravityHookJson(
    rawStdin,
    manifestResult.value,
    assets,
  );
  process.stdout.write(output.ok ? output.value : "{}\n");
};

run();

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { antigravityCliAdapter } from "../../harnesses/antigravity-cli/adapter/src/index.ts";
import { claudeCodeAdapter } from "../../harnesses/claude-code/adapter/src/index.ts";
import {
  buildPluginBundles,
  type BuiltTargetBundle,
  type EmittedFile,
  err,
  isTargetId,
  ok,
  type PluginSpec,
  type Result,
  type TargetAdapter,
  type TargetId,
} from "./index.ts";

export const DEFAULT_ADAPTERS: ReadonlyArray<TargetAdapter> = [
  claudeCodeAdapter,
  antigravityCliAdapter,
];

type CliCommand = {
  readonly pluginModulePath: string;
  readonly outDir: string;
  readonly targets?: ReadonlyArray<TargetId>;
  readonly nodeBin: string;
  readonly runtimeDir?: string;
  readonly reportPath?: string;
};

export const parseCliArgs = (
  argv: ReadonlyArray<string>,
): Result<CliCommand, string> => {
  const parsed = parseArgs({
    args: [...argv],
    options: {
      out: { type: "string" },
      target: { type: "string", multiple: true },
      "node-bin": { type: "string" },
      "runtime-dir": { type: "string" },
      report: { type: "string" },
    },
    allowPositionals: true,
    strict: true,
  });

  const [subcommand, pluginModuleArg] = parsed.positionals;
  if (subcommand !== "build" || pluginModuleArg === undefined) {
    return err(
      "Usage: node sdk/src/cli.ts build <plugin-module.ts> --out <dir> [--target <id>] [--node-bin <path>] [--runtime-dir <dir>] [--report <file>]",
    );
  }
  const outDir = parsed.values.out;
  if (outDir === undefined || outDir.length === 0) {
    return err("Missing required --out <dir>");
  }

  const rawTargets = parsed.values.target;
  if (rawTargets !== undefined) {
    const invalid = rawTargets.find((candidate) => !isTargetId(candidate));
    if (invalid !== undefined) {
      return err(`Unknown target '${invalid}'`);
    }
  }
  const targets =
    rawTargets !== undefined ? rawTargets.filter(isTargetId) : undefined;
  const nodeBin = parsed.values["node-bin"] ?? "node";
  const runtimeDir = parsed.values["runtime-dir"];
  const reportPath = parsed.values.report;

  return ok({
    pluginModulePath: path.resolve(pluginModuleArg),
    outDir: path.resolve(outDir),
    nodeBin,
    ...(targets !== undefined ? { targets } : {}),
    ...(runtimeDir !== undefined
      ? { runtimeDir: path.resolve(runtimeDir) }
      : {}),
    ...(reportPath !== undefined
      ? { reportPath: path.resolve(reportPath) }
      : {}),
  });
};

const isPluginSpec = (value: unknown): value is PluginSpec =>
  typeof value === "object" &&
  value !== null &&
  "metadata" in value &&
  "features" in value &&
  Array.isArray((value as { readonly features: unknown }).features);

const loadPluginSpec = async (
  modulePath: string,
): Promise<Result<PluginSpec, string>> => {
  const imported: Record<string, unknown> = (await import(
    pathToFileURL(modulePath).href
  )) as Record<string, unknown>;
  const candidate = imported["default"] ?? imported["plugin"];
  return isPluginSpec(candidate)
    ? ok(candidate)
    : err(
        `Module '${modulePath}' must export a PluginSpec as 'default' or 'plugin'`,
      );
};

const writeEmittedFile = (targetOutDir: string, file: EmittedFile): void => {
  const destPath = path.join(targetOutDir, file.relativePath);
  fs.mkdirSync(path.dirname(destPath), { recursive: true });

  switch (file.kind) {
    case "copyDir":
      fs.cpSync(file.sourceDir, destPath, { recursive: true });
      return;
    case "copy":
      fs.copyFileSync(file.sourcePath, destPath);
      if (file.executable === true) {
        // u=rwx,go=rx
        fs.chmodSync(destPath, 0o755);
      }
      return;
    case "text":
      fs.writeFileSync(destPath, file.content, "utf8");
      if (file.executable === true) {
        // u=rwx,go=rx
        fs.chmodSync(destPath, 0o755);
      }
      return;
    default: {
      const exhaustive: never = file;
      return exhaustive;
    }
  }
};

export const materializeTargetBundle = (
  outRootDir: string,
  bundle: BuiltTargetBundle,
): string => {
  const targetDir = path.join(outRootDir, bundle.target);
  fs.mkdirSync(targetDir, { recursive: true });
  const dirCopies = bundle.files.filter((file) => file.kind === "copyDir");
  const singleFiles = bundle.files.filter((file) => file.kind !== "copyDir");
  dirCopies.forEach((file) => writeEmittedFile(targetDir, file));
  singleFiles.forEach((file) => writeEmittedFile(targetDir, file));
  return targetDir;
};

const main = async (): Promise<void> => {
  const parsed = parseCliArgs(process.argv.slice(2));
  if (!parsed.ok) {
    process.stderr.write(`${parsed.error}\n`);
    process.exit(1);
  }
  const cmd = parsed.value;
  const loaded = await loadPluginSpec(cmd.pluginModulePath);
  if (!loaded.ok) {
    process.stderr.write(`${loaded.error}\n`);
    process.exit(1);
  }
  const built = buildPluginBundles(
    loaded.value,
    DEFAULT_ADAPTERS,
    {
      nodeBin: cmd.nodeBin,
      ...(cmd.runtimeDir !== undefined ? { runtimeDir: cmd.runtimeDir } : {}),
    },
    cmd.targets,
  );
  if (!built.ok) {
    process.stderr.write(
      `[${built.error.target}:${built.error.featureId}] ${built.error.message}\n`,
    );
    process.exit(1);
  }

  const summary = built.value.map((bundle) => {
    const targetDir = materializeTargetBundle(cmd.outDir, bundle);
    return {
      target: bundle.target,
      outDir: targetDir,
      fileCount: bundle.files.length,
      features: bundle.resolution.features,
    };
  });

  if (cmd.reportPath !== undefined) {
    fs.mkdirSync(path.dirname(cmd.reportPath), { recursive: true });
    fs.writeFileSync(
      cmd.reportPath,
      `${JSON.stringify(summary, null, 2)}\n`,
      "utf8",
    );
  }
  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
};

const isDirectEntry =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) ===
    path.resolve(new URL(import.meta.url).pathname);

if (isDirectEntry) {
  await main();
}

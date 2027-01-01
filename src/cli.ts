import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { antigravityCliAdapter } from "../adapters/antigravity-cli/src/index.ts";
import { claudeCodeAdapter } from "../adapters/claude-code/src/index.ts";
import { codexAdapter } from "../adapters/codex/src/index.ts";
import { openCodeAdapter } from "../adapters/opencode/src/index.ts";
import {
  buildPluginBundles,
  type BuiltTargetBundle,
  type EmittedFile,
  err,
  isTargetId,
  loadPluginYaml,
  ok,
  type Result,
  type TargetAdapter,
  type TargetId,
} from "./index.ts";

export const DEFAULT_ADAPTERS: ReadonlyArray<TargetAdapter> = [
  claudeCodeAdapter,
  antigravityCliAdapter,
  codexAdapter,
  openCodeAdapter,
];

type CliCommand = {
  readonly pluginSpecPath: string;
  readonly outDir: string;
  readonly targets?: ReadonlyArray<TargetId>;
  readonly nodeBin: string;
  readonly esbuildBin?: string;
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
      "esbuild-bin": { type: "string" },
      "runtime-dir": { type: "string" },
      report: { type: "string" },
    },
    allowPositionals: true,
    strict: true,
  });

  const [subcommand, pluginSpecArg] = parsed.positionals;
  if (subcommand !== "build" || pluginSpecArg === undefined) {
    return err(
      "Usage: node src/cli.ts build <plugin.yaml> --out <dir> [--target <id>] [--node-bin <path>] [--esbuild-bin <path>] [--runtime-dir <dir>] [--report <file>]",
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
  const esbuildBin = parsed.values["esbuild-bin"];
  const runtimeDir = parsed.values["runtime-dir"];
  const reportPath = parsed.values.report;

  return ok({
    pluginSpecPath: path.resolve(pluginSpecArg),
    outDir: path.resolve(outDir),
    nodeBin,
    ...(esbuildBin !== undefined ? { esbuildBin } : {}),
    ...(targets !== undefined ? { targets } : {}),
    ...(runtimeDir !== undefined
      ? { runtimeDir: path.resolve(runtimeDir) }
      : {}),
    ...(reportPath !== undefined
      ? { reportPath: path.resolve(reportPath) }
      : {}),
  });
};

export type MaterializeOptions = {
  readonly esbuildBin?: string;
};

const resolveEsbuildBin = (options?: MaterializeOptions): string =>
  options?.esbuildBin ?? process.env["ESBUILD_BIN"] ?? "esbuild";

const writeEmittedFile = (
  targetOutDir: string,
  file: EmittedFile,
  options?: MaterializeOptions,
): void => {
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
    case "bundleEsbuild":
      execFileSync(
        resolveEsbuildBin(options),
        [
          file.entryPoint,
          "--bundle",
          "--format=esm",
          "--platform=node",
          `--outfile=${destPath}`,
        ],
        { stdio: "pipe" },
      );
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
  options?: MaterializeOptions,
): string => {
  const targetDir = path.join(outRootDir, bundle.target);
  fs.mkdirSync(targetDir, { recursive: true });
  const dirCopies = bundle.files.filter((file) => file.kind === "copyDir");
  const singleFiles = bundle.files.filter((file) => file.kind !== "copyDir");
  dirCopies.forEach((file) => writeEmittedFile(targetDir, file, options));
  singleFiles.forEach((file) => writeEmittedFile(targetDir, file, options));
  return targetDir;
};

const main = (): void => {
  const parsed = parseCliArgs(process.argv.slice(2));
  if (!parsed.ok) {
    process.stderr.write(`${parsed.error}\n`);
    process.exit(1);
  }
  const cmd = parsed.value;
  const loaded = loadPluginYaml(cmd.pluginSpecPath);
  if (!loaded.ok) {
    process.stderr.write(`${loaded.error}\n`);
    process.exit(1);
  }
  const built = buildPluginBundles(
    loaded.value,
    DEFAULT_ADAPTERS,
    {
      nodeBin: cmd.nodeBin,
      ...(cmd.esbuildBin !== undefined ? { esbuildBin: cmd.esbuildBin } : {}),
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

  const materializeOpts: MaterializeOptions =
    cmd.esbuildBin !== undefined ? { esbuildBin: cmd.esbuildBin } : {};

  const summary = built.value.map((bundle) => {
    const targetDir = materializeTargetBundle(
      cmd.outDir,
      bundle,
      materializeOpts,
    );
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
  main();
}

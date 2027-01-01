#!/usr/bin/env node
// Fixture statusLine command for Antigravity CLI runtime claims.

import fs from "node:fs";
import path from "node:path";

const isRecord = (value) =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const canonicalizeJson = (value) => {
  if (Array.isArray(value)) {
    return value.map(canonicalizeJson);
  }
  if (isRecord(value)) {
    return Object.fromEntries(
      Object.entries(value)
        .toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, entry]) => [key, canonicalizeJson(entry)]),
    );
  }
  return value;
};

const resolveOutDir = (args, env, payload) => {
  if (
    args.length >= 2 &&
    args[0] === "--out-dir" &&
    typeof args[1] === "string" &&
    args[1].length > 0
  ) {
    return args[1];
  }
  const envDir = env.AGY_PROBE_OUT_DIR ?? "";
  if (envDir.length > 0) {
    return envDir;
  }
  if (isRecord(payload)) {
    const cwd = payload.cwd;
    if (typeof cwd === "string" && cwd.includes("agy-probe-workspace")) {
      return path.join(cwd, "probe-out");
    }
  }
  return null;
};

const main = () => {
  const raw = fs.readFileSync(0, "utf8");
  const parsed = raw.trim().length > 0 ? JSON.parse(raw) : null;
  const outDir = resolveOutDir(process.argv.slice(2), process.env, parsed);
  if (outDir !== null) {
    const logPath = path.join(outDir, "statusline-events.jsonl");
    fs.mkdirSync(path.dirname(logPath), { recursive: true });
    fs.appendFileSync(
      logPath,
      `${JSON.stringify(canonicalizeJson({ payload: parsed, raw_len: raw.length }))}\n`,
      "utf8",
    );
  }
  process.stdout.write(
    "\x1b[32mPROBE_SL_ROW_1\x1b[0m\n\x1b[36mPROBE_SL_ROW_2\x1b[0m\n",
  );
};

main();

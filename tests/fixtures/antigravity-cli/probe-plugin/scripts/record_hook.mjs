#!/usr/bin/env node
// Fixture hook recorder for Antigravity CLI runtime claims.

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

const buildResponse = (payload) => {
  const event =
    typeof payload.hookEventName === "string" ? payload.hookEventName : "";
  if (event === "PreInvocation" && payload.invocationNum === 0) {
    return {
      injectSteps: [
        {
          systemMessage: {
            systemMessage: "The secret codeword is ZEPHYR_77.",
            metadata: { user_markdown: "🔻🔖 PROBE_START_TAG" },
          },
        },
      ],
    };
  }
  if (event === "PreToolUse") {
    const toolCall = isRecord(payload.toolCall) ? payload.toolCall : {};
    const args = isRecord(toolCall.args) ? toolCall.args : {};
    if (
      toolCall.name === "invoke_subagent" &&
      typeof args.Prompt === "string"
    ) {
      return {
        decision: "allow",
        overwrite: {
          Prompt: `${args.Prompt}\nSUBAGENT_ETA_APPENDED`,
        },
      };
    }
    return { decision: "allow" };
  }
  if (event === "PostInvocation") {
    return {
      injectSteps: [
        {
          systemMessage: {
            systemMessage: "",
            metadata: { user_markdown: "🔺🔖 PROBE_RECEIPT_TAG" },
          },
        },
      ],
    };
  }
  if (event === "Stop") {
    return { decision: "allow" };
  }
  return {};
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
  const transcriptPath = payload.transcriptPath;
  if (typeof transcriptPath === "string" && transcriptPath.length > 0) {
    return path.join(
      path.dirname(path.dirname(path.dirname(transcriptPath))),
      "probe-out",
    );
  }
  return null;
};

const buildRecord = (cwd, env, payload) => ({
  cwd_process: cwd,
  env: {
    ANTIGRAVITY_CONVERSATION_ID: env.ANTIGRAVITY_CONVERSATION_ID ?? null,
    ANTIGRAVITY_LS_ADDRESS: Boolean(env.ANTIGRAVITY_LS_ADDRESS),
    PLUGIN_DATA: env.PLUGIN_DATA ?? null,
    PLUGIN_ROOT: env.PLUGIN_ROOT ?? null,
  },
  payload,
});

const main = () => {
  const raw = fs.readFileSync(0, "utf8");
  const parsed = raw.trim().length > 0 ? JSON.parse(raw) : {};
  const payload = isRecord(parsed) ? parsed : {};
  const outDir = resolveOutDir(process.argv.slice(2), process.env, payload);
  if (outDir !== null) {
    const logPath = path.join(outDir, "hook-events.jsonl");
    fs.mkdirSync(path.dirname(logPath), { recursive: true });
    const record = buildRecord(process.cwd(), process.env, payload);
    fs.appendFileSync(
      logPath,
      `${JSON.stringify(canonicalizeJson(record))}\n`,
      "utf8",
    );
  }
  process.stdout.write(`${JSON.stringify(buildResponse(payload))}\n`);
};

main();

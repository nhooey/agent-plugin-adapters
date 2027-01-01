import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  antigravityCliAdapter,
  antigravityProtocol,
  dispatchAntigravityHookJson,
  type HookManifest,
  normalizeAntigravityStatuslineTranscriptPath,
  resolveAntigravityStoreDir,
} from "../../../adapters/antigravity-cli/src/index.ts";
import { materializeTargetBundle } from "../../../src/cli.ts";
import {
  buildTargetBundle,
  definePlugin,
  guard,
  statusSurface,
} from "../../../src/index.ts";

const REPO_ROOT = path.resolve(import.meta.dirname, "..", "..", "..");
const CLAIMS_ROOT = path.join(REPO_ROOT, "tests", "claims", "antigravity-cli");

const collectFiles = (dir: string): ReadonlyArray<string> =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? collectFiles(full) : [full];
  });

describe("Antigravity CLI HookProtocol against recorded claim fixtures", () => {
  it("decodes recorded PreInvocation fixture at 0-based invocationNum 0 and omits user_markdown", () => {
    const fixturePath = path.join(
      CLAIMS_ROOT,
      "hooks",
      "pre-invocation-system-message-and-user-markdown",
      "fixtures",
      "pre-invocation.json",
    );
    const raw: unknown = JSON.parse(fs.readFileSync(fixturePath, "utf8"));
    const decoded = antigravityProtocol.decodePrompt(raw);
    assert.equal(decoded.ok, true);
    if (decoded.ok) {
      assert.equal(decoded.value.invocationIndex, 0);
      assert.equal(
        decoded.value.conversationId,
        "135a3acd-4258-42ce-81b2-88623ab08b89",
      );
    }

    const encoded = antigravityProtocol.encodePrompt({
      kind: "addContext",
      text: "ETA rule",
    });
    assert.deepEqual(encoded, {
      injectSteps: [
        {
          systemMessage: {
            systemMessage: "ETA rule",
          },
        },
      ],
    });
  });

  it("decodes recorded PreToolUse invoke_subagent fixture and encodes overwrite.Prompt", () => {
    const fixturePath = path.join(
      CLAIMS_ROOT,
      "hooks",
      "pre-tool-use-invoke-subagent-overwrite",
      "fixtures",
      "pre-tool-use-invoke-subagent.json",
    );
    const raw: unknown = JSON.parse(fs.readFileSync(fixturePath, "utf8"));
    const decoded = antigravityProtocol.decodePreTool(raw);
    if (!decoded.ok || decoded.value.operation !== "subagent") {
      throw new Error(decoded.ok ? "Expected subagent" : decoded.error);
    }
    assert.equal(decoded.value.input.prompt, "Reply with PONG only");
    assert.equal(decoded.value.input.description, "Probe");
    assert.equal(decoded.value.input.agentType, "research");
    assert.equal(decoded.value.input.model, "flash_lite");

    const encoded = antigravityProtocol.encodePreTool(decoded.value, {
      decision: "rewrite",
      patch: { prompt: "Reply with PONG only\n\nETA instruction" },
    });
    assert.deepEqual(encoded, {
      decision: "allow",
      overwrite: {
        Prompt: "Reply with PONG only\n\nETA instruction",
      },
    });
  });

  it("encodes all six GuardAnswer variants over run_command shell guards", () => {
    const decoded = antigravityProtocol.decodePreTool({
      hookEventName: "PreToolUse",
      toolCall: {
        name: "run_command",
        args: { CommandLine: "echo hi" },
      },
    });
    if (!decoded.ok || decoded.value.operation !== "shell") {
      throw new Error(decoded.ok ? "Expected shell" : decoded.error);
    }

    assert.deepEqual(
      antigravityProtocol.encodePreTool(decoded.value, { decision: "allow" }),
      {},
    );
    assert.deepEqual(
      antigravityProtocol.encodePreTool(decoded.value, {
        decision: "deny",
        reason: "blocked",
      }),
      { decision: "deny", reason: "blocked" },
    );
    assert.deepEqual(
      antigravityProtocol.encodePreTool(decoded.value, {
        decision: "ask",
        reason: "confirm",
      }),
      { decision: "ask", reason: "confirm" },
    );
    assert.deepEqual(
      antigravityProtocol.encodePreTool(decoded.value, {
        decision: "force_ask",
        reason: "must confirm",
      }),
      { decision: "force_ask", reason: "must confirm" },
    );
    assert.deepEqual(
      antigravityProtocol.encodePreTool(decoded.value, {
        decision: "remind",
        message: "remember checks",
      }),
      { decision: "allow", reason: "remember checks" },
    );
    assert.deepEqual(
      antigravityProtocol.encodePreTool(decoded.value, {
        decision: "rewrite",
        patch: { command: "echo safe" },
      }),
      { decision: "allow", overwrite: { CommandLine: "echo safe" } },
    );
  });

  it("emits and executes non-Node POSIX sh hooks and exec status wrappers with zero node references", () => {
    const fixtureScript = path.join(
      REPO_ROOT,
      "tests",
      "unit",
      "fixtures",
      "deny-guard.sh",
    );
    const spec = definePlugin({
      name: "sh-guard-demo",
      version: "0.1.0",
      description: "POSIX shell guard and status",
      features: [
        guard({
          id: "shell-guard",
          operation: "shell",
          action: {
            kind: "exec",
            executable: {
              command: "./bin/deny-guard.sh",
              timeoutSeconds: 5,
              assets: [
                {
                  relativePath: "bin/deny-guard.sh",
                  sourcePath: fixtureScript,
                  executable: true,
                },
              ],
            },
          },
          capability: {
            requires: ["tool.before.deny"],
          },
        }),
        statusSurface({
          id: "status-exec",
          companionCommand: {
            binName: "sh-status",
            runtime: {
              kind: "exec",
              command: "/bin/sh",
              args: ["-c", "printf 'ok\\n'"],
            },
          },
          capability: {
            requires: ["ui.status.inprocess"],
            fallbacks: [
              { id: "companion", requires: ["ui.status.companion"] },
            ],
            else: "fail-build",
          },
        }),
      ],
    });

    const built = buildTargetBundle(spec, antigravityCliAdapter, {
      nodeBin: "/should/not/appear/node",
    });
    if (!built.ok) {
      throw new Error(built.error.message);
    }

    const hooksFile = built.value.files.find(
      (f) => f.relativePath === "hooks.json",
    );
    const binFile = built.value.files.find(
      (f) => f.relativePath === "bin/sh-status",
    );
    assert.ok(hooksFile !== undefined && hooksFile.kind === "text");
    assert.ok(binFile !== undefined && binFile.kind === "text");
    if (hooksFile !== undefined && hooksFile.kind === "text") {
      assert.equal(hooksFile.content.includes("node"), false);
      assert.equal(hooksFile.content.includes("hook-entry"), false);
    }
    if (binFile !== undefined && binFile.kind === "text") {
      assert.equal(binFile.content.includes("node"), false);
    }

    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "agy-sh-guard-"));
    try {
      const agyDir = materializeTargetBundle(tmpRoot, built.value);
      const stdout = execFileSync(
        path.join(agyDir, "bin", "deny-guard.sh"),
        [],
        {
          cwd: agyDir,
          input: '{"hookEventName":"PreToolUse"}\n',
          encoding: "utf8",
        },
      );
      assert.deepEqual(JSON.parse(stdout), {
        decision: "deny",
        reason: "blocked by sh guard",
      });
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it("normalizes statusLine transcript_path from .gemini/antigravity/brain to .gemini/antigravity-cli/brain", () => {
    const fixturePath = path.join(
      CLAIMS_ROOT,
      "statusline",
      "stdin-and-multiline-stdout",
      "fixtures",
      "statusline-stdin.json",
    );
    const raw = JSON.parse(fs.readFileSync(fixturePath, "utf8")) as {
      readonly transcript_path: string;
    };
    const candidates = normalizeAntigravityStatuslineTranscriptPath(
      raw.transcript_path,
    );
    assert.deepEqual(candidates, [
      "/app-data/.gemini/antigravity-cli/brain/aed6b397-654b-434c-be53-e83c1acb29b5/.system_generated/logs/transcript.jsonl",
      "/app-data/.gemini/antigravity/brain/aed6b397-654b-434c-be53-e83c1acb29b5/.system_generated/logs/transcript.jsonl",
    ]);
  });

  it("dispatches PreInvocation only at invocationNum 0 and appends subagent prompt idempotently", () => {
    const manifest: HookManifest = {
      pluginName: "agentree-statusline",
      promptHooks: [
        {
          id: "eta-prompt",
          oncePerConversation: true,
          bundlePath: "hooks/eta-instruction.md",
        },
      ],
      subagentGuards: [
        {
          id: "eta-subagent",
          bundlePath: "hooks/eta-instruction.md",
        },
      ],
    };
    const assets = {
      "hooks/eta-instruction.md": "⛳ ETA instruction",
    };

    const firstTurn = dispatchAntigravityHookJson(
      JSON.stringify({
        hookEventName: "PreInvocation",
        conversationId: "c1",
        invocationNum: 0,
      }),
      manifest,
      assets,
    );
    assert.equal(firstTurn.ok, true);
    if (firstTurn.ok) {
      assert.deepEqual(JSON.parse(firstTurn.value), {
        injectSteps: [
          { systemMessage: { systemMessage: "⛳ ETA instruction" } },
        ],
      });
    }

    const secondTurn = dispatchAntigravityHookJson(
      JSON.stringify({
        hookEventName: "PreInvocation",
        conversationId: "c1",
        invocationNum: 1,
      }),
      manifest,
      assets,
    );
    assert.equal(secondTurn.ok, true);
    if (secondTurn.ok) {
      assert.deepEqual(JSON.parse(secondTurn.value), {});
    }
  });

  it("falls back to XDG data dir when PLUGIN_DATA is unset", () => {
    assert.equal(
      resolveAntigravityStoreDir(
        { PLUGIN_ROOT: "/workspace/.agents/plugins/agentree-statusline" },
        "agentree-statusline",
        "/home/example",
      ),
      "/home/example/.local/share/agentree-statusline",
    );
  });

  it("verifies every // claim: antigravity-cli/... marker in code cites a proven results.json", () => {
    const resultFiles = collectFiles(CLAIMS_ROOT).filter((file) =>
      file.endsWith("results.json"),
    );
    const provenClaimIds = new Set(
      resultFiles.flatMap((file) => {
        const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as {
          readonly claim_id?: string;
          readonly results?: ReadonlyArray<{ readonly outcome?: string }>;
        };
        const passed =
          parsed.results?.some((r) => r.outcome === "pass") === true;
        return parsed.claim_id !== undefined && passed ? [parsed.claim_id] : [];
      }),
    );

    const sourceRoots = [
      path.join(REPO_ROOT, "src"),
      path.join(REPO_ROOT, "adapters", "antigravity-cli", "src"),
    ];
    const sourceFiles = sourceRoots
      .flatMap(collectFiles)
      .filter((file) => file.endsWith(".ts") || file.endsWith(".mts"));

    const citedIds = sourceFiles.flatMap((file) =>
      fs
        .readFileSync(file, "utf8")
        .split("\n")
        .flatMap((line) => {
          const trimmed = line.trim();
          const prefix = "// claim: ";
          return trimmed.startsWith(prefix)
            ? [trimmed.slice(prefix.length).trim()]
            : [];
        }),
    );

    assert.ok(citedIds.length >= 5, "Expected at least 5 claim markers in code");
    citedIds.forEach((id) => {
      assert.ok(
        provenClaimIds.has(id),
        `Code cites unproven or unknown Antigravity claim '${id}'`,
      );
    });
  });

  it("executes Node.js probe-plugin scripts without Python dependencies", () => {
    const probePluginDir = path.join(
      REPO_ROOT,
      "tests",
      "fixtures",
      "antigravity-cli",
      "probe-plugin",
    );
    const hooksJsonText = fs.readFileSync(
      path.join(probePluginDir, "hooks.json"),
      "utf8",
    );
    assert.equal(hooksJsonText.includes("python"), false);
    assert.equal(hooksJsonText.includes("./scripts/record_hook.mjs"), true);

    const recordHookScript = path.join(
      probePluginDir,
      "scripts",
      "record_hook.mjs",
    );
    const recordStatuslineScript = path.join(
      probePluginDir,
      "scripts",
      "record_statusline.mjs",
    );
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "agy-probe-mjs-"));
    try {
      const preInvocationFixture = fs.readFileSync(
        path.join(
          CLAIMS_ROOT,
          "hooks",
          "pre-invocation-system-message-and-user-markdown",
          "fixtures",
          "pre-invocation.json",
        ),
        "utf8",
      );
      const preInvocationStdout = execFileSync(
        process.execPath,
        [recordHookScript, "--out-dir", tmpRoot],
        {
          cwd: probePluginDir,
          input: preInvocationFixture,
          encoding: "utf8",
        },
      );
      assert.deepEqual(JSON.parse(preInvocationStdout), {
        injectSteps: [
          {
            systemMessage: {
              systemMessage: "The secret codeword is ZEPHYR_77.",
              metadata: { user_markdown: "🔻🔖 PROBE_START_TAG" },
            },
          },
        ],
      });

      const preToolFixture = fs.readFileSync(
        path.join(
          CLAIMS_ROOT,
          "hooks",
          "pre-tool-use-invoke-subagent-overwrite",
          "fixtures",
          "pre-tool-use-invoke-subagent.json",
        ),
        "utf8",
      );
      const preToolStdout = execFileSync(
        process.execPath,
        [recordHookScript, "--out-dir", tmpRoot],
        {
          cwd: probePluginDir,
          input: preToolFixture,
          encoding: "utf8",
        },
      );
      assert.deepEqual(JSON.parse(preToolStdout), {
        decision: "allow",
        overwrite: {
          Prompt: "Reply with PONG only\nSUBAGENT_ETA_APPENDED",
        },
      });

      const hookLogLines = fs
        .readFileSync(path.join(tmpRoot, "hook-events.jsonl"), "utf8")
        .trim()
        .split("\n");
      assert.equal(hookLogLines.length, 2);

      const statuslineFixture = fs.readFileSync(
        path.join(
          CLAIMS_ROOT,
          "statusline",
          "stdin-and-multiline-stdout",
          "fixtures",
          "statusline-stdin.json",
        ),
        "utf8",
      );
      const statuslineStdout = execFileSync(
        process.execPath,
        [recordStatuslineScript, "--out-dir", tmpRoot],
        {
          cwd: probePluginDir,
          input: statuslineFixture,
          encoding: "utf8",
        },
      );
      assert.equal(
        statuslineStdout,
        "\x1b[32mPROBE_SL_ROW_1\x1b[0m\n\x1b[36mPROBE_SL_ROW_2\x1b[0m\n",
      );
      const statuslineLog = JSON.parse(
        fs
          .readFileSync(path.join(tmpRoot, "statusline-events.jsonl"), "utf8")
          .trim(),
      ) as {
        readonly raw_len: number;
        readonly payload: { readonly conversation_id: string };
      };
      assert.equal(statuslineLog.raw_len, statuslineFixture.length);
      assert.equal(
        statuslineLog.payload.conversation_id,
        "aed6b397-654b-434c-be53-e83c1acb29b5",
      );
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});

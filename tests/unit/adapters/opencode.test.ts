import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { pathToFileURL } from "node:url";
import {
  openCodeAdapter,
  openCodeProtocol,
  openCodeToolConfigFromSpec,
  createOpenCodeProtocol,
} from "../../../adapters/opencode/src/index.ts";
import { materializeTargetBundle } from "../../../src/cli.ts";
import {
  buildTargetBundle,
  definePlugin,
  extractHarnessHookPluginSpec,
  guard,
  loadDefaultHarnessRegistryOrThrow,
  loadPluginYaml,
} from "../../../src/index.ts";

const REPO_ROOT = path.resolve(import.meta.dirname, "..", "..", "..");

type ToolBeforeCallback = (event: {
  tool: string;
  input: Record<string, unknown>;
  id?: string;
  sessionID?: string;
}) => Promise<void>;

type PermissionCall = {
  readonly permission: string;
  readonly reason: string;
  readonly force: boolean;
};

const createFakeOpenCodeCtx = () => {
  const toolCallbacks: ToolBeforeCallback[] = [];
  const permissionCalls: PermissionCall[] = [];
  const ctx = {
    tool: {
      hook: (name: string, cb: ToolBeforeCallback) => {
        if (name === "execute.before") {
          toolCallbacks.push(cb);
        }
      },
    },
    session: {
      hook: () => {},
    },
    permission: {
      assert: async (req: PermissionCall) => {
        permissionCalls.push(req);
      },
    },
  };
  return { ctx, toolCallbacks, permissionCalls };
};

describe("OpenCode V2 HookProtocol", () => {
  it("decodes shell and subagent execute.before events and encodes throw, mutate_input, and permission.assert", () => {
    const registry = loadDefaultHarnessRegistryOrThrow();
    const spec = extractHarnessHookPluginSpec(registry, "opencode");
    if (!spec.ok) {
      throw new Error(spec.error);
    }
    const proto = createOpenCodeProtocol(openCodeToolConfigFromSpec(spec.value));

    const shellDecoded = proto.decodePreTool({
      tool: "shell",
      input: { command: "echo hi" },
    });
    if (!shellDecoded.ok) {
      throw new Error(shellDecoded.error);
    }
    assert.equal(shellDecoded.value.operation, "shell");

    assert.deepEqual(
      proto.encodePreTool(shellDecoded.value, {
        decision: "deny",
        reason: "blocked",
      }),
      {
        action: "throw",
        errorName: "Tool.Error",
        reason: "blocked",
      },
    );

    assert.deepEqual(
      proto.encodePreTool(shellDecoded.value, {
        decision: "rewrite",
        patch: { command: "echo safe" },
      }),
      {
        action: "mutate_input",
        input: { command: "echo safe" },
      },
    );

    assert.deepEqual(
      proto.encodePreTool(shellDecoded.value, {
        decision: "force_ask",
        reason: "confirm",
      }),
      {
        action: "permission.assert",
        permission: "shell",
        reason: "confirm",
        force: true,
      },
    );

    const subagentDecoded = openCodeProtocol.decodePreTool({
      tool: "subagent",
      input: { prompt: "check", agent: "research", description: "scan" },
    });
    if (!subagentDecoded.ok) {
      throw new Error(subagentDecoded.error);
    }
    assert.equal(subagentDecoded.value.operation, "subagent");
    assert.deepEqual(
      openCodeProtocol.encodePreTool(subagentDecoded.value, {
        decision: "rewrite",
        patch: { agentType: "coder" },
      }),
      {
        action: "mutate_input",
        input: { prompt: "check", agent: "coder", description: "scan" },
      },
    );
  });
});

describe("OpenCode V2 ESM adapter and subprocess-forwarding shim", () => {
  it("emits runnable V2 ESM plugin that throws Tool.Error on deny from executable guard", async () => {
    const loaded = loadPluginYaml(
      path.join(
        REPO_ROOT,
        "tests",
        "unit",
        "fixtures",
        "four-harness-guard",
        "plugin.yaml",
      ),
    );
    if (!loaded.ok) {
      throw new Error(loaded.error);
    }

    const built = buildTargetBundle(loaded.value, openCodeAdapter, {
      nodeBin: process.execPath,
    });
    if (!built.ok) {
      throw new Error(built.error.message);
    }

    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "opencode-deny-"));
    try {
      const targetDir = materializeTargetBundle(tmpRoot, built.value);
      const pkg = JSON.parse(
        fs.readFileSync(path.join(targetDir, "package.json"), "utf8"),
      ) as {
        readonly name: string;
        readonly type: string;
        readonly exports: Readonly<Record<string, string>>;
      };
      assert.equal(pkg.name, "four-harness-guard");
      assert.equal(pkg.type, "module");
      assert.equal(pkg.exports["."], "./index.mjs");

      const mod = (await import(
        `${pathToFileURL(path.join(targetDir, "index.mjs")).href}?t=${Date.now()}`
      )) as {
        readonly default: {
          readonly id: string;
          readonly setup: (ctx: unknown) => void;
        };
      };
      assert.equal(mod.default.id, "four-harness-guard");

      const { ctx, toolCallbacks } = createFakeOpenCodeCtx();
      mod.default.setup(ctx);
      assert.equal(toolCallbacks.length, 1);

      const cb = toolCallbacks[0];
      assert.ok(cb !== undefined);
      await assert.rejects(
        () =>
          cb({
            tool: "shell",
            input: { command: "rm -rf /" },
          }),
        (error: unknown) =>
          error instanceof Error &&
          error.name === "Tool.Error" &&
          error.message === "blocked by four-harness guard",
      );
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it("mutates event.input on rewrite and escalates via ctx.permission.assert on force_ask", async () => {
    const rewriteSpec = definePlugin({
      name: "opencode-rewrite-and-ask",
      version: "0.1.0",
      description: "Verify rewrite and permission escalation in OpenCode shim",
      features: [
        guard({
          id: "rewrite-shell",
          operation: "shell",
          action: {
            kind: "exec",
            executable: {
              command: "./scripts/rewrite.sh",
              assets: [
                {
                  relativePath: "scripts/rewrite.sh",
                  sourcePath: path.join(
                    REPO_ROOT,
                    "tests",
                    "unit",
                    "fixtures",
                    "opencode-rewrite-guard.sh",
                  ),
                  executable: true,
                },
              ],
            },
          },
          capability: { requires: ["tool.before.rewrite"] },
        }),
        guard({
          id: "ask-shell",
          operation: "shell",
          action: {
            kind: "exec",
            executable: {
              command: "./scripts/ask.sh",
              assets: [
                {
                  relativePath: "scripts/ask.sh",
                  sourcePath: path.join(
                    REPO_ROOT,
                    "tests",
                    "unit",
                    "fixtures",
                    "opencode-ask-guard.sh",
                  ),
                  executable: true,
                },
              ],
            },
          },
          capability: { requires: ["tool.before.deny"] },
        }),
      ],
    });

    const built = buildTargetBundle(rewriteSpec, openCodeAdapter, {
      nodeBin: process.execPath,
    });
    if (!built.ok) {
      throw new Error(built.error.message);
    }

    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "opencode-rw-"));
    try {
      const targetDir = materializeTargetBundle(tmpRoot, built.value);
      const mod = (await import(
        `${pathToFileURL(path.join(targetDir, "index.mjs")).href}?t=${Date.now()}`
      )) as {
        readonly default: {
          readonly setup: (ctx: unknown) => void;
        };
      };

      const { ctx, toolCallbacks, permissionCalls } = createFakeOpenCodeCtx();
      mod.default.setup(ctx);
      const cb = toolCallbacks[0];
      assert.ok(cb !== undefined);

      const event: { tool: string; input: Record<string, unknown> } = {
        tool: "shell",
        input: { command: "echo original" },
      };
      await cb(event);
      assert.equal(event.input["command"], "echo rewritten");
      assert.deepEqual(permissionCalls, [
        {
          permission: "shell",
          reason: "confirm dangerous command",
          force: true,
        },
      ]);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  DEFAULT_ADAPTERS,
  materializeTargetBundle,
} from "../../../src/cli.ts";
import { buildPluginBundles, loadPluginYaml } from "../../../src/index.ts";

const REPO_ROOT = path.resolve(import.meta.dirname, "..", "..", "..");

describe("examples/agentree-statusline dual-target build from plugin.yaml", () => {
  it("builds deterministic bundles for claude-code and antigravity-cli and executes bundled hook-entry.mjs standalone", () => {
    const loaded = loadPluginYaml(
      path.join(REPO_ROOT, "examples", "agentree-statusline", "plugin.yaml"),
    );
    if (!loaded.ok) {
      throw new Error(loaded.error);
    }

    const built = buildPluginBundles(
      loaded.value,
      DEFAULT_ADAPTERS,
      {
        nodeBin: process.execPath,
      },
      ["claude-code", "antigravity-cli"],
    );
    if (!built.ok) {
      throw new Error(built.error.message);
    }
    assert.equal(built.value.length, 2);

    const claudeBundle = built.value.find((b) => b.target === "claude-code");
    const agyBundle = built.value.find((b) => b.target === "antigravity-cli");
    assert.ok(claudeBundle !== undefined);
    assert.ok(agyBundle !== undefined);

    const statusOnClaude = claudeBundle.resolution.features.find(
      (f) => f.featureId === "status-tree",
    );
    assert.equal(statusOnClaude?.mode, "native");

    const statusOnAgy = agyBundle.resolution.features.find(
      (f) => f.featureId === "status-tree",
    );
    assert.equal(statusOnAgy?.mode, "fallback");
    assert.equal(statusOnAgy?.fallbackId, "companion");

    const receiptOnAgy = agyBundle.resolution.features.find(
      (f) => f.featureId === "turn-receipt",
    );
    assert.equal(receiptOnAgy?.mode, "off");

    const tmpRoot = fs.mkdtempSync(
      path.join(os.tmpdir(), "agentree-plugin-build-"),
    );
    try {
      const claudeDir = materializeTargetBundle(tmpRoot, claudeBundle);
      const agyDir = materializeTargetBundle(tmpRoot, agyBundle);

      assert.ok(
        fs.existsSync(path.join(claudeDir, ".claude-plugin", "plugin.json")),
      );
      assert.ok(fs.existsSync(path.join(claudeDir, "hooks", "hooks.json")));

      const agyManifest = JSON.parse(
        fs.readFileSync(path.join(agyDir, "plugin.json"), "utf8"),
      ) as { readonly name: string; readonly version: string };
      assert.equal(agyManifest.name, "agentree-statusline");
      assert.equal(agyManifest.version, "0.5.92");
      assert.ok(
        fs.existsSync(path.join(agyDir, "skills", "agentree", "SKILL.md")),
      );
      assert.ok(
        fs.existsSync(path.join(agyDir, "bin", "agentree-statusline")),
      );
      assert.ok(
        fs.existsSync(path.join(agyDir, "scripts", "hook-entry.mjs")),
      );

      // Run standalone without AGENT_HARNESS_SPECS_REGISTRY to prove zero build-time leakage.
      const standaloneEnv: Record<string, string | undefined> = {
        ...process.env,
        PLUGIN_ROOT: agyDir,
      };
      delete standaloneEnv["AGENT_HARNESS_SPECS_REGISTRY"];

      const preInvocationFixture = fs.readFileSync(
        path.join(
          REPO_ROOT,
          "tests",
          "claims",
          "antigravity-cli",
          "hooks",
          "pre-invocation-system-message-and-user-markdown",
          "fixtures",
          "pre-invocation.json",
        ),
        "utf8",
      );
      const preInvocationStdout = execFileSync(
        process.execPath,
        [path.join(agyDir, "scripts", "hook-entry.mjs")],
        {
          cwd: agyDir,
          env: standaloneEnv,
          input: preInvocationFixture,
          encoding: "utf8",
        },
      );
      const preInvocationParsed = JSON.parse(preInvocationStdout) as {
        readonly injectSteps: ReadonlyArray<{
          readonly systemMessage: { readonly systemMessage: string };
        }>;
      };
      assert.ok(
        preInvocationParsed.injectSteps[0]?.systemMessage.systemMessage.includes(
          "⛳ skills/coding-agent-usage-line-report-eta: ETA",
        ),
      );

      const preToolFixture = fs.readFileSync(
        path.join(
          REPO_ROOT,
          "tests",
          "claims",
          "antigravity-cli",
          "hooks",
          "pre-tool-use-invoke-subagent-overwrite",
          "fixtures",
          "pre-tool-use-invoke-subagent.json",
        ),
        "utf8",
      );
      const preToolStdout = execFileSync(
        process.execPath,
        [path.join(agyDir, "scripts", "hook-entry.mjs")],
        {
          cwd: agyDir,
          env: standaloneEnv,
          input: preToolFixture,
          encoding: "utf8",
        },
      );
      const preToolParsed = JSON.parse(preToolStdout) as {
        readonly decision: string;
        readonly overwrite: { readonly Prompt: string };
      };
      assert.equal(preToolParsed.decision, "allow");
      assert.ok(
        preToolParsed.overwrite.Prompt.startsWith("Reply with PONG only\n\n"),
      );
      assert.ok(
        preToolParsed.overwrite.Prompt.includes(
          "⛳ skills/coding-agent-usage-line-report-eta: ETA",
        ),
      );
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});

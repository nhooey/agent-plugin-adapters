import assert from "node:assert/strict";
import path from "node:path";
import { describe, it } from "node:test";
import {
  baseManifestMetadata,
  createHarnessAdapter,
  deduplicateEmittedFiles,
  normalizeRelativeDotPath,
} from "../../src/adapter-base.ts";
import {
  ANTIGRAVITY_CLAIMS,
  buildPluginBundles,
  type CapabilityMatrix,
  DEFAULT_CAPABILITY_MATRIX,
  definePlugin,
  loadPluginYaml,
  ok,
  parsePluginYaml,
  pluginName,
  receiptSurface,
  resolveFeatureForTarget,
  resolvePluginStoreDir,
  resolveTargetCapabilities,
  type TargetAdapter,
  toClaimId,
  toPluginName,
} from "../../src/index.ts";

const REPO_ROOT = path.resolve(import.meta.dirname, "..", "..");

describe("SDK branded constructors", () => {
  it("validates three-segment ClaimId strings", () => {
    const valid = toClaimId(
      "antigravity-cli/statusline/stdin-and-multiline-stdout",
    );
    assert.equal(valid.ok, true);

    const invalid = toClaimId("missing-segments");
    assert.equal(invalid.ok, false);
  });

  it("validates kebab-case PluginName strings", () => {
    assert.equal(toPluginName("agentree-statusline").ok, true);
    assert.equal(toPluginName("Bad_Name").ok, false);
  });
});

describe("Declarative plugin.yaml schema", () => {
  it("loads examples/agentree-statusline/plugin.yaml and resolves relative asset paths", () => {
    const yamlPath = path.join(
      REPO_ROOT,
      "examples",
      "agentree-statusline",
      "plugin.yaml",
    );
    const loaded = loadPluginYaml(yamlPath);
    if (!loaded.ok) {
      throw new Error(loaded.error);
    }
    assert.equal(loaded.value.metadata.name, "agentree-statusline");
    assert.equal(loaded.value.features.length, 5);

    const skillFeature = loaded.value.features.find((f) => f.kind === "skill");
    assert.ok(skillFeature !== undefined && skillFeature.kind === "skill");
    if (skillFeature !== undefined && skillFeature.kind === "skill") {
      assert.equal(
        skillFeature.files[0]?.sourcePath,
        path.join(
          REPO_ROOT,
          "examples",
          "agentree-statusline",
          "assets",
          "coding-agent-usage-line-report-eta",
          "SKILL.md",
        ),
      );
    }
  });

  it("rejects YAML syntax errors, unknown fields, and invalid plugin names", () => {
    assert.equal(parsePluginYaml("name: [unclosed", "/tmp").ok, false);

    const unknownField = parsePluginYaml(
      [
        "name: demo-plugin",
        'version: "0.1.0"',
        "description: Demo",
        "unexpectedKey: true",
        "features: []",
      ].join("\n"),
      "/tmp",
    );
    assert.equal(unknownField.ok, false);

    const badName = parsePluginYaml(
      [
        "name: Bad_Name",
        'version: "0.1.0"',
        "description: Demo",
        "features: []",
      ].join("\n"),
      "/tmp",
    );
    assert.equal(badName.ok, false);

    const badCapability = parsePluginYaml(
      [
        "name: demo-plugin",
        'version: "0.1.0"',
        "description: Demo",
        "features:",
        "  - kind: surface.receipt",
        "    id: r1",
        "    capability:",
        "      requires:",
        "        - not.a.real.flag",
      ].join("\n"),
      "/tmp",
    );
    assert.equal(badCapability.ok, false);
  });
});

describe("Capability resolution", () => {
  it("resolves native, fallback, off, and fail-build deterministically", () => {
    const claudeCaps = DEFAULT_CAPABILITY_MATRIX["claude-code"];
    const agyCaps = DEFAULT_CAPABILITY_MATRIX["antigravity-cli"];

    const statusReq = {
      requires: ["ui.status.inprocess"] as const,
      fallbacks: [
        {
          id: "companion",
          requires: ["ui.status.companion"] as const,
        },
      ],
      else: "fail-build" as const,
    };

    const onClaude = resolveFeatureForTarget(
      "claude-code",
      "status",
      statusReq,
      claudeCaps,
    );
    assert.equal(onClaude.ok, true);
    if (onClaude.ok) {
      assert.equal(onClaude.value.mode, "native");
    }

    const onAgy = resolveFeatureForTarget(
      "antigravity-cli",
      "status",
      statusReq,
      agyCaps,
    );
    assert.equal(onAgy.ok, true);
    if (onAgy.ok) {
      assert.equal(onAgy.value.mode, "fallback");
      assert.equal(onAgy.value.fallbackId, "companion");
      assert.deepEqual(onAgy.value.claims, [
        ANTIGRAVITY_CLAIMS.statuslineStdinAndMultiline,
      ]);
    }

    const receiptOnAgy = resolveFeatureForTarget(
      "antigravity-cli",
      "receipt",
      {
        requires: ["ui.receipt.inline"],
        else: "off",
      },
      agyCaps,
    );
    assert.equal(receiptOnAgy.ok, true);
    if (receiptOnAgy.ok) {
      assert.equal(receiptOnAgy.value.mode, "off");
      assert.deepEqual(receiptOnAgy.value.claims, [
        ANTIGRAVITY_CLAIMS.preInvocationSystemAndUserMarkdown,
      ]);
    }

    const strictReceiptOnAgy = resolveFeatureForTarget(
      "antigravity-cli",
      "receipt-strict",
      {
        requires: ["ui.receipt.inline"],
        else: "fail-build",
      },
      agyCaps,
    );
    assert.equal(strictReceiptOnAgy.ok, false);
    if (!strictReceiptOnAgy.ok) {
      assert.deepEqual(strictReceiptOnAgy.error.missingFlags, [
        "ui.receipt.inline",
      ]);
    }
  });

  it("sorts emitted files deterministically and rejects duplicate paths", () => {
    const spec = definePlugin({
      name: "demo-plugin",
      version: "0.1.0",
      description: "Demo",
      features: [
        receiptSurface({
          id: "receipt",
          capability: {
            requires: ["ui.receipt.inline"],
            else: "off",
          },
        }),
      ],
    });

    const adapter: TargetAdapter = {
      target: "antigravity-cli",
      emit: () =>
        ok([
          { relativePath: "z.json", kind: "text", content: "{}\n" },
          { relativePath: "a.json", kind: "text", content: "{}\n" },
        ]),
    };

    const first = buildPluginBundles(spec, [adapter], { nodeBin: "node" });
    const second = buildPluginBundles(spec, [adapter], { nodeBin: "node" });
    assert.deepEqual(first, second);
    assert.equal(first.ok, true);
    if (first.ok) {
      assert.deepEqual(
        first.value[0]?.files.map((file) => file.relativePath),
        ["a.json", "z.json"],
      );
    }

    const duplicateAdapter: TargetAdapter = {
      target: "antigravity-cli",
      emit: () =>
        ok([
          { relativePath: "dup.json", kind: "text", content: "1\n" },
          { relativePath: "dup.json", kind: "text", content: "2\n" },
        ]),
    };
    const dupResult = buildPluginBundles(spec, [duplicateAdapter], {
      nodeBin: "node",
    });
    assert.equal(dupResult.ok, false);
  });

  it("propagates target capability failures through resolveTargetCapabilities", () => {
    const matrix: CapabilityMatrix = DEFAULT_CAPABILITY_MATRIX;
    const spec = definePlugin({
      name: "strict-plugin",
      version: "0.1.0",
      description: "Strict",
      features: [
        receiptSurface({
          id: "inline-only",
          capability: {
            requires: ["ui.receipt.inline"],
            else: "fail-build",
          },
        }),
      ],
    });
    const agyRes = resolveTargetCapabilities(spec, "antigravity-cli", matrix);
    assert.equal(agyRes.ok, false);
    const claudeRes = resolveTargetCapabilities(spec, "claude-code", matrix);
    assert.equal(claudeRes.ok, true);
  });
});

describe("Durable store directory resolution", () => {
  it("prefers CLAUDE_PLUGIN_DATA or PLUGIN_DATA and falls back to XDG", () => {
    const name = pluginName("agentree-statusline");
    assert.equal(
      resolvePluginStoreDir(
        { CLAUDE_PLUGIN_DATA: "/custom/claude-data" },
        name,
        "/home/example",
      ),
      "/custom/claude-data",
    );
    assert.equal(
      resolvePluginStoreDir({}, name, "/home/example"),
      "/home/example/.local/share/agentree-statusline",
    );
  });
});

describe("Shared adapter base helpers", () => {
  it("deduplicates emitted files preserving first occurrence and normalizes relative paths", () => {
    const deduped = deduplicateEmittedFiles([
      { relativePath: "plugin.json", kind: "text", content: "first\n" },
      { relativePath: "hooks.json", kind: "text", content: "{}\n" },
      { relativePath: "plugin.json", kind: "text", content: "second\n" },
    ]);
    assert.equal(deduped.length, 2);
    assert.equal(
      deduped[0]?.kind === "text" ? deduped[0].content : "",
      "first\n",
    );

    assert.equal(normalizeRelativeDotPath("hooks/hooks.json"), "./hooks/hooks.json");
    assert.equal(normalizeRelativeDotPath("./index.mjs"), "./index.mjs");
  });

  it("includes keywords only when requested and rejects missing registry packaging paths", () => {
    const spec = definePlugin({
      name: "demo-plugin",
      version: "0.1.0",
      description: "Demo",
      keywords: ["hooks"],
      features: [],
    });

    assert.deepEqual(
      baseManifestMetadata(spec.metadata, { includeKeywords: false }),
      {
        name: "demo-plugin",
        version: "0.1.0",
        description: "Demo",
      },
    );
    assert.deepEqual(
      baseManifestMetadata(spec.metadata, { includeKeywords: true }),
      {
        name: "demo-plugin",
        version: "0.1.0",
        description: "Demo",
        keywords: ["hooks"],
      },
    );

    const adapter = createHarnessAdapter(
      { schemaVersion: 1, canonical: {}, harnesses: {}, experiments: {} },
      {
        target: "codex",
        requireHookFilePath: true,
        emitFiles: () => ok([]),
      },
    );
    const missing = adapter.emit(
      spec,
      { target: "codex", features: [] },
      { nodeBin: "node" },
    );
    assert.equal(missing.ok, false);
  });
});

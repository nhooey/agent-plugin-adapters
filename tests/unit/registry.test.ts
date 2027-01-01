import assert from "node:assert/strict";
import path from "node:path";
import { describe, it } from "node:test";
import {
  antigravityCliAdapter,
  antigravityProtocol,
  antigravityToolConfigFromSpec,
  createAntigravityCliAdapter,
  createAntigravityProtocol,
} from "../../adapters/antigravity-cli/src/index.ts";
import {
  claudeCodeAdapter,
  claudeToolConfigFromSpec,
  createClaudeCodeAdapter,
  createClaudeCodeProtocol,
} from "../../adapters/claude-code/src/index.ts";
import {
  codexAdapter,
  codexToolConfigFromSpec,
  createCodexAdapter,
  createCodexProtocol,
} from "../../adapters/codex/src/index.ts";
import {
  createOpenCodeAdapter,
  createOpenCodeProtocol,
  openCodeAdapter,
  openCodeToolConfigFromSpec,
} from "../../adapters/opencode/src/index.ts";
import { DEFAULT_ADAPTERS } from "../../src/cli.ts";
import {
  buildPluginBundles,
  buildTargetBundle,
  DEFAULT_CAPABILITY_MATRIX,
  deriveCapabilityMatrixFromRegistry,
  extractAllHarnessHookPluginSpecs,
  type HarnessHookPluginSpec,
  type HarnessRegistry,
  loadDefaultHarnessRegistryOrThrow,
  loadHarnessRegistry,
  loadPluginYaml,
  parseHarnessRegistry,
  REGISTRY_ADAPTER_TARGETS,
  resolveDefaultRegistryPath,
} from "../../src/index.ts";

const REPO_ROOT = path.resolve(import.meta.dirname, "..", "..");

const loadAgentreePlugin = () => {
  const loaded = loadPluginYaml(
    path.join(REPO_ROOT, "examples", "agentree-statusline", "plugin.yaml"),
  );
  if (!loaded.ok) {
    throw new Error(loaded.error);
  }
  return loaded.value;
};

describe("agent-harness-specs compiled registry", () => {
  it("rejects malformed registry roots and missing env var", () => {
    assert.equal(parseHarnessRegistry(null).ok, false);
    assert.equal(parseHarnessRegistry({}).ok, false);
    assert.equal(
      parseHarnessRegistry({ schema_version: 1, canonical: {} }).ok,
      false,
    );
    assert.equal(resolveDefaultRegistryPath({}).ok, false);
  });

  it("loads all four target harness hook/plugin specs and tool mappings from AGENT_HARNESS_SPECS_REGISTRY", () => {
    const registryPath = process.env["AGENT_HARNESS_SPECS_REGISTRY"];
    assert.ok(
      registryPath !== undefined && registryPath.length > 0,
      "AGENT_HARNESS_SPECS_REGISTRY must be set by the Nix check / dev shell",
    );

    const loaded = loadHarnessRegistry(registryPath);
    if (!loaded.ok) {
      throw new Error(loaded.error);
    }
    assert.equal(loaded.value.schemaVersion, 1);

    const specs = extractAllHarnessHookPluginSpecs(loaded.value);
    if (!specs.ok) {
      throw new Error(specs.error);
    }

    for (const target of REGISTRY_ADAPTER_TARGETS) {
      const spec: HarnessHookPluginSpec = specs.value[target];
      assert.equal(spec.harness, target);
      assert.ok(spec.executionModel.wireProtocol.transport.length > 0);
      assert.ok(spec.executionModel.wireSchema !== undefined);
      assert.ok(spec.executionModel.wireSchema.envelopeStyle.length > 0);
      assert.ok(
        Object.keys(spec.executionModel.wireSchema.verdictMap).length > 0,
      );
      assert.ok(spec.executionModel.failPolicy.defaultPolicy.length > 0);
      assert.ok(spec.packaging.activationScopes.length > 0);
      assert.ok((spec.tools["tool.shell"]?.mappings.length ?? 0) > 0);
      assert.ok((spec.hookToolAliases["tool.shell"]?.length ?? 0) > 0);
    }

    assert.equal(
      specs.value["codex"].executionModel.wireSchema?.askFallback,
      "deny",
    );
    assert.deepEqual(specs.value["codex"].hookToolAliases["tool.shell"], [
      "Bash",
    ]);
    assert.ok(
      specs.value["claude-code"].hookToolAliases["tool.file_edit"]?.includes(
        "NotebookEdit",
      ),
    );

    assert.equal(
      specs.value["antigravity-cli"].executionModel.wireProtocol.transport,
      "stdin_stdout",
    );
    assert.equal(
      specs.value["opencode"].executionModel.wireProtocol.transport,
      "in_process",
    );
  });
});

describe("Adapter contract parity with agent-harness-specs", () => {
  it("derives DEFAULT_CAPABILITY_MATRIX directly from the loaded registry", () => {
    const registry = loadDefaultHarnessRegistryOrThrow();
    const derived = deriveCapabilityMatrixFromRegistry(registry);
    if (!derived.ok) {
      throw new Error(derived.error);
    }
    assert.deepEqual(DEFAULT_CAPABILITY_MATRIX, derived.value);
  });

  it("keeps Claude Code and Antigravity emitted manifest, hook paths, event names, and protocols in lockstep with registry", () => {
    const agentreePlugin = loadAgentreePlugin();
    const registry = loadDefaultHarnessRegistryOrThrow();
    const specs = extractAllHarnessHookPluginSpecs(registry);
    if (!specs.ok) {
      throw new Error(specs.error);
    }

    const claudeSpec = specs.value["claude-code"];
    const agySpec = specs.value["antigravity-cli"];

    const claudeProto = createClaudeCodeProtocol(
      claudeToolConfigFromSpec(claudeSpec),
    );
    const agyProto = createAntigravityProtocol(
      antigravityToolConfigFromSpec(agySpec),
    );
    assert.equal(
      claudeProto.decodePreTool({
        tool_name: "Bash",
        tool_input: { command: "ls" },
      }).ok,
      true,
    );
    assert.equal(
      agyProto.decodePreTool({
        toolCall: { name: "run_command", args: { CommandLine: "ls" } },
      }).ok,
      true,
    );

    const claudeBundle = buildTargetBundle(agentreePlugin, claudeCodeAdapter, {
      nodeBin: "node",
    });
    if (!claudeBundle.ok) {
      throw new Error(claudeBundle.error.message);
    }
    const claudePaths = claudeBundle.value.files.map((f) => f.relativePath);
    assert.ok(
      claudeSpec.packaging.manifest !== null &&
        claudePaths.includes(claudeSpec.packaging.manifest),
    );
    assert.ok(
      claudeSpec.packaging.hookFilePath !== null &&
        claudePaths.includes(claudeSpec.packaging.hookFilePath),
    );

    const agyBundle = buildTargetBundle(agentreePlugin, antigravityCliAdapter, {
      nodeBin: "node",
    });
    if (!agyBundle.ok) {
      throw new Error(agyBundle.error.message);
    }
    const agyPaths = agyBundle.value.files.map((f) => f.relativePath);
    assert.ok(
      agySpec.packaging.manifest !== null &&
        agyPaths.includes(agySpec.packaging.manifest),
    );
    assert.ok(
      agySpec.packaging.hookFilePath !== null &&
        agyPaths.includes(agySpec.packaging.hookFilePath),
    );

    const hooksFile = agyBundle.value.files.find(
      (f) => f.relativePath === agySpec.packaging.hookFilePath,
    );
    assert.ok(hooksFile !== undefined && hooksFile.kind === "text");
    if (hooksFile !== undefined && hooksFile.kind === "text") {
      const parsed = JSON.parse(hooksFile.content) as Readonly<
        Record<string, Readonly<Record<string, unknown>>>
      >;
      const hookSet = parsed[agentreePlugin.metadata.name] ?? {};
      const preInvName = agySpec.events["model.before_call"]?.nativeName ?? "";
      const preToolName =
        agySpec.events["tool.before_execute"]?.nativeName ?? "";
      assert.ok(preInvName in hookSet);
      assert.ok(preToolName in hookSet);
    }

    const postInvEncoding =
      agySpec.events["model.after_call"]?.decisionEncodings["inject_context"] ??
      "";
    assert.ok(
      postInvEncoding.includes("injectSteps[].systemMessage.systemMessage"),
    );
    const encodedPrompt = antigravityProtocol.encodePrompt({
      kind: "addContext",
      text: "parity check",
    });
    assert.deepEqual(encodedPrompt, {
      injectSteps: [{ systemMessage: { systemMessage: "parity check" } }],
    });
  });

  it("reads custom manifest and hook paths dynamically from an injected registry", () => {
    const agentreePlugin = loadAgentreePlugin();
    const base = loadDefaultHarnessRegistryOrThrow();
    const baseClaude = base.harnesses["claude-code"];
    const baseAgy = base.harnesses["antigravity-cli"];
    assert.ok(baseClaude !== undefined && baseAgy !== undefined);

    const cloneWithPaths = (
      entry: Readonly<Record<string, unknown>>,
      manifest: string,
      hookFilePath: string,
    ): Readonly<Record<string, unknown>> => {
      const plugins = entry["plugins"] as Readonly<Record<string, unknown>>;
      const packaging = plugins["packaging"] as Readonly<
        Record<string, unknown>
      >;
      return {
        ...entry,
        plugins: {
          ...plugins,
          packaging: {
            ...packaging,
            "packaging.manifest": { value: manifest, format: "json" },
            "packaging.hook_file_path": { value: hookFilePath },
          },
        },
      };
    };

    const customRegistry: HarnessRegistry = {
      ...base,
      harnesses: {
        ...base.harnesses,
        "claude-code": cloneWithPaths(
          baseClaude,
          "custom/claude-manifest.json",
          "custom/claude-hooks.json",
        ),
        "antigravity-cli": cloneWithPaths(
          baseAgy,
          "custom/agy-manifest.json",
          "custom/agy-hooks.json",
        ),
      },
    };

    const customClaude = buildTargetBundle(
      agentreePlugin,
      createClaudeCodeAdapter(customRegistry),
      { nodeBin: "node" },
    );
    if (!customClaude.ok) {
      throw new Error(customClaude.error.message);
    }
    const customClaudePaths = customClaude.value.files.map(
      (f) => f.relativePath,
    );
    assert.ok(customClaudePaths.includes("custom/claude-manifest.json"));
    assert.ok(customClaudePaths.includes("custom/claude-hooks.json"));

    const customAgy = buildTargetBundle(
      agentreePlugin,
      createAntigravityCliAdapter(customRegistry),
      { nodeBin: "node" },
    );
    if (!customAgy.ok) {
      throw new Error(customAgy.error.message);
    }
    const customAgyPaths = customAgy.value.files.map((f) => f.relativePath);
    assert.ok(customAgyPaths.includes("custom/agy-manifest.json"));
    assert.ok(customAgyPaths.includes("custom/agy-hooks.json"));

    const guardPlugin = loadPluginYaml(
      path.join(
        REPO_ROOT,
        "tests",
        "unit",
        "fixtures",
        "four-harness-guard",
        "plugin.yaml",
      ),
    );
    if (!guardPlugin.ok) {
      throw new Error(guardPlugin.error);
    }

    const baseCodex = base.harnesses["codex"];
    const baseOpenCode = base.harnesses["opencode"];
    assert.ok(baseCodex !== undefined && baseOpenCode !== undefined);

    const fourHarnessCustomRegistry: HarnessRegistry = {
      ...customRegistry,
      harnesses: {
        ...customRegistry.harnesses,
        codex: cloneWithPaths(
          baseCodex,
          "custom/codex-manifest.json",
          "custom/codex-hooks.json",
        ),
        opencode: cloneWithPaths(
          baseOpenCode,
          "custom/opencode-package.json",
          "custom/opencode-hooks.json",
        ),
      },
    };

    const customCodex = buildTargetBundle(
      guardPlugin.value,
      createCodexAdapter(fourHarnessCustomRegistry),
      { nodeBin: "node" },
    );
    if (!customCodex.ok) {
      throw new Error(customCodex.error.message);
    }
    const customCodexPaths = customCodex.value.files.map((f) => f.relativePath);
    assert.ok(customCodexPaths.includes("custom/codex-manifest.json"));
    assert.ok(customCodexPaths.includes("custom/codex-hooks.json"));

    const customOpenCode = buildTargetBundle(
      guardPlugin.value,
      createOpenCodeAdapter(fourHarnessCustomRegistry),
      { nodeBin: "node" },
    );
    if (!customOpenCode.ok) {
      throw new Error(customOpenCode.error.message);
    }
    const customOpenCodePaths = customOpenCode.value.files.map(
      (f) => f.relativePath,
    );
    assert.ok(customOpenCodePaths.includes("custom/opencode-package.json"));
  });

  it("builds a cross-harness guard across all four canonical targets in lockstep with registry specs", () => {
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

    const registry = loadDefaultHarnessRegistryOrThrow();
    const specs = extractAllHarnessHookPluginSpecs(registry);
    if (!specs.ok) {
      throw new Error(specs.error);
    }

    const codexProto = createCodexProtocol(
      codexToolConfigFromSpec(specs.value["codex"]),
    );
    const openCodeProto = createOpenCodeProtocol(
      openCodeToolConfigFromSpec(specs.value["opencode"]),
    );
    assert.equal(
      codexProto.decodePreTool({
        tool_name: "Bash",
        tool_input: { command: "ls" },
      }).ok,
      true,
    );
    assert.equal(
      openCodeProto.decodePreTool({
        tool: "shell",
        input: { command: "ls" },
      }).ok,
      true,
    );

    const built = buildPluginBundles(loaded.value, DEFAULT_ADAPTERS, {
      nodeBin: "node",
    });
    if (!built.ok) {
      throw new Error(built.error.message);
    }
    assert.equal(built.value.length, 4);

    for (const bundle of built.value) {
      const spec: HarnessHookPluginSpec = specs.value[bundle.target];
      const paths = bundle.files.map((f) => f.relativePath);
      assert.ok(
        spec.packaging.manifest !== null &&
          paths.includes(spec.packaging.manifest),
        `Target '${bundle.target}' missing manifest '${spec.packaging.manifest}'`,
      );
      if (bundle.target === "opencode") {
        assert.ok(paths.includes("index.mjs"));
        assert.ok(paths.includes("opencode-config.json"));
      } else {
        assert.ok(
          spec.packaging.hookFilePath !== null &&
            paths.includes(spec.packaging.hookFilePath),
          `Target '${bundle.target}' missing hook file '${spec.packaging.hookFilePath}'`,
        );
      }
    }

    assert.equal(codexAdapter.target, "codex");
    assert.equal(openCodeAdapter.target, "opencode");
  });
});

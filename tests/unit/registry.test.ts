import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  extractAllHarnessHookPluginSpecs,
  type HarnessHookPluginSpec,
  loadHarnessRegistry,
  parseHarnessRegistry,
  REGISTRY_ADAPTER_TARGETS,
} from "../../src/registry.ts";

describe("agent-harness-specs compiled registry", () => {
  it("rejects malformed registry roots", () => {
    assert.equal(parseHarnessRegistry(null).ok, false);
    assert.equal(parseHarnessRegistry({}).ok, false);
    assert.equal(
      parseHarnessRegistry({ schema_version: 1, canonical: {} }).ok,
      false,
    );
  });

  it("loads all four target harness hook/plugin specs from AGENT_HARNESS_SPECS_REGISTRY", () => {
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
      assert.ok(spec.executionModel.failPolicy.defaultPolicy.length > 0);
      assert.ok(spec.packaging.activationScopes.length > 0);
    }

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

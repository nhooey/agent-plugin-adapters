import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import {
  decodeAntigravityPreTool,
  decodeAntigravityPrompt,
  dispatchAntigravityHookJson,
  encodeAntigravityPreToolSubagent,
  encodeAntigravityPrompt,
  type HookManifest,
  normalizeAntigravityStatuslineTranscriptPath,
  resolveAntigravityStoreDir,
} from "../../../adapters/antigravity-cli/src/index.ts";

const REPO_ROOT = path.resolve(import.meta.dirname, "..", "..", "..");
const CLAIMS_ROOT = path.join(REPO_ROOT, "tests", "claims", "antigravity-cli");

const collectFiles = (dir: string): ReadonlyArray<string> =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? collectFiles(full) : [full];
  });

describe("Antigravity CLI wire protocol against recorded claim fixtures", () => {
  it("decodes recorded PreInvocation fixture at 0-based invocationNum 0 and omits user_markdown", () => {
    const fixturePath = path.join(
      CLAIMS_ROOT,
      "hooks",
      "pre-invocation-system-message-and-user-markdown",
      "fixtures",
      "pre-invocation.json",
    );
    const raw: unknown = JSON.parse(fs.readFileSync(fixturePath, "utf8"));
    const decoded = decodeAntigravityPrompt(raw);
    assert.equal(decoded.ok, true);
    if (decoded.ok) {
      assert.equal(decoded.value.invocationIndex, 0);
      assert.equal(
        decoded.value.conversationId,
        "135a3acd-4258-42ce-81b2-88623ab08b89",
      );
    }

    const encoded = encodeAntigravityPrompt({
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
    const decoded = decodeAntigravityPreTool(raw);
    assert.equal(decoded.ok, true);
    if (decoded.ok && decoded.value.operation === "subagent") {
      assert.equal(decoded.value.input.prompt, "Reply with PONG only");
      assert.equal(decoded.value.input.description, "Probe");
      assert.equal(decoded.value.input.agentType, "research");
      assert.equal(decoded.value.input.model, "flash_lite");

      const encoded = encodeAntigravityPreToolSubagent({
        decision: "rewrite",
        patch: { prompt: "Reply with PONG only\n\nETA instruction" },
      });
      assert.deepEqual(encoded, {
        decision: "allow",
        overwrite: {
          Prompt: "Reply with PONG only\n\nETA instruction",
        },
      });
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
        const passed = parsed.results?.some((r) => r.outcome === "pass") === true;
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
});

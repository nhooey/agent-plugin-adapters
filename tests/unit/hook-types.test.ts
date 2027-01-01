import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type {
  AntigravityStatusLineContextWindow,
  AntigravityStatusLineInput,
  AntigravityStatusLineModel,
  AntigravityStatusLineQuotaBucket,
  AntigravityStatusLineSandbox,
  AntigravityStatusLineVcs,
  AntigravityStatusLineWorkspace,
} from "../../src/index.ts";
import statuslineStdinFixture from "../claims/antigravity-cli/statusline/stdin-and-multiline-stdout/fixtures/statusline-stdin.json" with {
  type: "json",
};

type AssertNever<T extends never> = T;

export type NoUnknownStatusLineTopLevelKeys = AssertNever<
  Exclude<keyof typeof statuslineStdinFixture, keyof AntigravityStatusLineInput>
>;
export type NoUnknownStatusLineWorkspaceKeys = AssertNever<
  Exclude<
    keyof typeof statuslineStdinFixture.workspace,
    keyof AntigravityStatusLineWorkspace
  >
>;
export type NoUnknownStatusLineModelKeys = AssertNever<
  Exclude<
    keyof typeof statuslineStdinFixture.model,
    keyof AntigravityStatusLineModel
  >
>;
export type NoUnknownStatusLineContextWindowKeys = AssertNever<
  Exclude<
    keyof typeof statuslineStdinFixture.context_window,
    keyof AntigravityStatusLineContextWindow
  >
>;
export type NoUnknownStatusLineQuotaBucketKeys = AssertNever<
  Exclude<
    keyof (typeof statuslineStdinFixture.quota)["gemini-5h"],
    keyof AntigravityStatusLineQuotaBucket
  >
>;
export type NoUnknownStatusLineSandboxKeys = AssertNever<
  Exclude<
    keyof typeof statuslineStdinFixture.sandbox,
    keyof AntigravityStatusLineSandbox
  >
>;
export type NoUnknownStatusLineVcsKeys = AssertNever<
  Exclude<
    keyof typeof statuslineStdinFixture.vcs,
    keyof AntigravityStatusLineVcs
  >
>;

const acceptStatusLineInput = (
  input: AntigravityStatusLineInput,
): AntigravityStatusLineInput => input;

describe("AntigravityStatusLineInput wire contract", () => {
  it("matches the recorded snake_case statusline-stdin.json claim fixture", () => {
    const typedFixture: AntigravityStatusLineInput =
      statuslineStdinFixture satisfies AntigravityStatusLineInput;

    assert.equal(
      typedFixture.conversation_id,
      "aed6b397-654b-434c-be53-e83c1acb29b5",
    );
    assert.equal(
      typedFixture.session_id,
      "aed6b397-654b-434c-be53-e83c1acb29b5",
    );
    assert.equal(typedFixture.agent_state, "working");
    assert.equal(typedFixture.cwd, "/workspace/project");
    assert.equal(typedFixture.workspace?.current_dir, "/workspace/project");
    assert.equal(typedFixture.workspace?.project_dir, "/workspace/project");
    assert.equal(typedFixture.terminal_width, 120);
    assert.equal(
      typedFixture.transcript_path,
      "/app-data/.gemini/antigravity/brain/aed6b397-654b-434c-be53-e83c1acb29b5/.system_generated/logs/transcript.jsonl",
    );
    assert.equal(typedFixture.model?.id, "Gemini 4 Hydrogen (Low)");
    assert.equal(typedFixture.model?.display_name, "Gemini 4 Hydrogen (Low)");
    assert.equal(typedFixture.model?.effort, "low");
    assert.equal(typedFixture.context_window?.context_window_size, 1048576);
    assert.equal(
      typedFixture.quota?.["gemini-5h"]?.remaining_fraction,
      0.9897613,
    );
  });

  it("rejects legacy camelCase properties at compile time", () => {
    const checked = acceptStatusLineInput({
      // @ts-expect-error Antigravity statusLine stdin uses snake_case conversation_id
      conversationId: "legacy-camel-case",
    });
    assert.equal(checked.conversation_id, undefined);
  });
});

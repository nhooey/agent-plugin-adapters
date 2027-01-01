/**
 * Shared readonly TypeScript wire-protocol types for all four canonical
 * coding-agent harnesses so downstream TypeScript plugins can import one
 * typed contract instead of vendoring per-harness `.d.ts` stubs.
 */

// ---------------------------------------------------------------------------
// Claude Code hooks
// ---------------------------------------------------------------------------

export type ClaudeHookEventName =
  | "PreToolUse"
  | "PostToolUse"
  | "PostToolUseFailure"
  | "UserPromptSubmit"
  | "SessionStart"
  | "SessionEnd"
  | "Stop"
  | "SubagentStart"
  | "SubagentStop"
  | "PreCompact";

export type ClaudeHookCommonInput = {
  readonly session_id: string;
  readonly transcript_path?: string;
  readonly cwd: string;
  readonly permission_mode?: string;
  readonly hook_event_name: ClaudeHookEventName;
};

export type ClaudePreToolUseInput = ClaudeHookCommonInput & {
  readonly hook_event_name: "PreToolUse";
  readonly tool_name: string;
  readonly tool_input: Readonly<Record<string, unknown>>;
  readonly tool_use_id?: string;
};

export type ClaudePostToolUseInput = ClaudeHookCommonInput & {
  readonly hook_event_name: "PostToolUse";
  readonly tool_name: string;
  readonly tool_input: Readonly<Record<string, unknown>>;
  readonly tool_response?: unknown;
  readonly tool_use_id?: string;
};

export type ClaudeUserPromptSubmitInput = ClaudeHookCommonInput & {
  readonly hook_event_name: "UserPromptSubmit";
  readonly prompt: string;
};

export type ClaudePermissionDecision = "allow" | "deny" | "ask";

export type ClaudePreToolUseOutput = {
  readonly continue?: boolean;
  readonly stopReason?: string;
  readonly systemMessage?: string;
  readonly hookSpecificOutput?: {
    readonly hookEventName: "PreToolUse";
    readonly permissionDecision?: ClaudePermissionDecision;
    readonly permissionDecisionReason?: string;
    readonly updatedInput?: Readonly<Record<string, unknown>>;
    readonly additionalContext?: string;
  };
};

export type ClaudeUserPromptSubmitOutput = {
  readonly continue?: boolean;
  readonly stopReason?: string;
  readonly systemMessage?: string;
  readonly hookSpecificOutput?: {
    readonly hookEventName: "UserPromptSubmit";
    readonly additionalContext?: string;
  };
};

// ---------------------------------------------------------------------------
// Antigravity CLI hooks & status line
// ---------------------------------------------------------------------------

export type AntigravityHookEventName =
  | "PreToolUse"
  | "PostToolUse"
  | "PreInvocation"
  | "PostInvocation"
  | "SessionStart"
  | "SessionEnd";

export type AntigravityHookCommonInput = {
  readonly conversationId: string;
  readonly rootConversationId?: string;
  readonly workspacePaths?: ReadonlyArray<string>;
  readonly transcriptPath?: string;
  readonly artifactDirectoryPath?: string;
  readonly modelName?: string;
  readonly lastUserInput?: string;
  readonly hookEventName?: AntigravityHookEventName;
  readonly cwd?: string;
};

export type AntigravityPreToolUseInput = AntigravityHookCommonInput & {
  readonly toolCall: {
    readonly name: string;
    readonly args: Readonly<Record<string, unknown>>;
  };
};

export type AntigravityPreToolUseDecision =
  | "allow"
  | "deny"
  | "ask"
  | "force_ask";

export type AntigravityPreToolUseOutput = {
  readonly decision?: AntigravityPreToolUseDecision;
  readonly reason?: string;
  readonly overwrite?: Readonly<Record<string, unknown>>;
  readonly metadata?: Readonly<Record<string, unknown>>;
};

export type AntigravityPreInvocationInput = AntigravityHookCommonInput & {
  readonly invocationIndex?: number;
};

export type AntigravityPreInvocationOutput = {
  readonly injectSteps?: ReadonlyArray<{
    readonly systemMessage?: { readonly systemMessage: string };
  }>;
  readonly metadata?: Readonly<Record<string, unknown>>;
};

export type AntigravityStatusLineInput = {
  readonly conversationId: string;
  readonly rootConversationId?: string;
  readonly transcriptPath?: string;
  readonly modelName?: string;
  readonly cwd?: string;
  readonly workspacePaths?: ReadonlyArray<string>;
};

// ---------------------------------------------------------------------------
// Codex hooks
// ---------------------------------------------------------------------------

export type CodexHookEventName =
  | "PreToolUse"
  | "PostToolUse"
  | "UserPromptSubmit"
  | "PreModelRequest"
  | "SessionStart"
  | "Stop";

export type CodexHookCommonInput = {
  readonly session_id: string;
  readonly transcript_path?: string;
  readonly cwd: string;
  readonly hook_event_name: CodexHookEventName;
  readonly model?: string;
};

export type CodexPreToolUseInput = CodexHookCommonInput & {
  readonly hook_event_name: "PreToolUse";
  readonly tool_name: string;
  readonly tool_input: Readonly<Record<string, unknown>>;
  readonly tool_use_id?: string;
};

export type CodexPermissionDecision = "allow" | "deny";

export type CodexPreToolUseOutput = {
  readonly continue?: boolean;
  readonly stopReason?: string;
  readonly systemMessage?: string;
  readonly hookSpecificOutput?: {
    readonly hookEventName: "PreToolUse";
    readonly permissionDecision?: CodexPermissionDecision;
    readonly permissionDecisionReason?: string;
    readonly updatedInput?: Readonly<Record<string, unknown>>;
    readonly additionalContext?: string;
  };
};

export type CodexUserPromptSubmitInput = CodexHookCommonInput & {
  readonly hook_event_name: "UserPromptSubmit";
  readonly prompt: string;
  readonly turn_id?: string;
};

export type CodexUserPromptSubmitOutput = {
  readonly continue?: boolean;
  readonly systemMessage?: string;
  readonly hookSpecificOutput?: {
    readonly hookEventName: "UserPromptSubmit";
    readonly additionalContext?: string;
  };
};

// ---------------------------------------------------------------------------
// OpenCode V2 in-process plugin API
// ---------------------------------------------------------------------------

export type OpenCodeToolBeforeEvent = {
  readonly id?: string;
  readonly sessionID?: string;
  readonly tool: string;
  input: Record<string, unknown>;
  readonly codemode?: boolean;
};

export type OpenCodeToolAfterEvent = {
  readonly id?: string;
  readonly sessionID?: string;
  readonly tool: string;
  readonly status?: string;
  result: unknown;
};

export type OpenCodeSessionPromptEvent = {
  readonly sessionID?: string;
  readonly cwd?: string;
  readonly prompt?: {
    text?: string;
    files?: Array<Record<string, unknown>>;
    skills?: Array<Record<string, unknown>>;
  };
  metadata?: Record<string, unknown>;
};

export type OpenCodePermissionRequest = {
  readonly permission: string;
  readonly reason: string;
  readonly force?: boolean;
};

export type OpenCodePluginContext = {
  readonly tool: {
    readonly hook: (
      name: "execute.before" | "execute.after",
      callback: (
        event: OpenCodeToolBeforeEvent | OpenCodeToolAfterEvent,
      ) => void | Promise<void>,
    ) => void;
  };
  readonly session: {
    readonly hook: (
      name: "prompt" | "experimental.idle",
      callback: (event: OpenCodeSessionPromptEvent) => void | Promise<void>,
    ) => void;
  };
  readonly permission?: {
    readonly assert: (request: OpenCodePermissionRequest) => Promise<void>;
  };
};

export type OpenCodePluginModule = {
  readonly id: string;
  readonly setup: (ctx: OpenCodePluginContext) => void | Promise<void>;
};

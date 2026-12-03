import path from "node:path";
import {
  definePlugin,
  guardSubagent,
  onPrompt,
  receiptSurface,
  skill,
  statusSurface,
} from "../../sdk/src/index.ts";

const ASSETS_DIR = path.join(import.meta.dirname, "assets");

export const plugin = definePlugin({
  name: "agentree-statusline",
  version: "0.5.92",
  description:
    "Your coding-agent session and its subagents as a live tree above the prompt, with cost, plan usage and timing.",
  author: {
    name: "Neil Hooey",
  },
  homepage: "https://github.com/nhooey/agentree-statusline",
  repository: "https://github.com/nhooey/agentree-statusline",
  keywords: [
    "statusline",
    "subagents",
    "cost-tracking",
    "token-usage",
  ],
  features: [
    skill({
      id: "eta-skill",
      skillName: "coding-agent-usage-line-report-eta",
      files: [
        {
          relativePath: "SKILL.md",
          sourcePath: path.join(
            ASSETS_DIR,
            "coding-agent-usage-line-report-eta",
            "SKILL.md",
          ),
        },
      ],
      capability: {
        requires: ["skill.declarative"],
      },
    }),
    onPrompt({
      id: "eta-prompt-context",
      oncePerConversation: true,
      contextAsset: {
        bundlePath: "hooks/eta-instruction.md",
        sourcePath: path.join(ASSETS_DIR, "eta-instruction.md"),
      },
      capability: {
        requires: ["prompt.addContext"],
        else: "off",
      },
    }),
    guardSubagent({
      id: "eta-subagent-prompt",
      appendAsset: {
        bundlePath: "hooks/eta-instruction.md",
        sourcePath: path.join(ASSETS_DIR, "eta-instruction.md"),
      },
      capability: {
        requires: ["tool.before.rewrite"],
        else: "off",
      },
    }),
    statusSurface({
      id: "status-tree",
      claudeMod: {
        entryModule: "./register.tsx",
        typesEntry: "./types/index.d.ts",
        runtimeSubdirs: [
          "defaults",
          "hooks",
          "src",
          "types",
        ],
      },
      companionCommand: {
        binName: "agentree-statusline",
        runtimeToolPath: "tools/antigravity-statusline.ts",
        runtimeSubdirs: [
          "defaults",
          "src",
          "tools",
        ],
      },
      fallbackSkill: {
        fallbackId: "on-demand-skill",
        skillName: "agentree",
        files: [
          {
            relativePath: "SKILL.md",
            sourcePath: path.join(ASSETS_DIR, "agentree", "SKILL.md"),
          },
        ],
      },
      capability: {
        requires: [
          "ui.status.inprocess",
          "transcript.tokens",
          "transcript.subagents",
        ],
        fallbacks: [
          {
            id: "companion",
            requires: [
              "ui.status.companion",
              "transcript.tokens",
              "transcript.subagents",
            ],
          },
          {
            id: "on-demand-skill",
            requires: ["skill.declarative"],
          },
        ],
        else: "fail-build",
      },
    }),
    receiptSurface({
      id: "turn-receipt",
      capability: {
        requires: ["ui.receipt.inline"],
        else: "off",
      },
    }),
  ],
});

export default plugin;

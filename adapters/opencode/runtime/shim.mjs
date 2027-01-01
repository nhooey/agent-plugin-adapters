import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const appendMissingText = (current, addition) => {
  const trimmed = addition.trim();
  if (trimmed.length === 0 || current.includes(trimmed)) {
    return current;
  }
  const separator = current.endsWith("\n") ? "\n" : "\n\n";
  return `${current}${separator}${trimmed}`;
};

const runExecutableJson = (command, args, payload, cwd, timeoutSeconds) =>
  new Promise((resolve, reject) => {
    const child = execFile(
      command,
      args,
      {
        cwd,
        encoding: "utf8",
        ...(timeoutSeconds !== undefined
          ? { timeout: timeoutSeconds * 1000 }
          : {}),
      },
      (error, stdout, stderr) => {
        if (error !== null) {
          reject(
            new Error(
              `OpenCode hook executable '${command}' failed: ${stderr || error.message}`,
            ),
          );
          return;
        }
        const trimmed = stdout.trim();
        if (trimmed.length === 0) {
          resolve({});
          return;
        }
        try {
          resolve(JSON.parse(trimmed));
        } catch (parseError) {
          reject(
            new Error(
              `OpenCode hook executable '${command}' returned invalid JSON: ${
                parseError instanceof Error
                  ? parseError.message
                  : String(parseError)
              }`,
            ),
          );
        }
      },
    );
    if (child.stdin !== null) {
      child.stdin.end(JSON.stringify(payload));
    }
  });

const resolveBundleCommand = (command, pluginDir) =>
  command.startsWith("./") || command.startsWith("../")
    ? path.resolve(pluginDir, command)
    : command;

const createToolError = (reason) => {
  const error = new Error(reason);
  error.name = "Tool.Error";
  return error;
};

export const createOpenCodePlugin = (config, pluginDir) => ({
  id: config.id,
  setup: (ctx) => {
    const seenSessions = new Set();

    if (Array.isArray(config.guards) && config.guards.length > 0) {
      ctx.tool.hook("execute.before", async (event) => {
        const matchingGuards = config.guards.filter(
          (guard) =>
            guard.matchers.length === 0 ||
            guard.matchers.includes(event.tool),
        );

        for (const guard of matchingGuards) {
          if (guard.kind === "appendPrompt") {
            const addition = fs.readFileSync(
              path.resolve(pluginDir, guard.appendPath),
              "utf8",
            );
            const currentPrompt =
              event.input !== undefined &&
              event.input !== null &&
              typeof event.input.prompt === "string"
                ? event.input.prompt
                : undefined;
            if (currentPrompt !== undefined) {
              const updated = appendMissingText(currentPrompt, addition);
              if (updated !== currentPrompt) {
                event.input = {
                  ...event.input,
                  prompt: updated,
                };
              }
            }
            continue;
          }

          if (guard.kind === "exec") {
            const command = resolveBundleCommand(guard.command, pluginDir);
            const answer = await runExecutableJson(
              command,
              guard.args ?? [],
              {
                tool: event.tool,
                input: event.input ?? {},
                id: event.id,
                sessionID: event.sessionID,
                operation: guard.operation,
              },
              pluginDir,
              guard.timeoutSeconds,
            );

            if (answer === null || typeof answer !== "object") {
              continue;
            }
            if (answer.decision === "deny") {
              throw createToolError(
                typeof answer.reason === "string"
                  ? answer.reason
                  : `Tool '${event.tool}' denied by '${guard.id}'`,
              );
            }
            if (answer.decision === "rewrite" && answer.patch !== undefined) {
              event.input = {
                ...(event.input ?? {}),
                ...answer.patch,
              };
            }
            if (
              answer.decision === "ask" ||
              answer.decision === "force_ask"
            ) {
              if (
                ctx.permission !== undefined &&
                typeof ctx.permission.assert === "function"
              ) {
                await ctx.permission.assert({
                  permission: event.tool,
                  reason:
                    typeof answer.reason === "string"
                      ? answer.reason
                      : `Approval requested by '${guard.id}'`,
                  force: answer.decision === "force_ask",
                });
              }
            }
          }
        }
      });
    }

    if (Array.isArray(config.promptHooks) && config.promptHooks.length > 0) {
      ctx.session.hook("prompt", async (event) => {
        const sessionKey =
          typeof event.sessionID === "string" ? event.sessionID : "default";

        for (const hook of config.promptHooks) {
          const seenKey = `${hook.id}:${sessionKey}`;
          if (hook.oncePerConversation && seenSessions.has(seenKey)) {
            continue;
          }

          const textToInject =
            hook.kind === "injectContext"
              ? fs.readFileSync(
                  path.resolve(pluginDir, hook.contextPath),
                  "utf8",
                )
              : await (async () => {
                  const command = resolveBundleCommand(hook.command, pluginDir);
                  const answer = await runExecutableJson(
                    command,
                    hook.args ?? [],
                    {
                      sessionID: sessionKey,
                      prompt: event.prompt?.text ?? "",
                    },
                    pluginDir,
                    hook.timeoutSeconds,
                  );
                  return answer !== null &&
                    typeof answer === "object" &&
                    answer.kind === "addContext" &&
                    typeof answer.text === "string"
                    ? answer.text
                    : undefined;
                })();

          if (textToInject !== undefined && textToInject.trim().length > 0) {
            if (hook.oncePerConversation) {
              seenSessions.add(seenKey);
            }
            if (event.prompt !== undefined && event.prompt !== null) {
              if (Array.isArray(event.prompt.files)) {
                event.prompt.files.push({
                  name: `${hook.id}.md`,
                  content: textToInject,
                });
              } else if (typeof event.prompt.text === "string") {
                event.prompt.text = appendMissingText(
                  event.prompt.text,
                  textToInject,
                );
              }
            }
          }
        }
      });
    }
  },
});

const loadDefaultPlugin = () => {
  const pluginDir = path.dirname(fileURLToPath(import.meta.url));
  const configPath = path.join(pluginDir, "opencode-config.json");
  if (!fs.existsSync(configPath)) {
    return createOpenCodePlugin({ id: "opencode-plugin", guards: [], promptHooks: [] }, pluginDir);
  }
  const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
  return createOpenCodePlugin(config, pluginDir);
};

export default loadDefaultPlugin();

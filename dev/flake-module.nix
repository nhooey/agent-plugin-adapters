{
  inputs,
  self,
  ...
}:
{
  imports = [
    # Bundles numtide/devshell, the skills startup that installs
    # nix/skills-devshell/'s skills into .agents/skills, and the check, fmt,
    # update-flake, reap-skills and update-skills-devshell commands.
    inputs.agent-skills-nix.flakeModules.devshellSkills
    inputs.treefmt-nix.flakeModule
  ];

  agent-skills-nix.devshellSkills = {
    name = "agent-plugin-adapters";
    dir = "nix/skills-devshell";
    motd = ''
      {bold}{14}🧠 Entering the agent-plugin-adapters dev shell{reset}
      Run {bold}menu{reset} to list available commands.
    '';
  };

  perSystem =
    { pkgs, system, ... }:
    let
      workspace = import ../nix/workspace.nix { inherit pkgs; };
      inherit (workspace) nodejs workspaceNodeModules workspaceSrc;

      plansPkg = inputs.declarative-plans.packages.${system}.plans;
      markdownSentencePerLinePkg = inputs.document-skills.packages.${system}.markdown-sentence-per-line;
    in
    {
      devshells.default = {
        packages = [
          nodejs
          plansPkg
          markdownSentencePerLinePkg
          pkgs.babashka
          pkgs.git
          pkgs.python3
          pkgs.yq-go
        ];
        env = [
          {
            name = "WORKSPACE_NODE_MODULES";
            value = "${workspaceNodeModules}/node_modules";
          }
        ];
        devshell.startup.link-node-modules.text = builtins.readFile ../nix/link-node-modules.sh;
        commands = [
          # build
          {
            category = "build";
            name = "plugin-build";
            help = "emit per-harness plugin bundles from a PluginSpec module";
            command = ''node "$PRJ_ROOT/sdk/src/cli.ts" "$@"'';
          }

          # test
          {
            category = "test";
            name = "tests";
            help = "run SDK, adapter, and example plugin test suites";
            command = ''node --test "$PRJ_ROOT/sdk/test/sdk.test.ts" "$PRJ_ROOT/harnesses/claude-code/adapter/test/adapter.test.ts" "$PRJ_ROOT/harnesses/antigravity-cli/adapter/test/adapter.test.ts" "$PRJ_ROOT/examples/agentree-statusline/test/plugin.test.ts" "$@"'';
          }
          {
            category = "test";
            name = "typecheck";
            help = "type-check SDK, adapters, and example plugins";
            command = ''"$PRJ_ROOT/node_modules/.bin/tsc" --noEmit -p "$PRJ_ROOT/tsconfig.json" "$@"'';
          }
        ];
      };

      checks = {
        workspace =
          pkgs.runCommand "agent-plugin-adapters-workspace-checks"
            {
              nativeBuildInputs = [
                nodejs
              ];
              src = workspaceSrc;
              workspaceNodeModules = "${workspaceNodeModules}/node_modules";
            }
            ''
              bash ${../nix/check-workspace.sh}
              touch "$out"
            '';

        plans =
          pkgs.runCommand "plans-check"
            {
              nativeBuildInputs = [
                plansPkg
                pkgs.jq
              ];
            }
            ''
              set -euo pipefail
              out_json=$(plans -C ${self} check --json)
              echo "$out_json"
              jq -e '.ok == true and (.errors | length == 0) and (.warnings | length == 0)' <<<"$out_json" >/dev/null
              touch "$out"
            '';
      };

      treefmt = {
        projectRootFile = "flake.nix";
        programs.nixfmt.enable = true;
        settings.formatter.markdown-sentence-per-line = {
          command = pkgs.lib.getExe markdownSentencePerLinePkg;
          includes = [ "*.md" ];
        };
      };
    };
}

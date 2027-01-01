{
  inputs,
  self,
  ...
}:
{
  imports = [
    inputs.devshell.flakeModule
    inputs.treefmt-nix.flakeModule
  ];

  perSystem =
    { pkgs, system, ... }:
    let
      workspace = import ../nix/workspace.nix { inherit pkgs; };
      inherit (workspace)
        esbuild
        nodejs
        workspaceNodeModules
        workspaceSrc
        ;

      plansPkg = inputs.declarative-plans.packages.${system}.plans;
      markdownSentencePerLinePkg = inputs.document-skills.packages.${system}.markdown-sentence-per-line;
      harnessSpecsRegistryJson = inputs.agent-harness-specs.lib.registryJsonPath;
    in
    {
      devshells.default = {
        name = "agent-plugin-adapters";
        motd = ''
          {bold}{14}🧠 Entering the agent-plugin-adapters dev shell{reset}
          Run {bold}menu{reset} to list available commands.
        '';
        packages = [
          esbuild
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
          {
            name = "AGENT_HARNESS_SPECS_REGISTRY";
            value = "${harnessSpecsRegistryJson}";
          }
          {
            name = "ESBUILD_BIN";
            value = "${esbuild}/bin/esbuild";
          }
        ];
        devshell.startup.link-node-modules.text = builtins.readFile ../scripts/link-node-modules.sh;
        commands = [
          # build
          {
            category = "build";
            name = "plugin-build";
            help = "emit per-harness plugin bundles from a PluginSpec module";
            command = ''node "$PRJ_ROOT/src/cli.ts" "$@"'';
          }

          # test
          {
            category = "test";
            name = "tests";
            help = "run SDK, adapter, and example plugin test suites";
            command = ''node --test "$PRJ_ROOT/tests/unit/sdk.test.ts" "$PRJ_ROOT/tests/unit/registry.test.ts" "$PRJ_ROOT/tests/unit/adapters/claude-code.test.ts" "$PRJ_ROOT/tests/unit/adapters/antigravity-cli.test.ts" "$PRJ_ROOT/tests/unit/examples/agentree-statusline.test.ts" "$@"'';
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
                esbuild
                nodejs
              ];
              src = workspaceSrc;
              workspaceNodeModules = "${workspaceNodeModules}/node_modules";
              AGENT_HARNESS_SPECS_REGISTRY = "${harnessSpecsRegistryJson}";
              ESBUILD_BIN = "${esbuild}/bin/esbuild";
            }
            ''
              bash ${../scripts/check-workspace.sh}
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

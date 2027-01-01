{
  inputs,
  self,
  ...
}:
{
  imports = [
    inputs.devshell.flakeModule
    inputs.treefmt-nix.flakeModule
    inputs.nix-dev-modules.flakeModules.default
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
            command = ''node --test "$PRJ_ROOT/tests/unit/sdk.test.ts" "$PRJ_ROOT/tests/unit/hook-types.test.ts" "$PRJ_ROOT/tests/unit/registry.test.ts" "$PRJ_ROOT/tests/unit/adapters/claude-code.test.ts" "$PRJ_ROOT/tests/unit/adapters/antigravity-cli.test.ts" "$PRJ_ROOT/tests/unit/adapters/codex.test.ts" "$PRJ_ROOT/tests/unit/adapters/opencode.test.ts" "$PRJ_ROOT/tests/unit/examples/agentree-statusline.test.ts" "$@"'';
          }
          {
            category = "test";
            name = "typecheck";
            help = "type-check SDK, adapters, and example plugins";
            command = ''"$PRJ_ROOT/node_modules/.bin/tsc" --noEmit -p "$PRJ_ROOT/tsconfig.json" "$@"'';
          }
        ];
      };

      nixDevModules = {
        plansCheck = {
          enable = true;
          root = ../.;
          plansPackage = plansPkg;
        };
        treefmtPresets = {
          enable = true;
          markdown = false;
          shell = false;
          inherit markdownSentencePerLinePkg;
        };
        devFlakeInputShadowing.enable = true;
        flakeLockHygiene.enable = true;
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

        mk-plugin-bundles =
          let
            fourHarnessBundles = self.lib.mkPluginBundles {
              inherit pkgs;
              name = "four-harness-guard-bundles";
              src = "${workspaceSrc}/tests/unit/fixtures/four-harness-guard";
            };
          in
          pkgs.runCommand "mk-plugin-bundles-check" { } ''
            set -euo pipefail
            test -f ${fourHarnessBundles.all}/claude-code/.claude-plugin/plugin.json
            test -f ${fourHarnessBundles.all}/claude-code/hooks/hooks.json
            test -f ${fourHarnessBundles.all}/antigravity-cli/plugin.json
            test -f ${fourHarnessBundles.all}/antigravity-cli/hooks.json
            test -f ${fourHarnessBundles.all}/codex/plugin.json
            test -f ${fourHarnessBundles.all}/codex/hooks/hooks.json
            test -f ${fourHarnessBundles.all}/opencode/package.json
            test -f ${fourHarnessBundles.all}/opencode/index.mjs
            test -f ${fourHarnessBundles.byTarget.codex}/plugin.json
            test -f ${fourHarnessBundles.byTarget.opencode}/package.json
            touch "$out"
          '';

        types =
          pkgs.runCommand "agent-plugin-adapters-types-check"
            {
              nativeBuildInputs = [ nodejs ];
              typesPkg = self.packages.${system}.types;
              hookTypesDir = self.lib.hookTypesDir;
              consumerFixture = "${workspaceSrc}/tests/unit/fixtures/types-consumer";
              statuslineFixture = "${workspaceSrc}/tests/claims/antigravity-cli/statusline/stdin-and-multiline-stdout/fixtures/statusline-stdin.json";
              workspaceNodeModules = "${workspaceNodeModules}/node_modules";
            }
            ''
              bash ${../scripts/check-types.sh}
              touch "$out"
            '';
      };
    };
}

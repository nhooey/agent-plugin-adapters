{
  description = "agent-plugin-adapters: a coding-agent plugin written once, with capability-resolved adapters per harness";

  inputs = {
    # Rolling channel for Node 26 native TypeScript execution and TypeScript 7.
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    flake-parts = {
      url = "github:hercules-ci/flake-parts";
      inputs.nixpkgs-lib.follows = "nixpkgs";
    };
    systems.url = "github:nix-systems/default";
    # The dev-shell skills wiring (flakeModules.devshellSkills), which
    # bundles numtide/devshell. The skill sources are not inputs here: they
    # live only in nix/skills-devshell/'s lock, which the dev shell runs on
    # entry, so this flake stays a leaf with no skill inputs.
    agent-skills-nix = {
      url = "github:nhooey/agent-skills-nix";
      inputs.nixpkgs.follows = "nixpkgs";
    };
    treefmt-nix = {
      url = "github:numtide/treefmt-nix";
      inputs.nixpkgs.follows = "nixpkgs";
    };
    # Provides `packages.<system>.plans` for `checks.<system>.plans`.
    software-design-skills = {
      url = "github:nhooey/software-design-skills";
      inputs = {
        nixpkgs.follows = "nixpkgs";
        systems.follows = "systems";
        flake-parts.follows = "flake-parts";
        treefmt-nix.follows = "treefmt-nix";
        agent-skills-nix.follows = "agent-skills-nix";
      };
    };
  };

  outputs =
    {
      flake-parts,
      systems,
      ...
    }@inputs:
    flake-parts.lib.mkFlake { inherit inputs; } {
      systems = import systems;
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
          nodejs = pkgs.nodejs_26;

          workspaceNodeModules = pkgs.importNpmLock.buildNodeModules {
            package = builtins.fromJSON (builtins.readFile ./package.json);
            packageLock = builtins.fromJSON (builtins.readFile ./package-lock.json);
            inherit nodejs;
          };

          workspaceSrc = pkgs.lib.fileset.toSource {
            root = ./.;
            fileset = pkgs.lib.fileset.unions [
              ./package.json
              ./tsconfig.json
              ./sdk
              ./harnesses
              ./examples
            ];
          };

          pluginBuildCli = pkgs.writeShellApplication {
            name = "plugin-build";
            runtimeEnv = {
              NODE_BIN = "${nodejs}/bin/node";
              SDK_CLI = "${workspaceSrc}/sdk/src/cli.ts";
            };
            text = builtins.readFile ./nix/plugin-build.sh;
          };
        in
        {
          packages = {
            default = pluginBuildCli;
            plugin-build = pluginBuildCli;
            agentree-statusline-bundles =
              pkgs.runCommand "agentree-statusline-bundles"
                {
                  nativeBuildInputs = [ pluginBuildCli ];
                }
                ''
                  plugin-build build ${workspaceSrc}/examples/agentree-statusline/plugin.ts --out "$out" --node-bin ${nodejs}/bin/node
                '';
          };

          devshells.default = {
            packages = [
              nodejs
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
            devshell.startup.link-node-modules.text = builtins.readFile ./nix/link-node-modules.sh;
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

          checks.workspace =
            pkgs.runCommand "agent-plugin-adapters-workspace-checks"
              {
                nativeBuildInputs = [
                  nodejs
                ];
                src = workspaceSrc;
                workspaceNodeModules = "${workspaceNodeModules}/node_modules";
              }
              ''
                bash ${./nix/check-workspace.sh}
                touch "$out"
              '';

          # Validate the declarative plan tree under agents/plans/.
          checks.plans =
            pkgs.runCommand "agent-plugin-adapters-plans-check"
              {
                src = pkgs.lib.fileset.toSource {
                  root = ./.;
                  fileset = ./agents/plans;
                };
                nativeBuildInputs = [
                  inputs.software-design-skills.packages.${system}.plans
                ];
              }
              ''
                plans check --plans "$src/agents/plans"
                touch "$out"
              '';

          treefmt = {
            projectRootFile = "flake.nix";
            programs.nixfmt.enable = true;
          };
        };
    };
}

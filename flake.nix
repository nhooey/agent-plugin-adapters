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
    agent-harness-specs = {
      url = "github:nhooey/agent-harness-specs";
      inputs = {
        nixpkgs.follows = "nixpkgs";
        flake-parts.follows = "flake-parts";
        systems.follows = "systems";
      };
    };
  };

  outputs =
    {
      flake-parts,
      systems,
      ...
    }@inputs:
    let
      hookTypes = import ./nix/hook-types.nix {
        inherit (inputs.nixpkgs) lib;
      };
    in
    flake-parts.lib.mkFlake { inherit inputs; } {
      systems = import systems;

      # Partition development-only outputs (`checks`, `devShells`, `formatter`)
      # into `./dev`, keeping dev-only inputs out of the root `flake.lock` for
      # downstream consumers.
      imports = [
        inputs.flake-parts.flakeModules.partitions
      ];

      partitionedAttrs = {
        checks = "dev";
        devShells = "dev";
        formatter = "dev";
      };

      partitions.dev = {
        extraInputsFlake = ./dev;
        module = {
          imports = [
            ./dev/flake-module.nix
          ];
        };
      };

      flake.lib = {
        inherit (hookTypes) hookTypesDir;
        mkPluginBundles = import ./nix/mk-plugin-bundles.nix {
          harnessSpecsRegistryJson = inputs.agent-harness-specs.lib.registryJsonPath;
        };
      };

      perSystem =
        { pkgs, ... }:
        let
          workspace = import ./nix/workspace.nix { inherit pkgs; };
          inherit (workspace)
            esbuild
            nodejs
            workspaceSrc
            workspaceTree
            ;
          harnessSpecsRegistryJson = inputs.agent-harness-specs.lib.registryJsonPath;
          mkPluginBundles = import ./nix/mk-plugin-bundles.nix {
            inherit harnessSpecsRegistryJson;
          };

          pluginBuildCli = pkgs.writeShellApplication {
            name = "plugin-build";
            runtimeInputs = [ esbuild ];
            runtimeEnv = {
              NODE_BIN = "${nodejs}/bin/node";
              ESBUILD_BIN = "${esbuild}/bin/esbuild";
              SDK_CLI = "${workspaceTree}/src/cli.ts";
              AGENT_HARNESS_SPECS_REGISTRY = "${harnessSpecsRegistryJson}";
            };
            text = builtins.readFile ./scripts/plugin-build.sh;
          };

          agentreeBundles = mkPluginBundles {
            inherit pkgs;
            name = "agentree-statusline-bundles";
            src = "${workspaceSrc}/examples/agentree-statusline";
            targets = [
              "claude-code"
              "antigravity-cli"
            ];
          };
        in
        {
          packages = {
            default = pluginBuildCli;
            plugin-build = pluginBuildCli;
            agentree-statusline-bundles = agentreeBundles.all;
            types = hookTypes.mkTypesPackage pkgs;
          };
        };
    };
}

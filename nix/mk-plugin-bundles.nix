{ harnessSpecsRegistryJson }:
{
  pkgs,
  src,
  pluginYaml ? "plugin.yaml",
  targets ? [
    "antigravity-cli"
    "claude-code"
    "codex"
    "opencode"
  ],
  runtimeDir ? null,
  name ? "plugin-bundles",
}:
let
  workspace = import ./workspace.nix { inherit pkgs; };
  inherit (workspace)
    esbuild
    nodejs
    workspaceTree
    ;

  pluginBuildCli = pkgs.writeShellApplication {
    name = "plugin-build";
    runtimeInputs = [ esbuild ];
    runtimeEnv = {
      NODE_BIN = "${nodejs}/bin/node";
      ESBUILD_BIN = "${esbuild}/bin/esbuild";
      SDK_CLI = "${workspaceTree}/src/cli.ts";
      AGENT_HARNESS_SPECS_REGISTRY = "${harnessSpecsRegistryJson}";
    };
    text = builtins.readFile ../scripts/plugin-build.sh;
  };

  targetFlags = pkgs.lib.concatMapStringsSep " " (
    target: "--target ${pkgs.lib.escapeShellArg target}"
  ) targets;

  runtimeFlag = pkgs.lib.optionalString (
    runtimeDir != null
  ) "--runtime-dir ${pkgs.lib.escapeShellArg (toString runtimeDir)}";

  all = pkgs.runCommand name { nativeBuildInputs = [ pluginBuildCli ]; } ''
    plugin-build build ${pkgs.lib.escapeShellArg "${src}/${pluginYaml}"} \
      --out "$out" \
      --node-bin ${pkgs.lib.escapeShellArg "${nodejs}/bin/node"} \
      ${targetFlags} ${runtimeFlag}
  '';

  byTarget = pkgs.lib.genAttrs targets (
    target:
    pkgs.runCommand "${name}-${target}" { nativeBuildInputs = [ pluginBuildCli ]; } ''
      tmp_out="$(mktemp -d)"
      plugin-build build ${pkgs.lib.escapeShellArg "${src}/${pluginYaml}"} \
        --out "$tmp_out" \
        --target ${pkgs.lib.escapeShellArg target} \
        --node-bin ${pkgs.lib.escapeShellArg "${nodejs}/bin/node"} \
        ${runtimeFlag}
      mv "$tmp_out/${target}" "$out"
    ''
  );
in
{
  inherit all byTarget;
}

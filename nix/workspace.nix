{ pkgs }:
let
  # Rolling channel for Node 26 native TypeScript execution and TypeScript 7.
  nodejs = pkgs.nodejs_26;

  workspaceNodeModules = pkgs.importNpmLock.buildNodeModules {
    package = builtins.fromJSON (builtins.readFile ../package.json);
    packageLock = builtins.fromJSON (builtins.readFile ../package-lock.json);
    inherit nodejs;
  };

  workspaceSrc = pkgs.lib.fileset.toSource {
    root = ../.;
    fileset = pkgs.lib.fileset.unions [
      ../package.json
      ../tsconfig.json
      ../src
      ../adapters
      ../examples
      ../tests
    ];
  };
in
{
  inherit nodejs workspaceNodeModules workspaceSrc;
}

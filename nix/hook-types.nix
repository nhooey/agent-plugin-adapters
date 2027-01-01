{ lib }:
let
  hookTypesDir = lib.fileset.toSource {
    root = ../src;
    fileset = ../src/hook-types.ts;
  };

  mkTypesPackage =
    pkgs:
    pkgs.runCommandLocal "agent-plugin-adapters-types" { } ''
      mkdir -p "$out"
      cp ${./types/package.json} "$out/package.json"
      cp ${./types/index.d.ts} "$out/index.d.ts"
      cp ${hookTypesDir}/hook-types.ts "$out/hook-types.d.ts"
    '';
in
{
  inherit hookTypesDir mkTypesPackage;
}

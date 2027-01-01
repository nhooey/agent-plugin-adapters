# Verify the offline Nix declaration outputs (`packages.<system>.types` and
# `lib.hookTypesDir`) contain clean declarations without `node_modules` and
# typecheck cleanly from an isolated downstream TypeScript consumer.
set -eu

test -f "$typesPkg/package.json"
test -f "$typesPkg/index.d.ts"
test -f "$typesPkg/hook-types.d.ts"
test ! -e "$typesPkg/node_modules"
test "$(find "$typesPkg" -mindepth 1 -maxdepth 2 | wc -l | tr -d ' ')" -eq 3

test -f "$hookTypesDir/hook-types.ts"
test ! -e "$hookTypesDir/node_modules"
test "$(find "$hookTypesDir" -mindepth 1 -maxdepth 2 | wc -l | tr -d ' ')" -eq 1

cp -R "$consumerFixture" work
chmod -R u+w work
cp "$statuslineFixture" work/statusline-stdin.json
mkdir -p work/node_modules
ln -s "$typesPkg" work/node_modules/agent-plugin-adapters
ln -s "$hookTypesDir" work/hook-types-dir

cd work
"$workspaceNodeModules/.bin/tsc" --noEmit -p tsconfig.json
"$workspaceNodeModules/.bin/tsc" --noEmit -p tsconfig-direct.json

# Type-check and test the SDK, harness adapters, and example plugin in a
# writable copy of the flake source.
set -eu

cp -R "$src" source
chmod -R u+w source
export HOME="$PWD/home"
mkdir "$HOME"
cd source
ln -s "$workspaceNodeModules" node_modules

./node_modules/.bin/tsc --noEmit -p tsconfig.json
node --test \
  sdk/test/sdk.test.ts \
  harnesses/claude-code/adapter/test/adapter.test.ts \
  harnesses/antigravity-cli/adapter/test/adapter.test.ts \
  examples/agentree-statusline/test/plugin.test.ts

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
  tests/unit/sdk.test.ts \
  tests/unit/hook-types.test.ts \
  tests/unit/registry.test.ts \
  tests/unit/adapters/claude-code.test.ts \
  tests/unit/adapters/antigravity-cli.test.ts \
  tests/unit/adapters/codex.test.ts \
  tests/unit/adapters/opencode.test.ts \
  tests/unit/examples/agentree-statusline.test.ts

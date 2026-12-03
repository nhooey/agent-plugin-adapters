# Link ./node_modules to the flake's build of npm dependencies
# ($WORKSPACE_NODE_MODULES), so `tsc` and editors find TypeScript and Node types
# without `npm ci`. Run by the dev shell on entry.
link="$PRJ_ROOT/node_modules"
if [ -L "$link" ]; then
  case "$(readlink "$link")" in
    "$NIX_STORE"/* | /nix/store/*) ln -sfn "$WORKSPACE_NODE_MODULES" "$link" ;;
  esac
elif [ ! -e "$link" ]; then
  ln -s "$WORKSPACE_NODE_MODULES" "$link"
else
  echo "node_modules is a local install; remove it to use the flake's" >&2
fi

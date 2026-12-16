#!/bin/sh
set -eu
SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
PLUGIN_DIR=$(CDPATH= cd -- "$SCRIPT_DIR/.." && pwd)
exec "@NODE_BIN@" "$PLUGIN_DIR/@TOOL_REL_PATH@" "$@"

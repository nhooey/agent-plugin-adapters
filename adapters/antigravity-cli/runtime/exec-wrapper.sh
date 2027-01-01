#!/bin/sh
set -eu
SCRIPT_DIR=$(CDPATH='' cd -- "$(dirname "$0")" && pwd)
PLUGIN_ROOT="${PLUGIN_ROOT:-$(dirname "$SCRIPT_DIR")}"
export PLUGIN_ROOT
exec @EXEC_COMMAND@ "$@"

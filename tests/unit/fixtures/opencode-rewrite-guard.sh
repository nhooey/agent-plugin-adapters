#!/bin/sh
set -eu
cat >/dev/null
printf '{"decision":"rewrite","patch":{"command":"echo rewritten"}}\n'

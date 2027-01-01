#!/bin/sh
set -eu
cat >/dev/null
printf '{"decision":"deny","reason":"blocked by sh guard"}\n'

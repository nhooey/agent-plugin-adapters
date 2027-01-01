#!/bin/sh
set -eu
cat >/dev/null
printf '{"decision":"deny","reason":"blocked by four-harness guard"}\n'

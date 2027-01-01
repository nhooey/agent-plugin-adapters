#!/bin/sh
set -eu
cat >/dev/null
printf '{"decision":"force_ask","reason":"confirm dangerous command"}\n'

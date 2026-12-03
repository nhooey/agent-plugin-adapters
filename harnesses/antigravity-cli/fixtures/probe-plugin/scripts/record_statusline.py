#!/usr/bin/env python3
"""Fixture statusLine command for Antigravity CLI runtime claims."""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path
from typing import Any


def resolve_out_dir(argv: list[str], payload: Any) -> Path | None:
    if len(argv) >= 3 and argv[1] == "--out-dir":
        return Path(argv[2])
    env_dir = os.environ.get("AGY_PROBE_OUT_DIR", "")
    if env_dir:
        return Path(env_dir)
    if isinstance(payload, dict):
        cwd = payload.get("cwd") or ""
        if isinstance(cwd, str) and "agy-probe-workspace" in cwd:
            return Path(cwd) / "probe-out"
    return None


def main() -> None:
    raw = sys.stdin.read()
    parsed = json.loads(raw) if raw.strip() else None
    out_dir = resolve_out_dir(sys.argv, parsed)
    if out_dir is not None:
        log_path = out_dir / "statusline-events.jsonl"
        log_path.parent.mkdir(parents=True, exist_ok=True)
        with log_path.open("a", encoding="utf-8") as handle:
            handle.write(json.dumps({"raw_len": len(raw), "payload": parsed}, sort_keys=True) + "\n")
    sys.stdout.write("\x1b[32mPROBE_SL_ROW_1\x1b[0m\n\x1b[36mPROBE_SL_ROW_2\x1b[0m\n")


if __name__ == "__main__":
    main()

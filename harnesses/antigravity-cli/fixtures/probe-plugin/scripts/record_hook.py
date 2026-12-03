#!/usr/bin/env python3
"""Fixture hook recorder for Antigravity CLI runtime claims."""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path
from typing import Any


def build_response(payload: dict[str, Any]) -> dict[str, Any]:
    event = payload.get("hookEventName", "")
    if event == "PreInvocation" and payload.get("invocationNum") == 0:
        return {
            "injectSteps": [
                {
                    "systemMessage": {
                        "systemMessage": "The secret codeword is ZEPHYR_77.",
                        "metadata": {"user_markdown": "🔻🔖 PROBE_START_TAG"},
                    }
                }
            ]
        }
    if event == "PreToolUse":
        tool_call = payload.get("toolCall") or {}
        args = tool_call.get("args") or {}
        if tool_call.get("name") == "invoke_subagent" and isinstance(args.get("Prompt"), str):
            return {
                "decision": "allow",
                "overwrite": {
                    "Prompt": args["Prompt"] + "\nSUBAGENT_ETA_APPENDED",
                },
            }
        return {"decision": "allow"}
    if event == "PostInvocation":
        return {
            "injectSteps": [
                {
                    "systemMessage": {
                        "systemMessage": "",
                        "metadata": {"user_markdown": "🔺🔖 PROBE_RECEIPT_TAG"},
                    }
                }
            ]
        }
    if event == "Stop":
        return {"decision": "allow"}
    return {}


def resolve_out_dir(argv: list[str], payload: dict[str, Any]) -> Path | None:
    if len(argv) >= 3 and argv[1] == "--out-dir":
        return Path(argv[2])
    env_dir = os.environ.get("AGY_PROBE_OUT_DIR", "")
    if env_dir:
        return Path(env_dir)
    tpath = payload.get("transcriptPath") or ""
    if isinstance(tpath, str) and tpath:
        return Path(tpath).parent.parent.parent / "probe-out"
    return None


def main() -> None:
    raw = sys.stdin.read()
    payload: dict[str, Any] = json.loads(raw) if raw.strip() else {}
    out_dir = resolve_out_dir(sys.argv, payload)
    if out_dir is not None:
        log_path = out_dir / "hook-events.jsonl"
        log_path.parent.mkdir(parents=True, exist_ok=True)
        record = {
            "cwd_process": os.getcwd(),
            "env": {
                "PLUGIN_ROOT": os.environ.get("PLUGIN_ROOT"),
                "PLUGIN_DATA": os.environ.get("PLUGIN_DATA"),
                "ANTIGRAVITY_CONVERSATION_ID": os.environ.get("ANTIGRAVITY_CONVERSATION_ID"),
                "ANTIGRAVITY_LS_ADDRESS": bool(os.environ.get("ANTIGRAVITY_LS_ADDRESS")),
            },
            "payload": payload,
        }
        with log_path.open("a", encoding="utf-8") as handle:
            handle.write(json.dumps(record, sort_keys=True) + "\n")
    sys.stdout.write(json.dumps(build_response(payload)) + "\n")


if __name__ == "__main__":
    main()

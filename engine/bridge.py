"""JSON-in / JSON-out entry point used by the web app through Pyodide.

call("today_view", '{"state": {...}, "today": "2026-12-06"}')
  -> '{"ok": <result>}'  or  '{"error": "message"}'
"""
from __future__ import annotations

import json
from datetime import date

from . import app as App

ALLOWED = {
    "status", "onboard", "regenerate", "set_units", "race_result", "plan_view", "today_view", "workout_view",
    "profile_view", "predictions", "runs_view", "changes_view", "move_workout", "mark_missed", "log_run",
    "checkin", "delete_run", "parse_screenshot", "defaults", "migrate", "empty_state",
}


def call(fn: str, payload: str) -> str:
    if fn not in ALLOWED:
        return json.dumps({"error": f"unknown function {fn}"})
    try:
        kwargs = json.loads(payload) if payload else {}
        if "today" in kwargs:
            kwargs["today"] = date.fromisoformat(kwargs["today"])
        result = getattr(App, fn)(**kwargs)
        return json.dumps({"ok": result})
    except App.AppError as e:
        return json.dumps({"error": str(e)})
    except (ValueError, KeyError, TypeError, AttributeError) as e:
        return json.dumps({"error": f"Something went wrong: {e}"})

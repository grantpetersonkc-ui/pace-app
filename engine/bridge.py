"""JSON-in / JSON-out entry point used by the web app through Pyodide.

call("today_view", '{"state": {...}, "today": "2026-12-06"}')
  -> '{"ok": <result>}'  or  '{"error": "message"}'
"""
from __future__ import annotations

import json
from datetime import date

from . import app as App
from . import features as F

ALLOWED = {
    "status", "onboard", "regenerate", "set_units", "race_result", "plan_view", "today_view", "workout_view",
    "profile_view", "predictions", "runs_view", "changes_view", "move_workout", "mark_missed", "log_run",
    "checkin", "delete_run", "parse_screenshot", "defaults", "migrate", "empty_state",
}
FEATURES = {
    "ease_off", "swap_options", "swap_workout", "skip_workout", "unskip_workout", "run_missed_today", "missed_view", "week_recap",
    "weekly_series", "load_view", "progress_view", "race_plan", "record_race", "next_plan", "goal_preview",
    "set_goal", "shoes_view", "add_shoe", "retire_shoe", "set_run_shoe", "history_view", "log_run", "run_insights", "edit_run", "workout_briefing", "points_view",
}


def call(fn: str, payload: str) -> str:
    if fn not in ALLOWED and fn not in FEATURES:
        return json.dumps({"error": f"unknown function {fn}"})
    try:
        kwargs = json.loads(payload) if payload else {}
        if "today" in kwargs:
            kwargs["today"] = date.fromisoformat(kwargs["today"])
        result = getattr(F if fn in FEATURES else App, fn)(**kwargs)
        return json.dumps({"ok": result})
    except App.AppError as e:
        return json.dumps({"error": str(e)})
    except (ValueError, KeyError, TypeError, AttributeError) as e:
        return json.dumps({"error": f"Something went wrong: {e}"})

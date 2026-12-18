"""App layer for the on-phone build.

All app data is one JSON-serialisable dict ("state") that the phone stores locally.
Every function here is pure: it takes the state (and arguments), returns a new
state and/or a view, and never touches storage, the network or the clock (the
caller passes `today`). The web app calls these through Pyodide.

State shape (version 1):
{
  "version": 1,
  "profile": {...} | None,
  "plan": {"goal", "race_date", "start", "vdot", "vdot_history": [...],
           "weeks": [{"index","start","phase","is_cutback","target_km"}],
           "workouts": [{"id","week","date","original_date","template_id","category",
                         "title","steps","status","run_id"}]} | None,
  "runs": [{"id","date","distance_km","duration_s","avg_hr","rpe","feel","source",
            "workout_id","hit"}],
  "changes": [{"date","what","reason"}],
  "last_decision": "none" | "hold" | ...,
  "next_id": int
}
"""
from __future__ import annotations

import re

import copy
from datetime import date, timedelta

from . import adapter as A
from . import guardrails as G
from .models import GOAL_DISTANCE_M, Profile
from .pace_calculator import vdot_from_race
from .plan_generator import INJURIES, care_for, generate_plan, goal_paces
from .race_predictor import RACE_DISTANCES_M, predict
from .screenshot_parser import parse_activity_text
from .units import (format_duration, format_pace, from_display_distance, pace_to_display, parse_duration,
                    to_display_distance)
from .workout_library import load_library, steps_totals

STATE_VERSION = 1
LIBRARY = load_library()
EFFORT_LABELS = {"jog": "Easy jog", "hill": "Strong uphill effort", "all-out": "Hard, even effort"}
ZONE_LABELS = {"E": "Easy", "M": "Steady", "T": "Threshold", "I": "Interval", "R": "Repetition",
               "RP": "Race pace"}
HARD = ("quality", "long", "race")
COMPLETE_FRACTION = 0.90   # ≥ 90 % of planned distance = completed, otherwise partial
DEFAULTS = {"runs_per_week": 4, "long_run_day": 5, "rest_days": [6], "preferred_time": "early-morning",
            "units": "mi"}


class AppError(ValueError):
    """A problem to show the user."""


def empty_state() -> dict:
    return {"version": STATE_VERSION, "profile": None, "plan": None, "runs": [], "changes": [],
            "last_decision": "none", "next_id": 1}


def _d(s: str | None) -> date | None:
    return date.fromisoformat(s) if s else None


def _new_id(state: dict) -> int:
    i = state["next_id"]
    state["next_id"] = i + 1
    return i


def _change(state: dict, today: date, what: str, reason: str) -> None:
    state["changes"].insert(0, {"date": today.isoformat(), "what": what, "reason": reason})
    del state["changes"][100:]


def migrate(state: dict | None) -> dict:
    """Bring stored state up to the current version (and validate the basics)."""
    if not state:
        return empty_state()
    if not isinstance(state, dict) or state.get("version") != STATE_VERSION:
        raise AppError("This backup is from an unknown version of Pace.")
    base = empty_state()
    base.update(state)
    return base


# ------------------------------------------------------------------ profile & plan

def _engine_profile(p: dict, vdot: float, start: date) -> Profile:
    return Profile(
        goal=p["goal"], start_date=start, weekly_km=p["weekly_km"], longest_run_km=p["longest_run_km"],
        vdot=vdot, runs_per_week=p["runs_per_week"], long_run_day=p["long_run_day"],
        rest_days=frozenset(p["rest_days"]), experience=p["experience"], race_date=_d(p.get("race_date")),
        plan_weeks=p.get("plan_weeks"), vdot_confidence=p.get("vdot_confidence", "high"), units=p["units"],
        age=p.get("age"), injuries=frozenset(p.get("injuries") or ()), injured_now=bool(p.get("injured_now")),
    )


def _about(body: dict) -> dict:
    """Age, weight and injury history from a form; anything missing or odd is left out."""
    out: dict = {}
    if "age" in body:
        try:
            a = int(body["age"]) if body["age"] not in (None, "") else None
        except (TypeError, ValueError):
            raise AppError("Age should be a number")
        if a is not None and not 13 <= a <= 100:
            raise AppError("Age should be between 13 and 100")
        out["age"] = a
    if "weight_kg" in body:
        try:
            w = float(body["weight_kg"]) if body["weight_kg"] not in (None, "") else None
        except (TypeError, ValueError):
            raise AppError("Weight should be a number")
        if w is not None and not 30 <= w <= 250:
            raise AppError("That weight looks off")
        out["weight_kg"] = round(w, 1) if w is not None else None
    if "injuries" in body:
        out["injuries"] = sorted(set(body.get("injuries") or ()) & set(INJURIES))
    if "injured_now" in body:
        out["injured_now"] = bool(body.get("injured_now"))
    return out


def _build_plan(state: dict, vdot: float, today: date, reason: str, start_today: bool = False) -> None:
    """start_today: week 1 is the current week (from its Monday) and workouts before today are left out,
    so the first week is a short lead-in. Otherwise the plan starts next Monday."""
    p = state["profile"]
    anchor = today - timedelta(days=today.weekday()) if start_today else today
    spec = generate_plan(_engine_profile(p, vdot, anchor), LIBRARY)
    old = state.get("plan")
    history = list(old["vdot_history"]) if old else []
    if not history or abs(history[-1]["vdot"] - vdot) > 1e-6:
        history.append({"date": today.isoformat(), "vdot": round(vdot, 2), "reason": reason})
    workouts = []
    for wk in spec.weeks:
        for w in wk.workouts:
            if start_today and w.date < today:
                continue
            workouts.append({"id": _new_id(state), "week": wk.index, "date": w.date.isoformat(),
                             "original_date": w.date.isoformat(), "template_id": w.template_id,
                             "category": w.category, "title": nice_title(w.title), "steps": w.steps,
                             "status": "planned", "run_id": None})
    state["plan"] = {
        "goal": p["goal"], "race_date": spec.race_date.isoformat() if spec.race_date else None,
        "start": spec.start.isoformat(), "created": today.isoformat(), "vdot": vdot, "vdot_history": history,
        "weeks": [{"index": wk.index, "start": wk.start.isoformat(), "phase": wk.phase,
                   "is_cutback": wk.is_cutback, "target_km": round(wk.target_km, 3)} for wk in spec.weeks],
        "workouts": workouts,
    }
    # runs logged earlier no longer point at workouts of the old plan
    for r in state["runs"]:
        r["workout_id"] = None
    starts = today if start_today and spec.start <= today else spec.start
    _change(state, today, "Plan created" if reason == "Plan created" else "Plan regenerated",
            f"{len(spec.weeks)} weeks starting {starts:%b} {starts.day}"
            + (" (week 1 is a short week)." if start_today and spec.start < today else "."))


def onboard(state: dict, body: dict, today: date) -> dict:
    """Create the profile from the onboarding form and generate the first plan."""
    state = copy.deepcopy(migrate(state))
    units = body.get("units", "mi")
    fit = body["fitness"]
    try:
        time_s = parse_duration(fit["time"])
    except ValueError as e:
        raise AppError(str(e))
    if fit.get("distance", "5k") not in RACE_DISTANCES_M:
        raise AppError("unknown race distance")
    goal = body["goal"]
    race_date = body.get("race_date") if goal != "maintenance" else None
    profile = {
        "units": units, "goal": goal, "race_date": race_date,
        "plan_weeks": None if race_date else (body.get("plan_weeks") or 12),
        "weekly_km": from_display_distance(float(body["weekly"]), units),
        "longest_run_km": from_display_distance(float(body["longest_run"]), units),
        "runs_per_week": int(body["runs_per_week"]), "long_run_day": int(body["long_run_day"]),
        "rest_days": sorted(set(int(d) for d in body.get("rest_days", [6]))),
        "experience": body.get("experience", "intermediate"),
        "preferred_time": body.get("preferred_time", "early-morning"),
        "reference_distance_m": RACE_DISTANCES_M[fit.get("distance", "5k")], "reference_time_s": time_s,
        "vdot_confidence": "low" if fit.get("is_estimate") else "high",
        "age": None, "weight_kg": None, "injuries": [], "injured_now": False,
    }
    profile.update(_about(body))
    state["profile"] = profile
    state["plan"] = None
    try:
        vdot = vdot_from_race(profile["reference_distance_m"], time_s)
        _build_plan(state, vdot, today, "Plan created", start_today=bool(body.get("start_today")))
    except ValueError as e:
        raise AppError(str(e))
    return state


def regenerate(state: dict, changes: dict, today: date) -> dict:
    state = copy.deepcopy(migrate(state))
    p = state["profile"]
    if p is None:
        raise AppError("Finish onboarding first")
    changes = dict(changes)
    clear = changes.pop("clear_race_date", False)
    if changes.get("weekly") is not None:
        p["weekly_km"] = from_display_distance(float(changes.pop("weekly")), p["units"])
    if changes.get("longest_run") is not None:
        p["longest_run_km"] = from_display_distance(float(changes.pop("longest_run")), p["units"])
    for k in ("goal", "race_date", "plan_weeks", "runs_per_week", "long_run_day", "experience"):
        if changes.get(k) is not None:
            p[k] = changes[k]
    if changes.get("rest_days") is not None:
        p["rest_days"] = sorted(set(changes["rest_days"]))
    p.update(_about(changes))
    if clear or p["goal"] == "maintenance":
        p["race_date"] = None
    if p["race_date"] is None and not p.get("plan_weeks"):
        p["plan_weeks"] = 12
    if p["race_date"] is not None:
        p["plan_weeks"] = None
    vdot = state["plan"]["vdot"] if state["plan"] else vdot_from_race(p["reference_distance_m"],
                                                                     p["reference_time_s"])
    try:
        _build_plan(state, vdot, today, "Plan regenerated")
    except ValueError as e:
        raise AppError(str(e))
    return state


def set_units(state: dict, units: str) -> dict:
    if units not in ("mi", "km"):
        raise AppError("units must be mi or km")
    state = copy.deepcopy(state)
    state["profile"]["units"] = units
    return state


def _set_vdot(state: dict, new: float, today: date, what: str, reason_prefix: str) -> str:
    plan, units = state["plan"], state["profile"]["units"]
    old = plan["vdot"]
    t_old = pace_to_display(goal_paces(old, plan["goal"])["T"].mid, units)
    t_new = pace_to_display(goal_paces(new, plan["goal"])["T"].mid, units)
    plan["vdot"] = new
    plan["vdot_history"].append({"date": today.isoformat(), "vdot": round(new, 2), "reason": what})
    direction = "faster" if t_new < t_old else "slower"
    reason = f"{reason_prefix}: threshold {format_pace(t_old)} → {format_pace(t_new)}/{units} ({direction})."
    _change(state, today, what, reason)
    return reason


def race_result(state: dict, distance: str, time: str, today: date) -> dict:
    state = copy.deepcopy(state)
    if state["plan"] is None:
        raise AppError("No plan yet")
    if distance not in RACE_DISTANCES_M:
        raise AppError("unknown race distance")
    try:
        time_s = parse_duration(time)
        new = vdot_from_race(RACE_DISTANCES_M[distance], time_s)
    except ValueError as e:
        raise AppError(str(e))
    p = state["profile"]
    p["reference_distance_m"], p["reference_time_s"], p["vdot_confidence"] = RACE_DISTANCES_M[distance], time_s, "high"
    _set_vdot(state, new, today, "New race result", f"Paces updated from your {format_duration(time_s)} result")
    return state


# ------------------------------------------------------------------ views

def _dist(km: float, units: str) -> float:
    # one decimal on screen: 15.9 mi, not 15.92
    return round(to_display_distance(km, units), 1)


def _pace_view(r, units: str) -> dict:
    return {"fast": format_pace(pace_to_display(r.fast, units)), "slow": format_pace(pace_to_display(r.slow, units))}


def paces_view(vdot: float, goal: str, units: str) -> list[dict]:
    paces = goal_paces(vdot, goal)
    return [{"zone": z, "label": ZONE_LABELS[z], **_pace_view(paces[z], units)}
            for z in ("E", "M", "T", "I", "R", "RP")]


def _step_view(step: dict, paces: dict, units: str) -> dict:
    t = step["target"]
    view: dict = {"kind": step["kind"], "note": step.get("note")}
    if "distance_m" in step:
        view["distance"] = _dist(step["distance_m"] / 1000, units)
        view["distance_m"] = step["distance_m"]
    else:
        view["duration_s"] = step["duration_s"]
        view["duration"] = format_duration(step["duration_s"])
    if "zone" in t:
        view["zone"] = t["zone"]
        view["target"] = ZONE_LABELS[t["zone"]]
        view["pace"] = _pace_view(paces[t["zone"]], units)
    else:
        view["target"] = EFFORT_LABELS[t["effort"]]
        view["effort"] = t["effort"]
    return view


def _steps_view(steps: list, paces: dict, units: str) -> list[dict]:
    return [{"repeat": s["repeat"], "steps": [_step_view(c, paces, units) for c in s["steps"]]}
            if "repeat" in s else _step_view(s, paces, units) for s in steps]


def _main_pace(steps: list, paces: dict, units: str, easy_type: bool) -> dict | None:
    """Easy/long runs headline their easy pace (not strides); quality shows its fastest zone."""
    order = ["E", "M", "T", "RP", "I", "R"] if easy_type else ["R", "I", "RP", "T", "M", "E"]
    zones = {c["target"]["zone"] for s in steps for c in (s["steps"] if "repeat" in s else [s])
             if c["kind"] == "work" and "zone" in c["target"]}
    for z in order:
        if z in zones:
            return {"zone": z, "label": ZONE_LABELS[z], **_pace_view(paces[z], units)}
    return None


def _run_view(r: dict, units: str) -> dict:
    pace = r["duration_s"] / r["distance_km"] if r["distance_km"] else None
    return {"id": r["id"], "date": r["date"], "distance": _dist(r["distance_km"], units),
            "duration": format_duration(r["duration_s"]), "duration_s": r["duration_s"],
            "pace": format_pace(pace_to_display(pace, units)) if pace else None,
            "avg_hr": r.get("avg_hr"), "rpe": r.get("rpe"), "feel": r.get("feel"), "source": r.get("source"),
            "workout_id": r.get("workout_id"), "hit": r.get("hit")}


WHY = {
    "easy": "Builds your aerobic engine, the base everything else stands on, while your body recovers from harder days.",
    "recovery": "Gets blood moving to help your legs recover, without adding stress.",
    "long": "Teaches your body to keep going: stronger heart, more endurance, and the confidence to go the distance.",
    "long_mp": "Practises steady race effort on tired legs, so race day feels familiar.",
    "progression": "Teaches you to finish strong, speeding up as you tire, just like the end of a race.",
    "tempo": "Raises the pace you can hold before tiring, so race pace starts to feel comfortable.",
    "cruise_intervals": "Threshold work in chunks: more time at a pace that pushes back the point where you fade.",
    "vo2_intervals": "Hard repeats that grow your top-end engine, which lifts every pace below it.",
    "reps": "Short fast repeats that sharpen your form and leg speed so faster paces feel smoother.",
    "hills": "Builds strength and power with less pounding than speed work on the flat.",
    "race_pace": "Locks in the exact pace you'll race at, so your body knows it on the day.",
    "time_trial": "A hard effort that checks your fitness, so Pace can set your paces accurately.",
    "race": "Race day. Trust your training and enjoy it.",
}


def nice_title(t: str) -> str:
    """'Progression 32min' -> 'Progression 32 min'."""
    return re.sub(r"(\d)min\b", r"\1 min", t)


def _workout_view(w: dict, state: dict, detail: bool = False) -> dict:
    plan, units = state["plan"], state["profile"]["units"]
    paces = goal_paces(plan["vdot"], plan["goal"])
    tot = steps_totals(w["steps"], paces)
    view = {"id": w["id"], "date": w["date"], "category": w["category"], "template_id": w["template_id"],
            "why": WHY.get(w["template_id"]),
            "title": nice_title(w["title"]), "distance": _dist(tot.distance_km, units), "seconds": round(tot.seconds),
            "duration": format_duration(tot.seconds), "status": w["status"], "hard": w["category"] in HARD,
            "moved": w["date"] != w["original_date"], "treadmill": bool(w.get("treadmill")),
            "week": w["week"]}
    main = _main_pace(w["steps"], paces, units, w["category"] in ("easy", "recovery", "long"))
    if main:
        view["main_pace"] = main
    if detail:
        view["steps"] = _steps_view(w["steps"], paces, units)
        t = LIBRARY.get(w["template_id"])
        view["description"] = t.description if t else ""
        run = next((r for r in state["runs"] if r["id"] == w.get("run_id")), None)
        view["run"] = _run_view(run, units) if run else None
    return view


def _require(state: dict) -> tuple[dict, dict]:
    if not state or not state.get("profile") or not state.get("plan"):
        raise AppError("No plan yet")
    return state["profile"], state["plan"]


def status(state: dict) -> dict:
    return {"onboarded": bool(state and state.get("profile")), "has_plan": bool(state and state.get("plan"))}


def plan_view(state: dict) -> dict:
    p, plan = _require(state)
    by_week: dict[int, list] = {}
    for w in sorted(plan["workouts"], key=lambda x: x["date"]):
        by_week.setdefault(w["week"], []).append(_workout_view(w, state))
    weeks = []
    for wk in plan["weeks"]:
        ws = by_week.get(wk["index"], [])
        weeks.append({"id": wk["index"], "index": wk["index"], "start": wk["start"], "phase": wk["phase"],
                      "is_cutback": wk["is_cutback"],
                      "distance": round(sum(w["distance"] for w in ws if w["category"] != "race"), 1),
                      "workouts": ws})
    return {"id": plan["start"] + str(len(plan["workouts"])), "goal": plan["goal"], "race_date": plan["race_date"],
            "start": plan["start"], "vdot": round(plan["vdot"], 1), "units": p["units"],
            # first day the plan applies: its first Monday, or the day it was made if that was mid-week
            "begins": max(plan["start"], plan.get("created") or plan["vdot_history"][0]["date"]),
            "paces": paces_view(plan["vdot"], plan["goal"], p["units"]), "weeks": weeks,
            "adjustments": _adjustments(p, plan)}


def _adjustments(p: dict, plan: dict) -> list[str]:
    """Plain-language list of how age and injury history shaped the plan."""
    notes = list(care_for(_engine_profile(p, plan["vdot"], _d(plan["start"]))).notes)
    if p["units"] == "km":
        notes = [n.replace("1.5 mi", "2.5 km") for n in notes]
    return notes


def today_view(state: dict, today: date) -> dict:
    p, plan = _require(state)
    t = today.isoformat()
    ws = sorted(plan["workouts"], key=lambda x: x["date"])
    todays = next((w for w in ws if w["date"] == t), None)
    upcoming = next((w for w in ws if w["date"] > t), None)
    week_start = today - timedelta(days=today.weekday())
    week_end = week_start + timedelta(days=6)
    week = [w for w in ws if week_start.isoformat() <= w["date"] <= week_end.isoformat()]
    row = next((wk for wk in plan["weeks"] if wk["start"] == week_start.isoformat()), None)
    paces = goal_paces(plan["vdot"], plan["goal"])
    planned = sum(steps_totals(w["steps"], paces).distance_km for w in week if w["category"] != "race")
    done = sum(r["distance_km"] for r in state["runs"]
               if week_start.isoformat() <= r["date"] <= week_end.isoformat())
    race = _d(plan["race_date"])
    # newest logged run still waiting for an RPE / feel check-in
    pending = next((r for r in sorted(state["runs"], key=lambda r: r["date"], reverse=True)
                    if r.get("rpe") is None and (today - _d(r["date"])).days <= 3), None)
    # yesterday's workout that nothing was logged for yet (it turns 'missed' a day later)
    y = (today - timedelta(days=1)).isoformat()
    unlogged = next((w for w in ws if w["date"] == y and w["status"] == "planned" and w["category"] != "race"), None)
    return {
        "today": t,
        "workout": _workout_view(todays, state, detail=True) if todays else None,
        "next": _workout_view(upcoming, state) if upcoming else None,
        "week": {"index": row["index"] if row else None, "phase": row["phase"] if row else None,
                 "is_cutback": row["is_cutback"] if row else False,
                 "planned": _dist(planned, p["units"]), "done": _dist(done, p["units"]),
                 "runs": [{"id": w["id"], "date": w["date"], "title": nice_title(w["title"]), "category": w["category"],
                           "status": w["status"]} for w in week]},
        "race": {"date": plan["race_date"], "days": (race - today).days, "goal": plan["goal"]} if race else None,
        "plan_start": plan["start"],
        "units": p["units"],
        "checkin": _run_view(pending, p["units"]) if pending else None,
        "unlogged": _workout_view(unlogged, state) if unlogged else None,
    }


def workout_view(state: dict, workout_id: int) -> dict:
    _, plan = _require(state)
    w = next((w for w in plan["workouts"] if w["id"] == workout_id), None)
    if w is None:
        raise AppError("Workout not found")
    return _workout_view(w, state, detail=True)


def profile_view(state: dict) -> dict:
    p = state.get("profile")
    if not p:
        raise AppError("Finish onboarding first")
    return {"units": p["units"], "runs_per_week": p["runs_per_week"], "rest_days": p["rest_days"],
            "long_run_day": p["long_run_day"], "experience": p["experience"],
            "weekly": _dist(p["weekly_km"], p["units"]), "longest_run": _dist(p["longest_run_km"], p["units"]),
            "preferred_time": p["preferred_time"], "goal": p["goal"], "race_date": p["race_date"],
            "plan_weeks": p["plan_weeks"], "reference_distance_m": p["reference_distance_m"],
            "reference_time_s": p["reference_time_s"], "vdot_confidence": p["vdot_confidence"],
            "goal_time_s": p.get("goal_time_s"), "age": p.get("age"), "weight_kg": p.get("weight_kg"),
            "injuries": p.get("injuries") or [], "injured_now": bool(p.get("injured_now"))}


def predictions(state: dict) -> list[dict]:
    p, plan = _require(state)
    ref = (p["reference_distance_m"], p["reference_time_s"])
    out = []
    for name in ("5k", "10k", "half", "marathon"):
        pr = predict(plan["vdot"], RACE_DISTANCES_M[name], ref)
        out.append({"distance": name, "time": format_duration(pr.vdot_time_s),
                    "riegel": format_duration(pr.riegel_time_s) if pr.riegel_time_s else None,
                    "disagree": pr.disagree})
    return out


def runs_view(state: dict) -> list[dict]:
    units = state["profile"]["units"] if state.get("profile") else "mi"
    titles = {w["id"]: w["title"] for w in (state.get("plan") or {}).get("workouts", [])}
    out = []
    for r in sorted(state["runs"], key=lambda r: (r["date"], r["id"]), reverse=True):
        v = _run_view(r, units)
        v["workout_title"] = titles.get(r.get("workout_id"))
        out.append(v)
    return out


def changes_view(state: dict) -> list[dict]:
    return state.get("changes", [])


# ------------------------------------------------------------------ rescheduling

def move_workout(state: dict, workout_id: int, new_date: str, dry_run: bool) -> dict:
    """Returns {"state": new state (unchanged on dry run), "warnings": [...], "moved": bool}."""
    p, plan = _require(state)
    w = next((x for x in plan["workouts"] if x["id"] == workout_id), None)
    if w is None:
        raise AppError("Workout not found")
    wk = next(x for x in plan["weeks"] if x["index"] == w["week"])
    start = date.fromisoformat(wk["start"])
    nd = date.fromisoformat(new_date)
    if not start <= nd <= start + timedelta(days=6):
        raise AppError("Workouts can only move within their own week.")
    if w["category"] == "race":
        raise AppError("The race can't be moved here; change the race date in Settings.")
    lo, hi = (start - timedelta(days=1)).isoformat(), (start + timedelta(days=7)).isoformat()
    near = [x for x in plan["workouts"] if lo <= x["date"] <= hi]
    slots = [G.Slot(x["id"], date.fromisoformat(x["date"]), x["category"] in HARD, x["title"]) for x in near]
    warnings = G.validate_move(slots, workout_id, nd, frozenset(p["rest_days"]), start)
    if dry_run or new_date == w["date"]:
        return {"state": state, "warnings": warnings, "moved": False}
    state = copy.deepcopy(state)
    ws = state["plan"]["workouts"]
    w2 = next(x for x in ws if x["id"] == workout_id)
    swap = next((x for x in ws if x["date"] == new_date and x["id"] != workout_id), None)
    if swap is not None:
        swap["date"] = w2["date"]
    w2["date"] = new_date
    return {"state": state, "warnings": warnings, "moved": True}


# ------------------------------------------------------------------ logging runs & adaptation

def mark_missed(state: dict, today: date) -> dict:
    """Planned workouts more than a day in the past with no run become 'missed'.
    They are never moved onto later days."""
    if not state.get("plan"):
        return state
    cutoff = (today - timedelta(days=A.MATCH_DAY_WINDOW)).isoformat()
    changed = [w for w in state["plan"]["workouts"]
               if w["status"] == "planned" and w["date"] < cutoff and w["category"] != "race"]
    if not changed:
        return state
    state = copy.deepcopy(state)
    ids = {w["id"] for w in changed}
    for w in state["plan"]["workouts"]:
        if w["id"] in ids:
            w["status"] = "missed"
    return state


def _quality_results(state: dict) -> list[A.QualityResult]:
    """Quality sessions logged since the last pace change, oldest first."""
    plan = state["plan"]
    since = plan["vdot_history"][-1]["date"] if plan["vdot_history"] else "0000"
    wk = {w["id"]: w for w in plan["workouts"]}
    res = []
    for r in sorted(state["runs"], key=lambda r: (r["date"], r["id"])):
        w = wk.get(r.get("workout_id"))
        if w and w["category"] == "quality" and w["template_id"] != "time_trial" and r["date"] > since:
            res.append(A.QualityResult(_d(r["date"]), bool(r.get("hit")), r.get("rpe"), r.get("feel")))
    return res


def _evaluate(state: dict, today: date) -> dict | None:
    plan, units = state["plan"], state["profile"]["units"]
    hist = [(_d(h["date"]), h["vdot"]) for h in plan["vdot_history"]]
    d = A.evaluate_pace_change(_quality_results(state), plan["vdot"], hist, today, units)
    out = None
    if d.action in ("bump", "ease"):
        plan["vdot"] = d.new_vdot
        plan["vdot_history"].append({"date": today.isoformat(), "vdot": round(d.new_vdot, 2),
                                     "reason": d.reason})
        _change(state, today, "Paces faster" if d.action == "bump" else "Paces eased", d.reason)
        out = {"action": d.action, "reason": d.reason}
    elif d.action == "hold" and state.get("last_decision") != "hold":
        _change(state, today, "Paces held", d.reason)
        out = {"action": d.action, "reason": d.reason}
    state["last_decision"] = d.action
    return out


def _attach(state: dict, run: dict) -> dict | None:
    """Match a run to an unmatched planned workout (scheduled day ±1, distance within 30 %)."""
    plan = state["plan"]
    if not plan:
        return None
    paces = goal_paces(plan["vdot"], plan["goal"])
    free = [w for w in plan["workouts"] if not w.get("run_id")]
    refs = [A.PlannedRef(w["id"], _d(w["date"]), steps_totals(w["steps"], paces).distance_km) for w in free]
    m = A.match_runs(refs, [A.RunRef(str(run["id"]), _d(run["date"]), run["distance_km"])])
    if not m:
        return None
    wid = next(iter(m))
    w = next(x for x in plan["workouts"] if x["id"] == wid)
    planned_km = next(r.distance_km for r in refs if r.id == wid)
    w["run_id"] = run["id"]
    w["status"] = "completed" if run["distance_km"] >= COMPLETE_FRACTION * planned_km else "partial"
    run["workout_id"] = wid
    if w["category"] == "quality":
        score = A.score_run(w["steps"], paces, run["distance_km"], run["duration_s"], avg_hr=run.get("avg_hr"))
        run["hit"] = score.hit
    return w


def log_run(state: dict, run: dict, today: date) -> dict:
    """Add a run (entered by hand or read from a screenshot).

    run: {"date", "distance" (display units), "duration" ("h:mm:ss"), "avg_hr"?, "rpe"?, "feel"?, "source"?}
    Returns {"state", "matched": workout view | None, "decision": {...} | None, "message": str}.
    """
    p, _ = _require(state)
    state = copy.deepcopy(state)
    try:
        duration_s = parse_duration(str(run["duration"]))
        distance_km = from_display_distance(float(run["distance"]), p["units"])
        run_date = date.fromisoformat(run["date"])
    except (ValueError, KeyError) as e:
        raise AppError(f"Check the run details: {e}")
    if distance_km <= 0 or distance_km > 120:
        raise AppError("Distance looks wrong.")
    if run_date > today:
        raise AppError("That date is in the future.")
    rpe = run.get("rpe")
    if rpe is not None and not 1 <= int(rpe) <= 10:
        raise AppError("Effort (RPE) is 1–10.")
    feel = run.get("feel")
    if feel is not None and feel not in A.FEELS:
        raise AppError("Unknown feel tag.")
    r = {"id": _new_id(state), "date": run_date.isoformat(), "distance_km": distance_km, "duration_s": duration_s,
         "avg_hr": float(run["avg_hr"]) if run.get("avg_hr") not in (None, "") else None,
         "rpe": int(rpe) if rpe is not None else None, "feel": feel, "source": run.get("source", "manual"),
         "workout_id": None, "hit": None}
    state["runs"].append(r)
    w = _attach(state, r)
    decision = None
    message = "Run saved."
    if w is not None:
        message = f"Matched to {w['title']} ({w['status']})."
        if w["template_id"] == "time_trial" and w["status"] == "completed":
            # a time trial is direct evidence: reset paces from it
            new = vdot_from_race(distance_km * 1000, duration_s)
            prof = state["profile"]
            prof["reference_distance_m"], prof["reference_time_s"] = distance_km * 1000, duration_s
            prof["vdot_confidence"] = "high"
            reason = _set_vdot(state, new, run_date, "Time trial", "Paces set from your time trial")
            decision = {"action": "reset", "reason": reason}
        elif w["category"] == "quality" and r["rpe"] is not None:
            decision = _evaluate(state, run_date)
    return {"state": state, "matched": _workout_view(w, state) if w else None, "decision": decision,
            "message": message}


def checkin(state: dict, run_id: int, rpe: int, feel: str, today: date) -> dict:
    """Post-run check-in for a run logged without RPE/feel. Re-evaluates paces."""
    if not 1 <= int(rpe) <= 10 or feel not in A.FEELS:
        raise AppError("Pick an effort 1–10 and a feel.")
    state = copy.deepcopy(state)
    r = next((x for x in state["runs"] if x["id"] == run_id), None)
    if r is None:
        raise AppError("Run not found")
    r["rpe"], r["feel"] = int(rpe), feel
    decision = None
    w = next((x for x in state["plan"]["workouts"] if x["id"] == r.get("workout_id")), None) if state["plan"] else None
    if w and w["category"] == "quality" and w["template_id"] != "time_trial":
        decision = _evaluate(state, _d(r["date"]))
    return {"state": state, "decision": decision}


def delete_run(state: dict, run_id: int) -> dict:
    state = copy.deepcopy(state)
    r = next((x for x in state["runs"] if x["id"] == run_id), None)
    if r is None:
        raise AppError("Run not found")
    state["runs"].remove(r)
    if state.get("plan"):
        for w in state["plan"]["workouts"]:
            if w.get("run_id") == run_id:
                w["run_id"] = None
                w["status"] = "planned"
    return state


def parse_screenshot(text: str, today: date, units: str = "mi") -> dict:
    """OCR text from a run screenshot → prefilled run form (display units)."""
    parsed = parse_activity_text(text, today)
    out: dict = {"date": parsed.date.isoformat() if parsed.date else today.isoformat(),
                 "date_found": parsed.date is not None}
    if parsed.distance_km is not None:
        out["distance"] = round(to_display_distance(parsed.distance_km, units), 2)
    if parsed.duration_s is not None:
        out["duration"] = format_duration(parsed.duration_s)
    if parsed.avg_hr is not None:
        out["avg_hr"] = parsed.avg_hr
    out["found"] = [k for k in ("distance", "duration", "avg_hr") if k in out]
    return out


def defaults() -> dict:
    return dict(DEFAULTS, goal_distances_m=GOAL_DISTANCE_M)

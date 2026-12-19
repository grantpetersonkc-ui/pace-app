"""v1 features over the same JSON state as app.py: easing off, swaps, skipping, recaps,
training load, progress history, race pacing, shoes, goal changes and post-race plans.

Every function is pure: it takes the state (plus `today` where time matters) and returns a
view, or a new state wrapped as {"state": ..., ...}. Nothing here reads a clock or storage.
"""
from __future__ import annotations

import copy
from datetime import date, timedelta

from . import adapter as A
from . import guardrails as G
from .app import (HARD, LIBRARY, AppError, _change, _d, _dist, _new_id, _require, _run_view, _workout_view, migrate, nice_title,
                  race_result, regenerate)
from .models import GOAL_DISTANCE_M
from .pace_calculator import vdot_from_race
from .plan_generator import goal_paces
from .race_predictor import predict_time_from_vdot
from .units import format_duration, format_pace, from_display_distance, pace_to_display, parse_duration
from .workout_library import steps_totals

MI = 1.609344
DEFAULT_SHOE_LIMIT_KM = 450 * MI  # ~450 mi


# ------------------------------------------------------------------ helpers

def _paces(state: dict) -> dict:
    plan = state["plan"]
    return goal_paces(plan["vdot"], plan["goal"])


def _km(w: dict, paces: dict) -> float:
    return steps_totals(w["steps"], paces).distance_km


def _easy_steps(km: float) -> list:
    return [{"kind": "work", "distance_m": round(max(km, 1.0) * 1000), "target": {"zone": "E"}}]


def _label(w: dict, paces: dict, units: str) -> str:
    return f"{w['title']} · {_dist(_km(w, paces), units):g} {units}"


def _week_of(state: dict, day: date) -> dict | None:
    start = (day - timedelta(days=day.weekday())).isoformat()
    return next((wk for wk in state["plan"]["weeks"] if wk["start"] == start), None)


def _workout(state: dict, workout_id: int) -> dict:
    w = next((x for x in state["plan"]["workouts"] if x["id"] == workout_id), None)
    if w is None:
        raise AppError("Workout not found")
    return w


def _runs_between(state: dict, lo: date, hi: date) -> list[dict]:
    return [r for r in state["runs"] if lo.isoformat() <= r["date"] <= hi.isoformat()]


def _variant(template_id: str, title_contains: str | None = None) -> tuple[str, list]:
    t = LIBRARY[template_id]
    vs = list(t.variants)
    v = next((v for v in vs if title_contains and title_contains in v.title), vs[len(vs) // 2])
    return v.title, copy.deepcopy(v.steps)


# ------------------------------------------------------------------ easing off & vacation

def ease_off(state: dict, mode: str, days: int, today: date, dry_run: bool = True) -> dict:
    """mode "sick": the next `days` days become shorter easy runs (Not Feeling 100%).
    mode "trip": no runs for `days` days, then a re-entry ramp at reduced volume, easy only.
    Returns {"state", "changes": [{"date", "was", "now"}], "back": str}."""
    _, plan = _require(state)
    if mode not in ("sick", "trip"):
        raise AppError("Pick Not feeling 100% or Vacation")
    if mode == "sick" and not A.NOT_FEELING_DAYS[0] <= days <= A.NOT_FEELING_DAYS[1]:
        raise AppError("Not feeling 100% lasts 3–7 days")
    if mode == "trip" and not 2 <= days <= 42:
        raise AppError("Vacation can be 2–42 days")
    new = copy.deepcopy(state)
    units = new["profile"]["units"]
    paces = _paces(new)
    lo, hi = today, today + timedelta(days=days - 1)
    rows = []
    for w in sorted(new["plan"]["workouts"], key=lambda x: x["date"]):
        d = _d(w["date"])
        if not lo <= d <= hi or w["status"] != "planned" or w["category"] == "race":
            continue
        was = _label(w, paces, units)
        if mode == "sick":
            km = A.not_feeling_distance(_km(w, paces))
            w.update(template_id="easy", category="easy", title="Easy (easing off)", steps=_easy_steps(km))
            now = _label(w, paces, units)
        else:
            w["status"] = "skipped"
            now = "Off"
        rows.append({"date": w["date"], "was": was, "now": now})
    back = ""
    if mode == "sick":
        back = (f"Back to your plan on {(hi + timedelta(days=1)):%a %b} {(hi + timedelta(days=1)).day}. "
                "If you still feel off, ease off again.")
        what, reason = "Not feeling 100%", f"{days} days of shorter easy runs ({len(rows)} workouts changed)."
    else:
        fractions = G.reentry_fractions(days)
        start = hi + timedelta(days=1)
        for i, frac in enumerate(fractions):
            w_lo = start + timedelta(days=7 * i)
            w_hi = w_lo + timedelta(days=6)
            for w in new["plan"]["workouts"]:
                d = _d(w["date"])
                if not w_lo <= d <= w_hi or w["status"] != "planned" or w["category"] == "race":
                    continue
                was = _label(w, paces, units)
                km = max(2.4, _km(w, paces) * frac)
                long = w["category"] == "long"
                w.update(template_id="long" if long else "easy", category="long" if long else "easy",
                         title="Long run (easy, re-entry)" if long else "Easy (re-entry)", steps=_easy_steps(km))
                rows.append({"date": w["date"], "was": was, "now": _label(w, paces, units)})
        back = A.reentry_reason(days) or "Short break: you pick up where the plan is."
        what, reason = "Vacation", f"{days} days off. {back}"
    rows.sort(key=lambda r: r["date"])
    if not dry_run:
        _change(new, today, what, reason)
        return {"state": new, "changes": rows, "back": back}
    return {"state": state, "changes": rows, "back": back}


# ------------------------------------------------------------------ swaps

def _work_seconds(steps: list, paces: dict) -> float:
    total = 0.0
    for s in steps:
        if "repeat" in s:
            total += s["repeat"] * _work_seconds(s["steps"], paces)
        elif s["kind"] == "work" and s["target"].get("zone") not in (None, "E"):
            total += steps_totals([s], paces).seconds
    return total


def _shorter(steps: list) -> list:
    out = copy.deepcopy(steps)
    for s in out:
        if "repeat" in s and s["repeat"] > 2:
            s["repeat"] -= 1
            return out
    for s in out:
        if "repeat" not in s and s["kind"] == "work":
            if "duration_s" in s:
                s["duration_s"] = round(s["duration_s"] * 0.75)
            elif "distance_m" in s:
                s["distance_m"] = round(s["distance_m"] * 0.75)
            return out
    return out


def _free_easy_day(state: dict, w: dict) -> dict | None:
    """An easy workout later in the same week that can take the quality session without
    putting two hard days back to back."""
    p, plan = state["profile"], state["plan"]
    wk = next(x for x in plan["weeks"] if x["index"] == w["week"])
    start = _d(wk["start"])
    near = [x for x in plan["workouts"]
            if (start - timedelta(days=1)).isoformat() <= x["date"] <= (start + timedelta(days=7)).isoformat()]
    for cand in sorted(near, key=lambda x: x["date"]):
        if cand["date"] <= w["date"] or cand["category"] not in ("easy", "recovery") or cand["status"] != "planned":
            continue
        if cand["week"] != w["week"]:
            continue
        cd = _d(cand["date"])
        hard_neighbours = [x for x in near if x["id"] not in (w["id"], cand["id"]) and x["category"] in HARD
                           and abs((_d(x["date"]) - cd).days) == 1]
        if not hard_neighbours and cd.weekday() not in p["rest_days"]:
            return cand
    return None


def swap_options(state: dict, workout_id: int) -> list[dict]:
    p, plan = _require(state)
    w = _workout(state, workout_id)
    paces, units = _paces(state), p["units"]
    km = _km(w, paces)
    t_pace = pace_to_display(paces["T"].mid, units)
    mph = (3600 / pace_to_display(paces["T"].mid, "mi")) if units == "mi" else 3600 / paces["T"].mid
    speed = f"{mph:.1f} {'mph' if units == 'mi' else 'km/h'}"
    opts = [{"id": "treadmill", "title": "Treadmill version",
             "sub": f"Same workout; threshold is about {speed}, 1% incline", "distance": _dist(km, units)}]
    if w["category"] == "quality":
        short = _shorter(w["steps"])
        opts.append({"id": "shorter", "title": "Shorter version", "sub": "One rep fewer, same paces",
                     "distance": _dist(steps_totals(short, paces).distance_km, units)})
        if w["template_id"] != "tempo":
            title, steps = _variant("tempo", "20min")
            opts.append({"id": "tempo", "title": "Steady tempo",
                         "sub": f"{title.replace('Tempo ', '')} continuous at {format_pace(t_pace)}/{units}",
                         "distance": _dist(steps_totals(steps, paces).distance_km, units)})
        if w["template_id"] != "hills":
            title, steps = _variant("hills", "8×")
            opts.append({"id": "hills", "title": "Hill repeats", "sub": "8 × 60 sec uphill by effort, jog down",
                         "distance": _dist(steps_totals(steps, paces).distance_km, units)})
        target = _free_easy_day(state, w)
        sub = (f"Easy today; this workout moves to {_d(target['date']):%A}" if target
               else "Easy today; this week's workout is dropped")
        opts.append({"id": "easy", "title": "Easy run instead", "sub": sub, "distance": _dist(km, units)})
    elif w["category"] in ("long",):
        opts.append({"id": "shorter", "title": "Shorter long run", "sub": "75% of the distance, same easy pace",
                     "distance": _dist(km * 0.75, units)})
    return opts


def swap_workout(state: dict, workout_id: int, option: str, today: date) -> dict:
    _require(state)
    new = copy.deepcopy(state)
    w = _workout(new, workout_id)
    if w["status"] != "planned":
        raise AppError("Only upcoming workouts can be swapped")
    paces = _paces(new)
    km = _km(w, paces)
    old_title = w["title"]
    message = ""
    if option == "treadmill":
        w["treadmill"] = True
        message = "Treadmill version: same workout, speeds shown on the workout."
    elif option == "shorter":
        if w["category"] == "long":
            w["steps"] = _easy_steps(km * 0.75)
            w["title"] = "Long run (shorter)"
        else:
            w["steps"] = _shorter(w["steps"])
            w["title"] = f"{w['title']} (shorter)"
        message = "Shortened."
    elif option in ("tempo", "hills"):
        title, steps = _variant("tempo", "20min") if option == "tempo" else _variant("hills", "8×")
        w.update(template_id=option, title=title, steps=steps)
        message = f"Swapped to {title}."
    elif option == "easy":
        target = _free_easy_day(new, w)
        quality = {k: copy.deepcopy(w[k]) for k in ("template_id", "category", "title", "steps")}
        if target is not None:
            tkm = _km(target, paces)
            target.update(quality)
            w.update(template_id="easy", category="easy", title="Easy", steps=_easy_steps(tkm))
            message = f"Easy today; {quality['title']} moved to {_d(target['date']):%A}."
        else:
            w.update(template_id="easy", category="easy", title="Easy", steps=_easy_steps(km))
            message = f"Easy today; {quality['title']} dropped this week."
    else:
        raise AppError("Unknown swap")
    _change(new, today, "Workout swapped", f"{old_title}: {message}")
    return {"state": new, "message": message}


# ------------------------------------------------------------------ missed workouts

def skip_workout(state: dict, workout_id: int, today: date) -> dict:
    """Let a missed (or upcoming) workout go without making it up."""
    _require(state)
    new = copy.deepcopy(state)
    w = _workout(new, workout_id)
    if w["status"] not in ("planned", "missed"):
        raise AppError("That workout is already done")
    w["status"] = "skipped"
    w["acknowledged"] = True
    _change(new, today, "Workout skipped", f"{w['title']} on {_d(w['date']):%a %b} {_d(w['date']).day}: not made up.")
    return new


def unskip_workout(state: dict, workout_id: int, today: date) -> dict:
    """Undo a skip: the workout is back on (or counts as missed if its day has passed)."""
    _require(state)
    new = copy.deepcopy(state)
    w = _workout(new, workout_id)
    if w["status"] != "skipped":
        raise AppError("That workout isn't skipped")
    w["status"] = "missed" if _d(w["date"]) < today else "planned"
    w["acknowledged"] = False
    _change(new, today, "Workout back on", f"{w['title']} on {_d(w['date']):%a %b} {_d(w['date']).day}.")
    return new


def run_missed_today(state: dict, workout_id: int, today: date) -> dict:
    """Do a recently missed workout today instead (easy version if it was hard and today is
    next to a hard day)."""
    _require(state)
    new = copy.deepcopy(state)
    w = _workout(new, workout_id)
    if w["status"] not in ("missed", "planned"):
        raise AppError("That workout is already done")
    if any(x["date"] == today.isoformat() and x["id"] != w["id"] and x["status"] == "planned"
           for x in new["plan"]["workouts"]):
        raise AppError("Today already has a workout")
    w["date"] = today.isoformat()
    w["status"] = "planned"
    w["acknowledged"] = True
    _change(new, today, "Missed workout moved", f"{w['title']} moved to today.")
    return new


def missed_view(state: dict, today: date) -> dict | None:
    """Missed workouts from the last 7 days that haven't been dealt with. The one that matters most
    (a workout, then a long run, then the latest) leads; the rest are listed so they can be cleared together."""
    p, plan = _require(state)
    paces = _paces(state)
    lo = (today - timedelta(days=7)).isoformat()
    cands = [w for w in plan["workouts"] if w["status"] == "missed" and not w.get("acknowledged")
             and w["date"] >= lo]
    if not cands:
        return None
    rank = {"quality": 0, "long": 1}
    cands.sort(key=lambda x: (rank.get(x["category"], 2), -_d(x["date"]).toordinal()))
    w = cands[0]
    wk = _week_of(state, _d(w["date"]))
    week_ws = [x for x in plan["workouts"] if x["week"] == w["week"] and x["category"] != "race"]
    planned = sum(_km(x, paces) for x in week_ws)
    missed_in_week = [x for x in week_ws if x["status"] == "missed"]
    free_today = not any(x["date"] == today.isoformat() and x["status"] == "planned" for x in plan["workouts"])
    others = sorted(cands[1:], key=lambda x: x["date"])
    return {"workout": _workout_view(w, state), "others": [_workout_view(x, state) for x in others],
            "count": len(cands), "week_planned": _dist(planned, p["units"]),
            "week_without": _dist(planned - sum(_km(x, paces) for x in missed_in_week), p["units"]),
            "can_run_today": free_today,
            "repeat_warning": A.repeat_week_reason(len(missed_in_week)) if len(missed_in_week) >= 2 else None,
            "week": wk["index"] if wk else None}


# ------------------------------------------------------------------ recap, load, progress

def _partial(state: dict, wk: dict) -> bool:
    """A week the plan only covers part of, because it was started mid-week."""
    plan = state["plan"]
    created = plan.get("created") or (plan.get("vdot_history") or [{}])[0].get("date")
    if not created:
        return False
    start = _d(wk["start"])
    return start < _d(created) <= start + timedelta(days=6)


def _week_done(state: dict, wk: dict) -> tuple[float, int, float, list[int]]:
    lo = _d(wk["start"])
    runs = _runs_between(state, lo, lo + timedelta(days=6))
    return (sum(r["distance_km"] for r in runs), len(runs), sum(r["duration_s"] for r in runs),
            [r["rpe"] for r in runs if r.get("rpe")])


def week_recap(state: dict, week_index: int | None, today: date) -> dict:
    p, plan = _require(state)
    paces, units = _paces(state), p["units"]
    if week_index is None:  # the last finished week
        past = [wk for wk in plan["weeks"] if _d(wk["start"]) + timedelta(days=6) < today]
        if not past:
            raise AppError("No finished week yet")
        wk = past[-1]
    else:
        wk = next((x for x in plan["weeks"] if x["index"] == week_index), None)
        if wk is None:
            raise AppError("Week not found")
    ws = [w for w in plan["workouts"] if w["week"] == wk["index"] and w["category"] != "race"]
    planned = sum(_km(w, paces) for w in ws)
    done_km, n_runs, secs, rpes = _week_done(state, wk)
    completed = sum(1 for w in ws if w["status"] in ("completed", "partial"))
    lo = _d(wk["start"])
    hi = lo + timedelta(days=6)
    runs = _runs_between(state, lo, hi)
    highlights = []
    hits = [r for r in runs if r.get("hit")]
    for r in hits:
        w = next((x for x in ws if x["id"] == r.get("workout_id")), None)
        if w:
            highlights.append({"kind": "hit", "text": f"{w['title']}: on target"})
    if runs:
        longest = max(runs, key=lambda r: r["distance_km"])
        highlights.append({"kind": "long", "text": f"Longest run: {_dist(longest['distance_km'], units):g} {units}"})
    for c in state["changes"]:
        if lo.isoformat() <= c["date"] <= hi.isoformat() and c["what"] in ("Paces faster", "Paces eased",
                                                                          "Time trial", "New race result"):
            highlights.append({"kind": "pace", "text": c["reason"]})
    nxt = next((x for x in plan["weeks"] if x["index"] == wk["index"] + 1), None)
    nxt_view = None
    if nxt:
        nws = [w for w in plan["workouts"] if w["week"] == nxt["index"] and w["category"] != "race"]
        nkm = sum(_km(w, paces) for w in nws)
        key = [f"{_d(w['date']):%a} {w['title']}" for w in sorted(nws, key=lambda w: w["date"])
               if w["category"] in ("quality", "long")]
        nxt_view = {"index": nxt["index"], "distance": _dist(nkm, units), "phase": nxt["phase"],
                    "change_pct": round((nkm / planned - 1) * 100) if planned and not _partial(state, wk) else None,
                    "after_short_week": _partial(state, wk), "key": key,
                    "is_cutback": nxt["is_cutback"]}
    created = plan.get("created") or (plan.get("vdot_history") or [{}])[0].get("date")
    first_day = created if _partial(state, wk) else wk["start"]
    return {"index": wk["index"], "start": wk["start"], "first_day": first_day,
            "end": (lo + timedelta(days=6)).isoformat(), "phase": wk["phase"], "short": _partial(state, wk), "planned": _dist(planned, units),
            "done": _dist(done_km, units), "runs": n_runs, "workouts": len(ws), "completed": completed,
            "time": format_duration(secs) if secs else "0:00", "avg_rpe": round(sum(rpes) / len(rpes), 1) if rpes else None,
            "highlights": highlights[:4], "next": nxt_view, "units": units}


def weekly_series(state: dict, today: date) -> list[dict]:
    """Every plan week: planned distance, and done distance for weeks that have started."""
    p, plan = _require(state)
    paces, units = _paces(state), p["units"]
    out = []
    for wk in plan["weeks"]:
        start = _d(wk["start"])
        ws = [w for w in plan["workouts"] if w["week"] == wk["index"] and w["category"] != "race"]
        done = _week_done(state, wk)[0] if start <= today else None
        out.append({"index": wk["index"], "start": wk["start"], "phase": wk["phase"], "is_cutback": wk["is_cutback"],
                    "planned": _dist(sum(_km(w, paces) for w in ws), units),
                    "done": _dist(done, units) if done is not None else None,
                    "current": start <= today <= start + timedelta(days=6), "short": _partial(state, wk)})
    return out


def load_view(state: dict, today: date) -> dict:
    p, plan = _require(state)
    series = weekly_series(state, today)
    cur = next((s for s in series if s["current"]), None)
    idx = series.index(cur) if cur else next((i for i, s in enumerate(series) if _d(s["start"]) > today), len(series))
    # a short first week (plan started mid-week) would make the next week look like a huge jump
    prior = [s for s in series[max(0, idx - 4):idx] if not s.get("short")]
    # use what was actually run where we have it, else what was planned
    prior_vals = [s["done"] if s["done"] is not None and s["done"] > 0 else s["planned"] for s in prior]
    avg = sum(prior_vals) / len(prior_vals) if prior_vals else None
    this = cur["planned"] if cur else (series[0]["planned"] if series else 0)
    ratio = round(this / avg, 2) if avg else None
    zone = None if ratio is None else ("low" if ratio < 0.8 else "safe" if ratio <= 1.3 else "high")
    checks = []
    nxt = series[idx + 1] if cur and idx + 1 < len(series) else None
    if cur and nxt and cur["planned"]:
        pct = round((nxt["planned"] / cur["planned"] - 1) * 100)
        ok = pct <= G.MAX_WEEKLY_INCREASE * 100 + 0.5
        checks.append({"ok": ok or nxt["is_cutback"] or nxt["phase"] == "taper",
                       "text": (f"Next week is {pct:+d}%" + (" (lighter week)" if nxt["is_cutback"] else "")
                                + (", within the 10% limit." if pct > 0 else "."))})
    week_start = today - timedelta(days=today.weekday())
    ws = sorted([w for w in plan["workouts"] if week_start.isoformat() <= w["date"] <= (week_start + timedelta(days=6)).isoformat()],
                key=lambda w: w["date"])
    b2b = any(a["category"] in HARD and b["category"] in HARD and (_d(b["date"]) - _d(a["date"])).days == 1
              for a, b in zip(ws, ws[1:]))
    checks.append({"ok": not b2b, "text": "Two hard days back to back this week." if b2b else "No hard days back to back."})
    recent = [r for r in sorted(state["runs"], key=lambda r: r["date"], reverse=True) if r.get("rpe")][:2]
    if len(recent) == 2 and all(r["rpe"] >= 8 for r in recent):
        checks.append({"ok": False, "text": "Your last 2 check-ins were effort 8+. If the next workout is too, paces hold."})
    elif any(r.get("feel") == "pain" for r in recent):
        checks.append({"ok": False, "text": "You logged pain recently. Ease off if it's still there."})
    return {"ratio": ratio, "zone": zone, "this_week": this, "average": round(avg, 1) if avg else None,
            "series": series[max(0, idx - 7):idx + 1], "checks": checks, "units": p["units"]}


def progress_view(state: dict, today: date) -> dict:
    p, plan = _require(state)
    hist = [{"date": h["date"], "vdot": round(h["vdot"], 1)} for h in plan["vdot_history"]]
    series = weekly_series(state, today)
    total_km = sum(r["distance_km"] for r in state["runs"])
    return {"vdot": round(plan["vdot"], 1), "vdot_start": hist[0]["vdot"] if hist else round(plan["vdot"], 1),
            "history": hist, "weeks": [s for s in series if _d(s["start"]) <= today][-8:],
            "total": _dist(total_km, p["units"]), "runs": len(state["runs"]), "units": p["units"],
            "since": plan["start"]}


# ------------------------------------------------------------------ race day

def race_plan(state: dict, goal_time: str | None, strategy: str) -> dict:
    p, plan = _require(state)
    goal = plan["goal"]
    if goal not in GOAL_DISTANCE_M:
        raise AppError("This plan has no race")
    units = p["units"]
    dist_m = GOAL_DISTANCE_M[goal]
    predicted = predict_time_from_vdot(plan["vdot"], dist_m)
    target = parse_duration(goal_time) if goal_time else predicted
    unit_m = 1609.344 if units == "mi" else 1000.0
    n_full = int(dist_m // unit_m)
    tail = dist_m / unit_m - n_full
    avg = target / (dist_m / unit_m)  # seconds per unit
    if strategy == "even":
        factors = [1.0] * n_full
    else:
        first, last = min(3, n_full // 3), min(3, n_full // 4)
        factors = [1.013] * first + [1.0] * (n_full - first - last) + [0.992] * last
    # scale so the full splits plus the tail add up to the target exactly
    scale = (target - avg * tail * (factors[-1] if factors else 1)) / (avg * sum(factors)) if factors else 1
    rows, clock = [], 0.0
    for i, f in enumerate(factors, 1):
        s = avg * f * scale
        clock += s
        rows.append({"unit": f"{i}", "split": format_pace(s), "clock": format_duration(clock),
                     "segment": "start" if f > 1 else "finish" if f < 1 else "middle"})
    tail_s = target - clock
    # the final partial unit (e.g. the last 0.1 mi): show its pace like every other row, not its duration
    rows.append({"unit": f"{dist_m / unit_m:.1f}", "split": format_pace(tail_s / tail) if tail > 0 else format_duration(tail_s),
                 "clock": format_duration(target), "segment": "end", "tail": True})
    return {"goal": goal, "target": format_duration(target), "predicted": format_duration(predicted),
            "safe": format_duration(predicted * 1.025), "avg_pace": format_pace(avg), "units": units,
            "strategy": strategy, "rows": rows, "race_date": plan["race_date"]}


def record_race(state: dict, distance: str, time: str, today: date) -> dict:
    """Race result with a before/after fitness score, kept in the race log."""
    _, plan = _require(state)
    before = round(plan["vdot"], 1)
    goal_s = state["profile"].get("goal_time_s")
    new = race_result(state, distance, time, today)
    new.setdefault("races", []).append({"date": today.isoformat(), "distance": distance,
                                        "time_s": parse_duration(time), "goal_time_s": goal_s})
    diff = (goal_s - parse_duration(time)) if goal_s and distance == plan["goal"] else None
    return {"state": new, "before": before, "after": round(new["plan"]["vdot"], 1),
            "goal_diff": format_duration(abs(diff)) if diff is not None else None,
            "beat_goal": diff >= 0 if diff is not None else None}


def next_plan(state: dict, choice: str, today: date) -> dict:
    """After a race: recover (easy fortnight then steady running), a 10K, a marathon, or just keep fit."""
    _require(state)
    if choice == "recover":
        new = regenerate(state, {"goal": "maintenance", "plan_weeks": 8, "clear_race_date": True}, today)
        cut = (today + timedelta(days=14)).isoformat()
        paces = _paces(new)
        for w in new["plan"]["workouts"]:
            if w["date"] < cut and w["category"] in ("quality", "long"):
                km = _km(w, paces) * 0.7
                w.update(template_id="easy", category="easy", title="Easy (recovery)", steps=_easy_steps(km))
        _change(new, today, "Recovery", "Two weeks of short easy runs, then steady training.")
        return new
    if choice == "10k":
        return regenerate(state, {"goal": "10k", "race_date": (today + timedelta(weeks=10)).isoformat()}, today)
    if choice == "marathon":
        return regenerate(state, {"goal": "marathon", "race_date": (today + timedelta(weeks=18)).isoformat()}, today)
    if choice == "fit":
        return regenerate(state, {"goal": "maintenance", "plan_weeks": 12, "clear_race_date": True}, today)
    raise AppError("Unknown choice")


# ------------------------------------------------------------------ goal changes

def goal_preview(state: dict, changes: dict, today: date) -> dict:
    """What a goal change would do, before it's made."""
    p, plan = _require(state)
    goal = changes.get("goal") or p["goal"]
    race_date = changes.get("race_date") or (p["race_date"] if goal == p["goal"] else None)
    gt = changes.get("goal_time")
    old_gt = p.get("goal_time_s")
    same_time = (not gt and not old_gt) or (gt and old_gt and abs(parse_duration(gt) - old_gt) < 1)
    unchanged = goal == p["goal"] and (race_date or None) == (p.get("race_date") or None) and same_time
    next_mon = today + timedelta(days=7 - today.weekday())
    # weeks from next Monday on, since that's where a rebuilt plan starts
    weeks_now = len([wk for wk in plan["weeks"] if _d(wk["start"]) >= next_mon])
    weeks_new = None
    if race_date:
        weeks_new = max(0, (_d(race_date) - next_mon).days // 7 + 1)
    out = {"weeks_now": weeks_now, "weeks_new": weeks_new, "vdot": round(plan["vdot"], 1), "needed_vdot": None,
           "notes": [], "unchanged": bool(unchanged)}
    if unchanged:
        out["notes"].append({"ok": True, "text": "That's your current goal. Nothing to change."})
        return out
    if gt and goal in GOAL_DISTANCE_M:
        try:
            need = vdot_from_race(GOAL_DISTANCE_M[goal], parse_duration(gt))
        except ValueError as e:
            raise AppError(str(e))
        out["needed_vdot"] = round(need, 1)
        if need > plan["vdot"] + 0.4:
            out["notes"].append({"ok": False, "text": f"{gt} needs a fitness score near {need:.1f}. You're at "
                                 f"{plan['vdot']:.1f}, so you'll train at today's paces until a run shows you've improved."})
        else:
            out["notes"].append({"ok": True, "text": f"{gt} fits your current fitness ({plan['vdot']:.1f})."})
    if weeks_new is not None:
        if weeks_new < 8:
            out["notes"].append({"ok": False, "text": "Plans need at least 8 weeks; pick a later date."})
        elif weeks_new > 20:
            out["notes"].append({"ok": True, "text": "More than 20 weeks out: the plan starts later and keeps you steady until then."})
        else:
            delta = weeks_new - weeks_now
            out["notes"].append({"ok": True, "text": ("Same length plan." if delta == 0 else
                                                      f"{abs(delta)} week{'s' if abs(delta) != 1 else ''} "
                                                      f"{'added' if delta > 0 else 'removed'}: the plan is rebuilt from next Monday.")})
    return out


def set_goal(state: dict, changes: dict, today: date) -> dict:
    changes = dict(changes)
    gt = changes.pop("goal_time", None)
    new = regenerate(state, changes, today)
    new["profile"]["goal_time_s"] = parse_duration(gt) if gt else None
    return new


# ------------------------------------------------------------------ shoes

def _shoe_km(state: dict, shoe: dict) -> float:
    return shoe.get("start_km", 0.0) + sum(r["distance_km"] for r in state["runs"] if r.get("shoe_id") == shoe["id"])


def shoes_view(state: dict) -> list[dict]:
    units = state["profile"]["units"] if state.get("profile") else "mi"
    out = []
    for s in state.get("shoes", []):
        km = _shoe_km(state, s)
        frac = km / s["limit_km"] if s["limit_km"] else 0
        out.append({"id": s["id"], "name": s["name"], "distance": _dist(km, units), "limit": _dist(s["limit_km"], units),
                    "fraction": round(frac, 3), "status": "replace" if frac >= 0.9 else "good",
                    "default_for": s.get("default_for", []), "retired": s.get("retired", False)})
    return out


def add_shoe(state: dict, name: str, limit: float | None, start: float | None, default_for: list[str]) -> dict:
    state = copy.deepcopy(migrate(state))
    units = state["profile"]["units"] if state.get("profile") else "mi"
    name = (name or "").strip()[:40]
    if not name:
        raise AppError("Give the shoe a name")
    shoe = {"id": _new_id(state), "name": name,
            "limit_km": from_display_distance(float(limit), units) if limit else DEFAULT_SHOE_LIMIT_KM,
            "start_km": from_display_distance(float(start), units) if start else 0.0,
            "default_for": [c for c in default_for if c in ("easy", "quality", "long", "all")], "retired": False}
    state.setdefault("shoes", []).append(shoe)
    return state


def retire_shoe(state: dict, shoe_id: int) -> dict:
    state = copy.deepcopy(state)
    s = next((x for x in state.get("shoes", []) if x["id"] == shoe_id), None)
    if s is None:
        raise AppError("Shoe not found")
    s["retired"] = not s.get("retired", False)
    return state


def set_run_shoe(state: dict, run_id: int, shoe_id: int | None) -> dict:
    state = copy.deepcopy(state)
    r = next((x for x in state["runs"] if x["id"] == run_id), None)
    if r is None:
        raise AppError("Run not found")
    r["shoe_id"] = shoe_id
    return state


def pick_shoe(state: dict, category: str | None) -> int | None:
    shoes = [s for s in state.get("shoes", []) if not s.get("retired")]
    if not shoes:
        return None
    cat = "long" if category == "long" else "quality" if category in ("quality", "race") else "easy"
    for s in shoes:
        if cat in s.get("default_for", []):
            return s["id"]
    for s in shoes:
        if "all" in s.get("default_for", []):
            return s["id"]
    return shoes[0]["id"]


def assign_shoe_to_latest(state: dict) -> dict:
    """Give the newest run without a shoe its default shoe (called after logging)."""
    runs = [r for r in state["runs"] if "shoe_id" not in r]
    if not runs or not state.get("shoes"):
        return state
    state = copy.deepcopy(state)
    wk = {w["id"]: w for w in (state.get("plan") or {}).get("workouts", [])}
    for r in state["runs"]:
        if "shoe_id" not in r:
            w = wk.get(r.get("workout_id"))
            r["shoe_id"] = pick_shoe(state, w["category"] if w else None)
    return state


# ------------------------------------------------------------------ history

def history_view(state: dict) -> list[dict]:
    """Runs grouped by plan week (newest first), with week totals."""
    p = state.get("profile")
    units = p["units"] if p else "mi"
    plan = state.get("plan") or {"weeks": [], "workouts": []}
    wmap = {w["id"]: w for w in plan.get("workouts", [])}
    shoes = {s["id"]: s["name"] for s in state.get("shoes", [])}
    groups: dict[str, dict] = {}
    for r in sorted(state["runs"], key=lambda r: (r["date"], r["id"]), reverse=True):
        d = _d(r["date"])
        start = d - timedelta(days=d.weekday())
        key = start.isoformat()
        wk = next((x for x in plan.get("weeks", []) if x["start"] == key), None)
        g = groups.setdefault(key, {"start": key, "index": wk["index"] if wk else None, "km": 0.0, "runs": [],
                                    "planned": None})
        w = wmap.get(r.get("workout_id"))
        pace = r["duration_s"] / r["distance_km"] if r["distance_km"] else None
        g["km"] += r["distance_km"]
        g["runs"].append({"id": r["id"], "date": r["date"], "distance": _dist(r["distance_km"], units),
                          "duration": format_duration(r["duration_s"]),
                          "pace": format_pace(pace_to_display(pace, units)) if pace else None,
                          "title": nice_title(w["title"]) if w else "Run", "category": w["category"] if w else "easy",
                          "workout_id": r.get("workout_id"), "hit": r.get("hit"), "rpe": r.get("rpe"),
                          "feel": r.get("feel"), "shoe": shoes.get(r.get("shoe_id"))})
    if plan.get("workouts") and state.get("plan"):
        paces = _paces(state)
        for g in groups.values():
            if g["index"] is not None:
                ws = [w for w in plan["workouts"] if w["week"] == g["index"] and w["category"] != "race"]
                g["planned"] = _dist(sum(_km(w, paces) for w in ws), units)
    out = []
    for g in groups.values():
        g["distance"] = _dist(g.pop("km"), units)
        out.append(g)
    return out


def log_run(state: dict, run: dict, today: date) -> dict:
    """app.log_run, then give the new run its default shoe."""
    from .app import log_run as _log
    out = _log(state, run, today)
    out["state"] = assign_shoe_to_latest(out["state"])
    return out


# ------------------------------------------------------------------ coach's take on a run

def _secs(p: str | None) -> int | None:
    if not p:
        return None
    m, s = p.split(":")
    return int(m) * 60 + int(s)


def _fmt_secs(s: float) -> str:
    s = round(abs(s))
    return f"{s // 60}:{s % 60:02d}" if s >= 60 else f"{s} sec"


def run_insights(state: dict, run_id: int, today: date) -> dict:
    """A short coaching read of one logged run: a headline, a few points and what's next.
    Rule-based, from the run against its planned workout, the check-in and the week around it."""
    p, plan = _require(state)
    units = p["units"]
    r = next((x for x in state["runs"] if x["id"] == run_id), None)
    if r is None:
        raise AppError("Run not found")
    rv = _run_view(r, units)
    w = next((x for x in plan["workouts"] if x["id"] == r.get("workout_id")), None)
    wv = _workout_view(w, state, detail=True) if w else None
    points: list[dict] = []
    head, tone = "Nice work", "good"
    cat = w["category"] if w else None
    run_p, mins = _secs(rv["pace"]), r["duration_s"] / 60
    rpe, feel = r.get("rpe"), r.get("feel")

    def add(kind: str, text: str, t: str = "good"):
        points.append({"kind": kind, "tone": t, "text": text})

    # --- pace against the target
    mp = (wv or {}).get("main_pace")
    if w and mp and run_p:
        fast, slow = _secs(mp["fast"]), _secs(mp["slow"])
        if cat in ("easy", "recovery", "long"):
            if run_p < fast - 10:
                add("pace", f"{_fmt_secs(fast - run_p)}/{units} quicker than your easy range ({mp['fast']}–{mp['slow']}). "
                            "Easy runs build your engine best when they really are easy; slowing down saves your legs for the workouts.", "warn")
                head, tone = "Strong, but slow it down", "warn"
            elif run_p > slow + 30:
                add("pace", "Slower than your easy range. That's fine on easy days: heat, hills and tired legs all slow you down.")
                head = "Easy miles banked"
            else:
                add("pace", f"Right in your easy range ({mp['fast']}–{mp['slow']}). This is exactly how easy runs should feel.")
                head = "Textbook easy run" if cat != "long" else "Long run in the bank"
        elif cat == "quality":
            if r.get("hit"):
                add("pace", "On target for this workout. Sessions like this are what make race day feel easier.")
                head = "Workout nailed"
            else:
                add("pace", f"Off target this time (the hard parts aim for {mp['fast']}–{mp['slow']}). One session doesn't change much; "
                            "if it keeps happening, Pace eases your paces for you.", "warn")
                head, tone = "Tough one, still counts", "warn"

    # --- distance against the plan
    if w and wv and wv["distance"]:
        ratio = rv["distance"] / wv["distance"]
        if ratio < 0.8:
            add("distance", f"About {round(ratio * 100)}% of the planned {wv['distance']:g} {units}. Fine if you felt off; "
                            "don't add the missing miles to another day.", "warn")
            if tone == "good":
                head = "Every mile counts"
        elif ratio > 1.15:
            add("distance", f"{round((ratio - 1) * 100)}% longer than planned. Extra miles are best kept easy, and not made a habit; "
                            "the plan builds slowly on purpose.", "warn")

    # --- effort and feel
    if rpe:
        if cat in ("easy", "recovery") and rpe >= 7:
            add("effort", f"Effort {rpe} on an easy day is high. Heat, poor sleep or built-up fatigue can do it; keep the next day gentle.", "warn")
        elif cat == "quality" and rpe <= 4 and r.get("hit"):
            add("effort", f"Effort only {rpe} on a workout. If that keeps happening, your paces are ready to move up.")
        elif cat == "quality" and rpe >= 9:
            add("effort", f"Effort {rpe} is close to all-out. Workouts should be hard but controlled, about a 7 or 8.", "warn")
        elif cat == "long" and rpe <= 5:
            add("effort", "Comfortable effort on the long run. That's the goal: time on your feet without digging a hole.")
    if feel == "pain":
        add("feel", "You logged pain. Rest or cross-train until it's gone. If it lasts more than a few days or changes how you run, "
                    "get it checked by a professional.", "bad")
        head, tone = "Listen to your body", "bad"
    elif feel == "rough":
        add("feel", "Rough days happen. Prioritise sleep, food and water today; one rough run says little about your fitness.")

    # --- long runs: fuelling
    if mins >= 75:
        add("fuel", "Over 75 minutes: practise fuelling on runs this long, about a gel or sports drink every 30–45 minutes, "
                    "so race day holds no surprises.")

    # --- unplanned runs
    if not w:
        planned_today = any(x["date"] == r["date"] and x["category"] != "race" for x in plan["workouts"])
        if planned_today:
            add("extra", "An extra run on a workout day. Keep extras easy so they don't take away from your key sessions.")
            head = "Bonus miles"
        else:
            add("extra", "A run on a rest day. An easy shake-out is fine, but rest days are when your body absorbs the training, "
                         "so try not to skip them often.")
            head = "Bonus miles"
        if run_p:
            easy = goal_paces(plan["vdot"], plan["goal"])["E"]
            fast_s = pace_to_display(easy.fast, units)
            if run_p < fast_s - 10:
                add("pace", f"Quicker than your easy pace ({format_pace(fast_s)}). Extra runs should be gentle.", "warn")

    # --- the week so far
    wk = _week_of(state, _d(r["date"]))
    week = None
    if wk:
        paces = _paces(state)
        ws = [x for x in plan["workouts"] if x["week"] == wk["index"] and x["category"] != "race"]
        planned = sum(_km(x, paces) for x in ws)
        done = _week_done(state, wk)[0]
        week = {"index": wk["index"], "done": _dist(done, units), "planned": _dist(planned, units)}

    # --- what's next
    # for an older run, "next" means next from today, not from the day of the run
    recent = (today - _d(r["date"])).days <= 1
    after = r["date"] if recent else (today - timedelta(days=1)).isoformat()
    nxt = sorted([x for x in plan["workouts"] if x["date"] > after and x["status"] == "planned"], key=lambda x: x["date"])
    nxt_view, nxt_tip = None, None
    if nxt:
        n = nxt[0]
        gap = (_d(n["date"]) - _d(r["date"])).days if recent else None
        if not recent:
            nxt_tip = "That's today's run." if n["date"] == today.isoformat() else None
        nxt_view = {"id": n["id"], "date": n["date"], "title": nice_title(n["title"]), "category": n["category"],
                    "distance": _workout_view(n, state)["distance"]}
        if gap is None:
            pass
        elif gap > 1:
            nxt_tip = "Rest day next. Enjoy it: recovery is part of the plan."
        elif n["category"] in HARD:
            nxt_tip = "A workout is next. Easy evening, good sleep, and arrive fresh."
        elif n["category"] == "long":
            nxt_tip = "Long run next. Eat well tonight and get to bed early."
        else:
            nxt_tip = "Easy run next. Keep it truly easy."

    # running burns roughly 1 kcal per kg of body weight per km, almost regardless of pace
    kcal = round(p["weight_kg"] * r["distance_km"] / 10) * 10 if p.get("weight_kg") else None
    return {"headline": head, "tone": tone, "points": points[:4], "week": week, "next": nxt_view, "next_tip": nxt_tip,
            "kcal": kcal,
            "next_label": "Next" if recent else "Coming up",
            "units": units}


# ------------------------------------------------------------------ editing a logged run

def edit_run(state: dict, run_id: int, run: dict, today: date) -> dict:
    """Change a logged run's date, distance, time or heart rate. It's re-matched to the plan as if
    logged fresh, keeping its check-in and shoe. Returns the new state and the run's new id."""
    from .app import delete_run as _delete
    old = next((x for x in state["runs"] if x["id"] == run_id), None)
    if old is None:
        raise AppError("Run not found")
    keep = {"rpe": old.get("rpe"), "feel": old.get("feel"), "source": old.get("source") or "manual"}
    st = _delete(state, run_id)
    out = log_run(st, {**keep, **{k: v for k, v in run.items() if v is not None}}, today)
    st = out["state"]
    new = st["runs"][-1]
    if old.get("shoe_id") is not None:
        new["shoe_id"] = old["shoe_id"]
    return {"state": st, "run_id": new["id"], "matched": out.get("matched"), "message": out.get("message")}


# ------------------------------------------------------------------ coach's briefing for a scheduled workout

_BRIEF = {
    "easy": ("Easy does it", "Conversational pace. If you can't talk in full sentences, slow down."),
    "recovery": ("Shake it out", "Slower than feels necessary. This run is about recovery, not fitness."),
    "long": ("Time on your feet", "Start slower than feels right and stay relaxed. Finishing strong beats starting fast."),
    "long_mp": ("Steady finish", "Keep the early miles easy, then settle into steady race effort when the plan says."),
    "progression": ("Finish strong", "Hold back early. The last third is where the work is, so save something for it."),
    "tempo": ("Comfortably hard", "You can say a few words, not hold a conversation. Even pacing beats a fast start."),
    "cruise_intervals": ("Smooth and steady", "Threshold effort in chunks. Same pace every rep, short easy jogs between."),
    "vo2_intervals": ("Hard, controlled repeats", "Run each rep at the same pace. The last should be as fast as the first, just harder."),
    "reps": ("Quick feet", "Fast but relaxed: tall posture, quick turnover. Take the full recoveries."),
    "hills": ("Power up", "Drive your arms, short quick steps, and run by effort, not pace. Jog down easy."),
    "race_pace": ("Race rehearsal", "Lock in race pace exactly. Practise the shoes and breakfast you'll race in."),
    "time_trial": ("Fitness check", "Warm up well, start controlled, and empty the tank in the last third."),
    "race": ("Race day", "Start at goal pace, not faster. Be patient for the first half, then race the second."),
}


def workout_briefing(state: dict, workout_id: int, today: date) -> dict:
    """A coach's briefing for a scheduled workout: what it's for, how to run it, and suggestions
    based on the runs and days around it. Rule-based."""
    p, plan = _require(state)
    units = p["units"]
    w = _workout(state, workout_id)
    wv = _workout_view(w, state, detail=True)
    tid, cat = w["template_id"], w["category"]
    head, focus = _BRIEF.get(tid, ("Run it your way", "Stay relaxed and run by feel."))
    points: list[dict] = []
    adjust = None
    d = _d(w["date"])

    def add(kind: str, text: str, tone: str = "good"):
        points.append({"kind": kind, "tone": tone, "text": text})

    # --- how you've been feeling
    recent = [r for r in sorted(state["runs"], key=lambda r: r["date"], reverse=True)
              if (d - _d(r["date"])).days in range(0, 8)][:3]
    if any(r.get("feel") == "pain" and (d - _d(r["date"])).days <= 3 for r in recent):
        add("feel", "You logged pain recently. If it's still there, ease off instead of running through it.", "bad")
        adjust = {"action": "ease", "text": "Ease off for a few days"}
    else:
        rpes = [r["rpe"] for r in recent[:2] if r.get("rpe")]
        rough = sum(1 for r in recent[:2] if r.get("feel") == "rough")
        if (len(rpes) == 2 and sum(rpes) / 2 >= 7) or rough >= 2:
            add("effort", "Your last runs felt hard. If you're still tired, take the shorter version or swap to an easy run. "
                          "That's smart training, not skipping.", "warn")
            if cat in ("quality", "long"):
                adjust = {"action": "swap", "text": "See easier options"}

    # --- the days around it
    def on(day: date):
        return next((x for x in plan["workouts"] if x["date"] == day.isoformat()), None)
    prev, nxt = on(d - timedelta(days=1)), on(d + timedelta(days=1))
    if cat in ("easy", "recovery"):
        if prev and prev["category"] in HARD:
            add("context", f"Yesterday was {nice_title(prev['title']).lower()}. Keeping today gentle is how that work turns into fitness.")
        if nxt and nxt["category"] in HARD:
            add("context", f"{nice_title(nxt['title'])} tomorrow. Keep this one easy so you arrive fresh.")
    elif cat in ("quality", "long") and prev and prev["category"] in HARD:
        add("context", "Back-to-back hard days. Run this one by feel and don't chase the numbers.", "warn")

    # --- missed runs this week
    wk = _week_of(state, d)
    if wk:
        missed = [x for x in plan["workouts"] if x["week"] == wk["index"] and x["status"] in ("missed", "skipped") and x["date"] < w["date"]]
        if missed:
            add("context", "Missed a run earlier this week? Don't add extra to make up for it; just run this as planned.")

    # --- workout-specific
    if cat == "quality" and tid not in ("time_trial",):
        add("warmup", "Warm up with 10–15 minutes easy and a few strides; cool down easy after.")
        earlier = [x for x in plan["workouts"] if x["template_id"] == tid and x["date"] < w["date"]]
        if not earlier:
            kind = {"hills": "hill", "vo2_intervals": "interval", "cruise_intervals": "threshold", "tempo": "tempo",
                    "progression": "progression", "reps": "speed", "race_pace": "race-pace"}.get(tid, "workout")
            add("first", f"Your first {kind} session of the plan. Aim to finish feeling you could have done a bit more.")
        last_q = next((r for r in sorted(state["runs"], key=lambda r: r["date"], reverse=True)
                       if r.get("hit") is False and r["date"] < w["date"]), None)
        if last_q:
            add("pace", "Your last workout was off target. Focus on even effort this time rather than chasing the pace.")
    if cat == "long":
        longs = [steps_totals(x["steps"], _paces(state)).distance_km for x in plan["workouts"]
                 if x["category"] == "long" and x["date"] < w["date"]]
        this_km = steps_totals(w["steps"], _paces(state)).distance_km
        if longs and this_km > max(longs) + 0.3:
            add("milestone", "Your longest run of the plan so far. Take it steady; this is a big one.")
        if wv["seconds"] >= 75 * 60:
            add("fuel", "Over 75 minutes: take water, and a gel or sports drink every 30–45 minutes.")
    if cat == "race":
        add("fuel", "Eat a familiar breakfast 2–3 hours before, and nothing new on race day.")

    # --- what to wear
    sid = pick_shoe(state, cat)
    shoe = next((s for s in state.get("shoes", []) if s["id"] == sid), None)
    if shoe:
        add("shoe", f"Shoes: your {shoe['name']}.")

    return {"headline": head, "focus": focus, "points": points[:5], "adjust": adjust, "units": units}


# ------------------------------------------------------------------ points and levels

LEVELS = [  # (name, points needed, colour)
    ("Starter", 0, "#FFD60A"), ("Mover", 300, "#FF9F1C"), ("Runner", 1000, "#3DDC84"), ("Strider", 2500, "#2F8CFF"),
    ("Pacer", 5000, "#A37BFF"), ("Racer", 9000, "#FF4D6A"), ("Elite", 15000, "#E8E8E8"), ("Legend", 25000, "#FF5A1F"),
]
POINTS = {"per_mile": 10, "completed": 20, "partial": 10, "on_target": 25, "long": 20, "checkin": 5,
          "perfect_week": 100, "race": 200}


def _run_points(state: dict, r: dict, workouts: dict) -> dict:
    miles = r["distance_km"] * 0.621371
    items = [{"label": f"{miles:.1f} mi run", "pts": round(miles * POINTS["per_mile"])}]
    w = workouts.get(r.get("workout_id"))
    if w:
        if w["status"] == "completed":
            items.append({"label": "Planned run done", "pts": POINTS["completed"]})
        elif w["status"] == "partial":
            items.append({"label": "Planned run, partly done", "pts": POINTS["partial"]})
        if w["category"] == "quality" and r.get("hit"):
            items.append({"label": "Workout on target", "pts": POINTS["on_target"]})
        if w["category"] == "long" and w["status"] == "completed":
            items.append({"label": "Long run finished", "pts": POINTS["long"]})
    if r.get("rpe"):
        items.append({"label": "Checked in", "pts": POINTS["checkin"]})
    return {"run_id": r["id"], "date": r["date"], "points": sum(i["pts"] for i in items), "items": items}


def _level(total: int) -> dict:
    idx = max(i for i, (_, need, _) in enumerate(LEVELS) if total >= need)
    name, need, colour = LEVELS[idx]
    nxt = LEVELS[idx + 1] if idx + 1 < len(LEVELS) else None
    return {"index": idx + 1, "name": name, "colour": colour, "from": need,
            "next": {"index": idx + 2, "name": nxt[0], "at": nxt[1], "colour": nxt[2]} if nxt else None,
            "progress": 1.0 if not nxt else round((total - need) / (nxt[1] - need), 3)}


def points_view(state: dict, today: date) -> dict:
    """Points earned so far, the level they put you on, and where each point came from.
    Worked out from the runs every time, so edits and deletes stay consistent."""
    plan = state.get("plan") or {"workouts": [], "weeks": []}
    workouts = {w["id"]: w for w in plan.get("workouts", [])}
    runs = [_run_points(state, r, workouts) for r in sorted(state.get("runs", []), key=lambda r: (r["date"], r["id"]))]
    bonuses = []
    # a perfect week: every planned run (not the race) done or partly done, once the week has finished or is complete
    streak = best = 0
    for wk in plan.get("weeks", []):
        ws = [w for w in plan["workouts"] if w["week"] == wk["index"] and w["category"] != "race"]
        end = _d(wk["start"]) + timedelta(days=6)
        if not ws:
            continue
        perfect = all(w["status"] in ("completed", "partial") for w in ws)
        if perfect:
            bonuses.append({"date": min(end, today).isoformat(), "label": f"Perfect week {wk['index']}", "pts": POINTS["perfect_week"]})
            streak += 1
            best = max(best, streak)
        elif end < today:
            streak = 0
    for race in state.get("races", []):
        bonuses.append({"date": race.get("date", today.isoformat()), "label": "Race result", "pts": POINTS["race"]})
    total = sum(r["points"] for r in runs) + sum(b["pts"] for b in bonuses)
    week_start = (today - timedelta(days=today.weekday())).isoformat()
    this_week = sum(r["points"] for r in runs if r["date"] >= week_start) + sum(b["pts"] for b in bonuses if b["date"] >= week_start)
    history = sorted([{"date": r["date"], "label": "Run", "pts": r["points"], "run_id": r["run_id"]} for r in runs]
                     + [{**b, "run_id": None} for b in bonuses], key=lambda x: x["date"], reverse=True)
    return {"total": total, "level": _level(total), "this_week": this_week, "streak": streak, "best_streak": best,
            "runs": {str(r["run_id"]): r for r in runs}, "history": history[:30],
            "levels": [{"index": i + 1, "name": n, "at": need, "colour": c} for i, (n, need, c) in enumerate(LEVELS)],
            "rules": POINTS}

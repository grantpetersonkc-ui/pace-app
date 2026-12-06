"""Glue between the database and the pure training engine."""
from __future__ import annotations

from datetime import date, timedelta

from sqlmodel import Session, select

from engine import guardrails as G
from engine.models import GOAL_DISTANCE_M, Profile
from engine.pace_calculator import vdot_from_race
from engine.plan_generator import generate_plan, goal_paces
from engine.race_predictor import RACE_DISTANCES_M, predict
from engine.units import format_duration, format_pace, pace_to_display, to_display_distance
from engine.workout_library import load_library, steps_totals

from .models import AdaptationEvent, Plan, PlannedWorkout, PlanWeek, RunnerProfile

LIBRARY = load_library()
EFFORT_LABELS = {"jog": "Easy jog", "hill": "Strong uphill effort", "all-out": "Hard, even effort"}
ZONE_LABELS = {"E": "Easy", "M": "Marathon", "T": "Threshold", "I": "Interval", "R": "Repetition", "RP": "Race pace"}


class NotFound(Exception):
    pass


# ------------------------------------------------------------------ lookups

def get_profile(s: Session) -> RunnerProfile | None:
    return s.exec(select(RunnerProfile)).first()


def get_active_plan(s: Session) -> Plan | None:
    return s.exec(select(Plan).where(Plan.active == True).order_by(Plan.id.desc())).first()  # noqa: E712


def require_plan(s: Session) -> Plan:
    plan = get_active_plan(s)
    if plan is None:
        raise NotFound("no plan yet")
    return plan


# ------------------------------------------------------------------ plan creation

def engine_profile(p: RunnerProfile, vdot: float, start: date) -> Profile:
    return Profile(
        goal=p.goal, start_date=start, weekly_km=p.weekly_km, longest_run_km=p.longest_run_km,
        vdot=vdot, runs_per_week=p.runs_per_week, long_run_day=p.long_run_day,
        rest_days=frozenset(p.rest_days), experience=p.experience, race_date=p.race_date,
        plan_weeks=p.plan_weeks, vdot_confidence=p.vdot_confidence, units=p.units,
    )


def profile_vdot(p: RunnerProfile) -> float:
    if not p.reference_distance_m or not p.reference_time_s:
        raise ValueError("a race result or 5K estimate is needed")
    return vdot_from_race(p.reference_distance_m, p.reference_time_s)


def create_plan(s: Session, p: RunnerProfile, today: date, vdot: float | None = None,
                reason: str = "Plan created") -> Plan:
    vdot = vdot if vdot is not None else profile_vdot(p)
    plan_spec = generate_plan(engine_profile(p, vdot, today), LIBRARY)
    for old in s.exec(select(Plan).where(Plan.active == True)).all():  # noqa: E712
        old.active = False
        s.add(old)
    plan = Plan(goal=p.goal, race_date=plan_spec.race_date, start_date=plan_spec.start, current_vdot=vdot,
                vdot_history=[{"date": today.isoformat(), "vdot": round(vdot, 2), "reason": reason}])
    s.add(plan)
    s.flush()
    for wk in plan_spec.weeks:
        row = PlanWeek(plan_id=plan.id, index=wk.index, start_date=wk.start, phase=wk.phase,
                       target_km=wk.target_km, is_cutback=wk.is_cutback)
        s.add(row)
        s.flush()
        for w in wk.workouts:
            s.add(PlannedWorkout(plan_id=plan.id, week_id=row.id, date=w.date, original_date=w.date,
                                 template_id=w.template_id, category=w.category, title=w.title,
                                 steps=w.steps, distance_km=w.distance_km, seconds=w.seconds,
                                 hard_seconds=w.hard_seconds))
    s.add(AdaptationEvent(plan_id=plan.id, date=today, what="Plan created",
                          reason=f"{reason}. {len(plan_spec.weeks)} weeks starting {plan_spec.start:%b %-d}."))
    s.commit()
    s.refresh(plan)
    return plan


def update_vdot_from_race(s: Session, p: RunnerProfile, plan: Plan, distance_m: float, time_s: float,
                          today: date) -> tuple[float, float]:
    old = plan.current_vdot
    new = vdot_from_race(distance_m, time_s)
    p.reference_distance_m, p.reference_time_s, p.vdot_confidence = distance_m, time_s, "high"
    plan.current_vdot = new
    plan.vdot_history = plan.vdot_history + [
        {"date": today.isoformat(), "vdot": round(new, 2), "reason": "New race result"}]
    t_old = pace_to_display(goal_paces(old, plan.goal)["T"].mid, p.units)
    t_new = pace_to_display(goal_paces(new, plan.goal)["T"].mid, p.units)
    direction = "faster" if t_new < t_old else "slower"
    reason = (f"Paces updated from your {format_duration(time_s)} result: threshold "
              f"{format_pace(t_old)} → {format_pace(t_new)}/{p.units} ({direction}).")
    s.add(AdaptationEvent(plan_id=plan.id, date=today, what="New race result", reason=reason))
    s.add(p)
    s.add(plan)
    s.commit()
    return old, new


# ------------------------------------------------------------------ serialisation

def _dist(km: float, units: str) -> float:
    return round(to_display_distance(km, units), 2)


def serialize_paces(vdot: float, goal: str, units: str) -> list[dict]:
    paces = goal_paces(vdot, goal)
    out = []
    for z in ("E", "M", "T", "I", "R", "RP"):
        r = paces[z]
        out.append({"zone": z, "label": ZONE_LABELS[z],
                    "fast": format_pace(pace_to_display(r.fast, units)),
                    "slow": format_pace(pace_to_display(r.slow, units))})
    return out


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
        r = paces[t["zone"]]
        view["zone"] = t["zone"]
        view["target"] = ZONE_LABELS[t["zone"]]
        view["pace"] = {"fast": format_pace(pace_to_display(r.fast, units)),
                        "slow": format_pace(pace_to_display(r.slow, units))}
    else:
        view["target"] = EFFORT_LABELS[t["effort"]]
        view["effort"] = t["effort"]
    return view


def serialize_steps(steps: list, paces: dict, units: str) -> list[dict]:
    out = []
    for s in steps:
        if "repeat" in s:
            out.append({"repeat": s["repeat"], "steps": [_step_view(c, paces, units) for c in s["steps"]]})
        else:
            out.append(_step_view(s, paces, units))
    return out


def serialize_workout(w: PlannedWorkout, plan: Plan, units: str, detail: bool = False) -> dict:
    paces = goal_paces(plan.current_vdot, plan.goal)
    tot = steps_totals(w.steps, paces)  # re-estimated with current paces
    tmpl = LIBRARY.get(w.template_id)
    view = {
        "id": w.id, "date": w.date.isoformat(), "category": w.category, "template_id": w.template_id,
        "title": w.title, "distance": _dist(tot.distance_km, units), "seconds": round(tot.seconds),
        "duration": format_duration(tot.seconds), "status": w.status, "hard": w.category in ("quality", "long", "race"),
        "moved": w.date != w.original_date,
    }
    main = _main_pace(w.steps, paces, units, easy_type=w.category in ("easy", "recovery", "long"))
    if main:
        view["main_pace"] = main
    if detail:
        view["steps"] = serialize_steps(w.steps, paces, units)
        view["description"] = tmpl.description if tmpl else ""
    return view


def _main_pace(steps: list, paces: dict, units: str, easy_type: bool = False) -> dict | None:
    """Headline pace: easy/long runs show their main (easy) pace, not stride pace;
    quality sessions show their fastest work zone."""
    order = ["E", "M", "T", "RP", "I", "R"] if easy_type else ["R", "I", "RP", "T", "M", "E"]
    zones = set()
    for s in steps:
        for c in (s["steps"] if "repeat" in s else [s]):
            if c["kind"] == "work" and "zone" in c["target"]:
                zones.add(c["target"]["zone"])
    for z in order:
        if z in zones:
            r = paces[z]
            return {"zone": z, "label": ZONE_LABELS[z], "fast": format_pace(pace_to_display(r.fast, units)),
                    "slow": format_pace(pace_to_display(r.slow, units))}
    return None


def serialize_plan(s: Session, plan: Plan, units: str) -> dict:
    weeks = s.exec(select(PlanWeek).where(PlanWeek.plan_id == plan.id).order_by(PlanWeek.index)).all()
    workouts = s.exec(select(PlannedWorkout).where(PlannedWorkout.plan_id == plan.id)
                      .order_by(PlannedWorkout.date)).all()
    by_week: dict[int, list] = {}
    for w in workouts:
        by_week.setdefault(w.week_id, []).append(w)
    out_weeks = []
    for wk in weeks:
        ws = [serialize_workout(w, plan, units) for w in by_week.get(wk.id, [])]
        out_weeks.append({
            "id": wk.id, "index": wk.index, "start": wk.start_date.isoformat(), "phase": wk.phase,
            "is_cutback": wk.is_cutback,
            "distance": round(sum(w["distance"] for w in ws if w["category"] != "race"), 1),
            "workouts": ws,
        })
    return {
        "id": plan.id, "goal": plan.goal, "race_date": plan.race_date.isoformat() if plan.race_date else None,
        "start": plan.start_date.isoformat(), "vdot": round(plan.current_vdot, 1), "units": units,
        "paces": serialize_paces(plan.current_vdot, plan.goal, units), "weeks": out_weeks,
    }


def serialize_profile(p: RunnerProfile) -> dict:
    return {
        "units": p.units, "runs_per_week": p.runs_per_week, "rest_days": p.rest_days,
        "long_run_day": p.long_run_day, "experience": p.experience,
        "weekly": _dist(p.weekly_km, p.units), "longest_run": _dist(p.longest_run_km, p.units),
        "preferred_time": p.preferred_time, "goal": p.goal,
        "race_date": p.race_date.isoformat() if p.race_date else None, "plan_weeks": p.plan_weeks,
        "reference_distance_m": p.reference_distance_m, "reference_time_s": p.reference_time_s,
        "vdot_confidence": p.vdot_confidence,
    }


def predictions(plan: Plan, p: RunnerProfile) -> list[dict]:
    ref = (p.reference_distance_m, p.reference_time_s) if p.reference_distance_m and p.reference_time_s else None
    out = []
    for name in ("5k", "10k", "half", "marathon"):
        pr = predict(plan.current_vdot, RACE_DISTANCES_M[name], ref)
        out.append({"distance": name, "time": format_duration(pr.vdot_time_s),
                    "riegel": format_duration(pr.riegel_time_s) if pr.riegel_time_s else None,
                    "disagree": pr.disagree})
    return out


# ------------------------------------------------------------------ home / today

def today_view(s: Session, plan: Plan, p: RunnerProfile, today: date) -> dict:
    workouts = s.exec(select(PlannedWorkout).where(PlannedWorkout.plan_id == plan.id)
                      .order_by(PlannedWorkout.date)).all()
    todays = next((w for w in workouts if w.date == today), None)
    upcoming = next((w for w in workouts if w.date > today), None)
    week_start = today - timedelta(days=today.weekday())
    week = [w for w in workouts if week_start <= w.date <= week_start + timedelta(days=6)]
    week_row = s.exec(select(PlanWeek).where(PlanWeek.plan_id == plan.id, PlanWeek.start_date == week_start)).first()
    planned = sum(w.distance_km for w in week if w.category != "race")
    done = sum(w.distance_km for w in week if w.status in ("completed", "partial") and w.category != "race")
    return {
        "today": today.isoformat(),
        "workout": serialize_workout(todays, plan, p.units, detail=True) if todays else None,
        "next": serialize_workout(upcoming, plan, p.units) if upcoming else None,
        "week": {
            "index": week_row.index if week_row else None,
            "phase": week_row.phase if week_row else None,
            "is_cutback": week_row.is_cutback if week_row else False,
            "planned": _dist(planned, p.units), "done": _dist(done, p.units),
            "runs": [{"id": w.id, "date": w.date.isoformat(), "title": w.title, "category": w.category,
                      "status": w.status} for w in week],
        },
        "race": ({"date": plan.race_date.isoformat(), "days": (plan.race_date - today).days,
                  "goal": plan.goal} if plan.race_date else None),
        "plan_start": plan.start_date.isoformat(),
        "units": p.units,
    }


# ------------------------------------------------------------------ rescheduling

def move_workout(s: Session, plan: Plan, p: RunnerProfile, workout_id: int, new_date: date,
                 dry_run: bool) -> dict:
    w = s.get(PlannedWorkout, workout_id)
    if w is None or w.plan_id != plan.id:
        raise NotFound("workout not found")
    week = s.get(PlanWeek, w.week_id)
    if not week.start_date <= new_date <= week.start_date + timedelta(days=6):
        raise ValueError("Workouts can only move within their own week.")
    if w.category == "race":
        raise ValueError("The race can't be moved here; change the race date in Settings.")
    # neighbours: this week plus the adjoining days, so cross-week back-to-back is caught
    lo, hi = week.start_date - timedelta(days=1), week.start_date + timedelta(days=7)
    near = s.exec(select(PlannedWorkout).where(PlannedWorkout.plan_id == plan.id,
                                               PlannedWorkout.date >= lo, PlannedWorkout.date <= hi)).all()
    slots = [G.Slot(x.id, x.date, x.category in ("quality", "long", "race"), x.title) for x in near]
    warnings = G.validate_move(slots, w.id, new_date, frozenset(p.rest_days), week.start_date)
    if not dry_run and new_date != w.date:
        swap = next((x for x in near if x.date == new_date and x.id != w.id), None)
        if swap is not None:  # swap days instead of double-booking
            swap.date = w.date
            s.add(swap)
        w.date = new_date
        s.add(w)
        s.commit()
    return {"warnings": warnings, "moved": not dry_run}


def onboarding_defaults() -> dict:
    """The user's defaults from SPEC §5."""
    return {"runs_per_week": 4, "long_run_day": 5, "rest_days": [6], "preferred_time": "early-morning",
            "units": "mi", "goal_distances_m": GOAL_DISTANCE_M}

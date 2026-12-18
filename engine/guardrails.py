"""Anti-injury guardrails. Hard rules, enforced by the generator and checked here.

Rules (SPEC §4):
  * Weekly volume increase ≤ 10 % (and ≤ 3 mi absolute while under 20 mi/week).
    The reference is the most recent *full* week (not cutback / taper),
    or the runner's current weekly volume before the plan starts. Comparing to a
    cutback week would forbid ever returning to normal volume after one.
  * ≥ 80 % of weekly running time at easy intensity.
  * Max 2 quality sessions per week.
  * Never two hard days back to back (quality, long run and race are hard),
    including across week boundaries.
  * Long run ≤ 30 % of weekly volume for beginners; every long run ≤ 20 mi and
    ≤ 3 hours.
  * Paces progress at most once every 21 days, +0.5 VDOT at a time, only with evidence.
  * Re-entry after a 7+ day gap: 50–70 % volume, no quality.

Note: the SPEC also lists "7-day plans: one session per week capped by time/distance";
runs per week is capped at 6, so there are no 7-day plans and the rule is moot.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date, timedelta

from .models import Plan, Week
from .units import mi_to_km

MAX_WEEKLY_INCREASE = 0.10
ABS_INCREASE_CAP_KM = mi_to_km(3)
ABS_CAP_BELOW_KM = mi_to_km(20)
MIN_EASY_TIME_FRACTION = 0.80
MAX_QUALITY_PER_WEEK = 2
BEGINNER_LONG_RUN_FRACTION = 0.30
LONG_RUN_CAP_KM = mi_to_km(20)
LONG_RUN_CAP_S = 3 * 3600
VDOT_BUMP = 0.5
VDOT_MIN_DAYS_BETWEEN_BUMPS = 21
REENTRY_MAX_FRACTION = 0.70
EPS = 1e-6


@dataclass(frozen=True)
class Violation:
    rule: str
    week: int | None
    detail: str

    def __str__(self) -> str:  # pragma: no cover - debugging aid
        return f"[{self.rule}] week {self.week}: {self.detail}"


def allowed_volume(reference_km: float, max_increase: float = MAX_WEEKLY_INCREASE) -> float:
    """Maximum volume for a full week given the reference volume (max_increase can only be stricter)."""
    cap = reference_km * (1 + min(max_increase, MAX_WEEKLY_INCREASE))
    if reference_km < ABS_CAP_BELOW_KM:
        cap = min(cap, reference_km + ABS_INCREASE_CAP_KM)
    return cap


def reference_volume(previous_weeks: list[Week], baseline_km: float) -> float:
    for w in reversed(previous_weeks):
        if w.is_full:
            return w.actual_km
    return baseline_km


def check_volume_progression(plan: Plan) -> list[Violation]:
    out = []
    for i, wk in enumerate(plan.weeks):
        ref = reference_volume(plan.weeks[:i], plan.baseline_km)
        cap = allowed_volume(ref)
        if wk.actual_km > cap + EPS:
            out.append(Violation("weekly_increase", wk.index,
                                 f"{wk.actual_km:.2f} km > allowed {cap:.2f} km (ref {ref:.2f})"))
    return out


def easy_time_fraction(week: Week) -> float:
    total = sum(w.seconds for w in week.training_workouts)
    hard = sum(w.hard_seconds for w in week.training_workouts)
    return 1.0 if total <= 0 else 1 - hard / total


def check_easy_fraction(plan: Plan) -> list[Violation]:
    out = []
    for wk in plan.weeks:
        f = easy_time_fraction(wk)
        if f < MIN_EASY_TIME_FRACTION - EPS:
            out.append(Violation("easy_fraction", wk.index, f"only {f:.0%} easy"))
    return out


def check_quality_count(plan: Plan) -> list[Violation]:
    out = []
    for wk in plan.weeks:
        q = sum(1 for w in wk.workouts if w.category == "quality")
        if q > MAX_QUALITY_PER_WEEK:
            out.append(Violation("quality_count", wk.index, f"{q} quality sessions"))
        if wk.phase == "reentry" and q:
            out.append(Violation("reentry_quality", wk.index, "quality during re-entry"))
    return out


def check_back_to_back(plan: Plan) -> list[Violation]:
    out = []
    hard = sorted((w.date, wk.index) for wk in plan.weeks for w in wk.workouts if w.hard)
    for (d1, _), (d2, i2) in zip(hard, hard[1:]):
        if (d2 - d1).days <= 1:
            out.append(Violation("back_to_back", i2, f"hard days {d1} and {d2}"))
    return out


def check_one_per_day(plan: Plan) -> list[Violation]:
    seen: set[date] = set()
    out = []
    for wk in plan.weeks:
        for w in wk.workouts:
            if w.date in seen:
                out.append(Violation("one_per_day", wk.index, f"two workouts on {w.date}"))
            seen.add(w.date)
            if not wk.start <= w.date <= wk.end:
                out.append(Violation("date_in_week", wk.index, f"{w.date} outside week"))
    return out


def check_long_runs(plan: Plan) -> list[Violation]:
    out = []
    beginner = plan.profile.experience == "beginner"
    for wk in plan.weeks:
        vol = wk.actual_km
        for w in wk.workouts:
            if w.category != "long":
                continue
            if w.distance_km > LONG_RUN_CAP_KM + EPS:
                out.append(Violation("long_cap_distance", wk.index, f"{w.distance_km:.1f} km"))
            if w.seconds > LONG_RUN_CAP_S + EPS:
                out.append(Violation("long_cap_time", wk.index, f"{w.seconds / 60:.0f} min"))
            if beginner and w.distance_km > BEGINNER_LONG_RUN_FRACTION * vol + EPS:
                out.append(Violation("beginner_long_fraction", wk.index,
                                     f"{w.distance_km:.1f} of {vol:.1f} km"))
    return out


def check_rest_days(plan: Plan) -> list[Violation]:
    out = []
    for wk in plan.weeks:
        for w in wk.workouts:
            if w.category != "race" and w.date.weekday() in plan.profile.rest_days:
                out.append(Violation("rest_day", wk.index, f"workout on rest day {w.date}"))
        n = len(wk.training_workouts)
        if n > plan.profile.runs_per_week:
            out.append(Violation("runs_per_week", wk.index, f"{n} runs"))
    return out


def check_plan(plan: Plan) -> list[Violation]:
    return (check_volume_progression(plan) + check_easy_fraction(plan) + check_quality_count(plan)
            + check_back_to_back(plan) + check_one_per_day(plan) + check_long_runs(plan)
            + check_rest_days(plan))


# ------------------------------------------------------------ pace progression

def check_vdot_history(history: list[tuple[date, float]]) -> list[Violation]:
    """history: chronological (date, vdot). Increases must be ≤ +0.5 and ≥ 21 days apart."""
    out = []
    last_bump: date | None = None
    for (d0, v0), (d1, v1) in zip(history, history[1:]):
        if d1 < d0:
            out.append(Violation("vdot_order", None, f"{d1} before {d0}"))
        if v1 > v0 + EPS:
            if v1 - v0 > VDOT_BUMP + EPS:
                out.append(Violation("vdot_bump_size", None, f"+{v1 - v0:.2f} on {d1}"))
            if last_bump is not None and (d1 - last_bump).days < VDOT_MIN_DAYS_BETWEEN_BUMPS:
                out.append(Violation("vdot_bump_spacing", None, f"bumps {last_bump} and {d1}"))
            last_bump = d1
    return out


def can_bump_vdot(history: list[tuple[date, float]], today: date) -> bool:
    last_bump = None
    for (_, v0), (d1, v1) in zip(history, history[1:]):
        if v1 > v0 + EPS:
            last_bump = d1
    return last_bump is None or (today - last_bump) >= timedelta(days=VDOT_MIN_DAYS_BETWEEN_BUMPS)


# ------------------------------------------------------------ re-entry

def reentry_fractions(gap_days: int) -> list[float]:
    """Volume fractions (of the last full week) for the re-entry ramp after a gap.

    7–13 days: one week at 70 %. 14–27: 60 %, 70 %. 28+: 50 %, 60 %, 70 %.
    """
    if gap_days < 7:
        return []
    if gap_days < 14:
        return [0.70]
    if gap_days < 28:
        return [0.60, 0.70]
    return [0.50, 0.60, 0.70]


# ------------------------------------------------------------ rescheduling

@dataclass(frozen=True)
class Slot:
    id: int
    date: date
    hard: bool
    title: str


def validate_move(slots: list[Slot], workout_id: int, new_date: date,
                  rest_days: frozenset[int], week_start: date | None = None) -> list[str]:
    """Warnings for moving a workout to new_date (the move is still allowed)."""
    moving = next(s for s in slots if s.id == workout_id)
    others = [s for s in slots if s.id != workout_id]
    warnings = []
    if week_start is not None and not week_start <= new_date <= week_start + timedelta(days=6):
        warnings.append("That day is outside this workout's week.")
    if new_date.weekday() in rest_days:
        warnings.append(f"{new_date:%A} is one of your rest days.")
    same = [s for s in others if s.date == new_date]
    if same:
        warnings.append(f"You already have {same[0].title} on {new_date:%A}.")
    if moving.hard:
        for s in others:
            if s.hard and abs((s.date - new_date).days) == 1:
                warnings.append(f"Back-to-back hard days: {s.title} is on {s.date:%A}.")
    return warnings

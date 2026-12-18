"""Adaptation: match completed runs to the plan, score them, and decide pace changes.

Every decision carries a plain-English reason (template-based, no AI).
Wired into the app in Phase 3; the logic lives here so it is tested with the engine.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date, timedelta

from . import guardrails as G
from .pace_calculator import PaceRange, training_paces
from .units import format_pace, pace_to_display

MATCH_DAY_WINDOW = 1
MATCH_DISTANCE_TOLERANCE = 0.30
PACE_TOLERANCE_SLOW = 0.03   # up to 3 % slower than the slow end still counts as on target
STEP_HIT_FRACTION = 0.75     # ≥ 75 % of work steps on target = session hit
BUMP_STREAK = 3
BUMP_MAX_RPE = 8
HOLD_STREAK = 2
EASE_STREAK = 3
HARD_RPE = 9
FEELS = ("great", "ok", "rough", "pain")


# ------------------------------------------------------------------ matching

@dataclass(frozen=True)
class PlannedRef:
    id: int
    date: date
    distance_km: float


@dataclass(frozen=True)
class RunRef:
    id: str
    date: date
    distance_km: float


SAME_DAY_MIN_FRACTION = 0.4
SAME_DAY_MAX_FRACTION = 2.0


def match_runs(planned: list[PlannedRef], runs: list[RunRef]) -> dict[int, str]:
    """Planned workout id -> run id. A run on the scheduled day (±1) with distance
    within 30 % of plan counts; on the day itself, anything from 40 % to 200 % of it counts. Same-day and closer-distance matches win; each run
    and each planned workout is used at most once."""
    cands = []
    for p in planned:
        for r in runs:
            day_gap = abs((r.date - p.date).days)
            if day_gap > MATCH_DAY_WINDOW or p.distance_km <= 0:
                continue
            rel = abs(r.distance_km - p.distance_km) / p.distance_km
            # on the scheduled day a run counts from 40 % (partly done) up to double the plan;
            # a day either side, it has to be within 30 % so runs don't latch onto the wrong workout
            same_day = day_gap == 0 and SAME_DAY_MIN_FRACTION * p.distance_km <= r.distance_km <= SAME_DAY_MAX_FRACTION * p.distance_km
            if rel <= MATCH_DISTANCE_TOLERANCE or same_day:
                cands.append((day_gap, rel, p.id, r.id))
    cands.sort()
    out: dict[int, str] = {}
    used: set[str] = set()
    for _, _, pid, rid in cands:
        if pid in out or rid in used:
            continue
        out[pid] = rid
        used.add(rid)
    return out


# ------------------------------------------------------------------ scoring

@dataclass(frozen=True)
class Split:
    distance_m: float
    seconds: float

    @property
    def pace(self) -> float:  # sec/km
        return self.seconds / (self.distance_m / 1000.0)


@dataclass(frozen=True)
class Score:
    hit: bool
    compliance: float            # 0–1, share of work steps (or 1/0 for average pace) on target
    avg_pace: float | None       # sec/km
    avg_hr: float | None
    method: str                  # "splits" | "average"


def _on_target(pace: float, rng: PaceRange) -> bool:
    return pace <= rng.slow * (1 + PACE_TOLERANCE_SLOW)


def _flatten(steps: list) -> list[dict]:
    flat = []
    for s in steps:
        if "repeat" in s:
            for _ in range(s["repeat"]):
                flat.extend(s["steps"])
        else:
            flat.append(s)
    return flat


def score_run(steps: list, paces: dict[str, PaceRange], distance_km: float, seconds: float,
              splits: list[Split] | None = None, avg_hr: float | None = None) -> Score:
    """Score a completed run against its planned steps.

    With splits (one lap per planned step, as a structured Garmin workout records them),
    score each zone-targeted work step. Otherwise compare average pace with the
    distance-weighted target of the workout.
    """
    avg = seconds / distance_km if distance_km > 0 else None
    flat = _flatten(steps)
    if splits and len(splits) == len(flat):
        checks = []
        for step, sp in zip(flat, splits):
            zone = step["target"].get("zone")
            if step["kind"] == "work" and zone:
                checks.append(_on_target(sp.pace, paces[zone]))
        if checks:
            comp = sum(checks) / len(checks)
            return Score(comp >= STEP_HIT_FRACTION, comp, avg, avg_hr, "splits")
    # average-pace fallback: slowest acceptable average = distance-weighted slow ends
    total_km, allowed_s = 0.0, 0.0
    for step in flat:
        zone = step["target"].get("zone")
        rng = paces.get(zone) if zone else PaceRange(paces["E"].slow, paces["E"].slow * 1.08)
        if "distance_m" in step:
            km = step["distance_m"] / 1000.0
        else:
            km = step.get("duration_s", 0) / rng.mid
        total_km += km
        allowed_s += km * rng.slow
    if avg is None or total_km <= 0:
        return Score(False, 0.0, avg, avg_hr, "average")
    ok = avg <= (allowed_s / total_km) * (1 + PACE_TOLERANCE_SLOW)
    return Score(ok, 1.0 if ok else 0.0, avg, avg_hr, "average")


# ------------------------------------------------------------------ decisions

@dataclass(frozen=True)
class QualityResult:
    date: date
    hit: bool
    rpe: int | None
    feel: str | None


@dataclass(frozen=True)
class Decision:
    action: str          # "bump" | "hold" | "ease" | "none"
    new_vdot: float
    reason: str


def _fmt_delta(old_vdot: float, new_vdot: float, units: str, zone: str = "T") -> str:
    old = pace_to_display(training_paces(old_vdot)[zone].mid, units)
    new = pace_to_display(training_paces(new_vdot)[zone].mid, units)
    return f"{abs(old - new):.0f} s/{units}"


def evaluate_pace_change(results: list[QualityResult], vdot: float,
                         vdot_history: list[tuple[date, float]], today: date,
                         units: str = "mi") -> Decision:
    """Decide on a VDOT change from quality sessions since the last change (chronological).

    Bump (+0.5): the last 3 quality sessions hit or beat target, RPE ≤ 8, no pain,
                 and ≥ 21 days since the last bump.
    Hold:        missed targets twice in a row, or RPE ≥ 9 twice in a row.
    Ease (−0.5): three in a row of either.
    """
    def struggling(r: QualityResult) -> bool:
        return (not r.hit) or (r.rpe is not None and r.rpe >= HARD_RPE) or r.feel == "pain"

    streak = 0
    for r in reversed(results):
        if struggling(r):
            streak += 1
        else:
            break
    if streak >= EASE_STREAK:
        new = max(G.VDOT_BUMP, vdot - G.VDOT_BUMP)
        return Decision("ease", new,
                        f"Paces eased {_fmt_delta(vdot, new, units)}: your last {streak} quality sessions "
                        "missed target or felt very hard.")
    if streak >= HOLD_STREAK:
        return Decision("hold", vdot,
                        f"Paces held: your last {streak} quality sessions missed target or felt very hard.")
    last = results[-BUMP_STREAK:]
    if (len(last) == BUMP_STREAK and all(r.hit for r in last)
            and all(r.rpe is not None and r.rpe <= BUMP_MAX_RPE for r in last)
            and all(r.feel != "pain" for r in last)):
        if G.can_bump_vdot(vdot_history, today):
            new = vdot + G.VDOT_BUMP
            return Decision("bump", new,
                            f"Threshold pace sped up {_fmt_delta(vdot, new, units)}: you hit or beat target "
                            f"on your last {BUMP_STREAK} quality sessions.")
        return Decision("none", vdot,
                        "On track for faster paces, but paces only change once every 3 weeks.")
    return Decision("none", vdot, "")


def repeat_week_needed(planned_runs: int, missed_runs: int) -> bool:
    """Two or more missed workouts in a week → repeat that week's volume next week.
    Missed workouts are never stacked onto later days."""
    return planned_runs > 0 and missed_runs >= 2


def repeat_week_reason(missed_runs: int) -> str:
    return (f"Next week repeats this week's volume instead of increasing: "
            f"{missed_runs} runs were missed.")


# ------------------------------------------------------------------ modes

NOT_FEELING_DAYS = (3, 7)
NOT_FEELING_SCALE = 0.7
HOT_DAY_RANGE = (0.03, 0.08)


def not_feeling_window(today: date, days: int) -> tuple[date, date]:
    lo, hi = NOT_FEELING_DAYS
    if not lo <= days <= hi:
        raise ValueError(f"Not Feeling 100% lasts {lo}–{hi} days")
    return today, today + timedelta(days=days - 1)


def not_feeling_distance(km: float, min_km: float = 2.4) -> float:
    """Scaled-down easy distance for a workout inside the Not Feeling 100% window."""
    return max(min_km, km * NOT_FEELING_SCALE)


def hot_day_factor(slowdown_pct: float) -> float:
    lo, hi = HOT_DAY_RANGE
    if not lo <= slowdown_pct <= hi:
        raise ValueError("Hot Day slows paces by 3–8 %")
    return 1 + slowdown_pct


def hot_day_reason(slowdown_pct: float, paces: dict[str, PaceRange], units: str) -> str:
    t = pace_to_display(paces["T"].mid, units)
    return (f"Hot day: paces slowed {slowdown_pct:.0%} "
            f"(threshold {format_pace(t)} → {format_pace(t * (1 + slowdown_pct))}/{units}).")


def reentry_reason(gap_days: int) -> str:
    fr = G.reentry_fractions(gap_days)
    if not fr:
        return ""
    ramp = ", ".join(f"{f:.0%}" for f in fr)
    return (f"Easing back in after {gap_days} days off: {len(fr)} week(s) at {ramp} of your usual volume, "
            "easy runs only.")

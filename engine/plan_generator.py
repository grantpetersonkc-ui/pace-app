"""Training-plan generator: Base → Build → Peak → Taper, with guardrails built in.

Everything here is deterministic: the same Profile always gives the same Plan.
"""
from __future__ import annotations

import itertools
import math
from dataclasses import dataclass, replace
from datetime import date, timedelta

from . import guardrails as G
from .models import GOAL_DISTANCE_M, GOALS, EXPERIENCE, Plan, Profile, Week, Workout
from .pace_calculator import PaceRange, VDOT_MAX, VDOT_MIN, training_paces
from .race_predictor import predict_time_from_vdot
from .units import from_display_distance, mi_to_km, to_display_distance
from .workout_library import Template, Variant, fixed_totals, load_library, resolve_steps, steps_totals

MIN_WEEKS, MAX_WEEKS = 8, 20
MIN_RUN_KM = mi_to_km(1.5)
CUTBACK_FACTOR = 0.775          # 20–25 % less volume
LONG_STEP_KM = mi_to_km(2)      # long run grows at most 2 mi week to week
LONG_FIRST_STEP_KM = mi_to_km(1)
MAX_EXTRA_WU_KM = mi_to_km(1)   # quality warm-up/cool-down can each grow by up to 1 mi

# Goal-specific peak weekly volume (miles) by experience.
PEAK_MILES = {
    "5k": (20, 30, 40),
    "10k": (22, 32, 45),
    "half": (25, 35, 50),
    "marathon": (35, 45, 60),
}
LONG_CAP_MILES = {"5k": 10, "10k": 12, "half": 15, "marathon": 20, "maintenance": 12}
LONG_FRACTION = {"beginner": 0.30, "intermediate": 0.32, "advanced": 0.33}
TAPER_FRACTIONS = {  # fraction of peak volume, last entry = race week
    "5k": {1: [0.6]},
    "10k": {1: [0.6]},
    "half": {1: [0.6], 2: [0.7, 0.5]},
    "marathon": {2: [0.7, 0.45], 3: [0.75, 0.6, 0.4]},
}

# Quality-session rotations: phase -> goal -> template ids.
SINGLE_ROTATION = {
    "base": {"*": ["hills", "progression"]},
    "build": {
        "5k": ["cruise_intervals", "vo2_intervals", "tempo", "reps"],
        "10k": ["cruise_intervals", "vo2_intervals", "tempo", "reps"],
        "half": ["tempo", "cruise_intervals", "vo2_intervals"],
        "marathon": ["tempo", "race_pace", "cruise_intervals"],
        "maintenance": ["tempo", "progression", "vo2_intervals", "hills"],
    },
    "peak": {
        "5k": ["vo2_intervals", "race_pace", "cruise_intervals", "reps"],
        "10k": ["vo2_intervals", "cruise_intervals", "race_pace", "reps"],
        "half": ["race_pace", "cruise_intervals", "tempo"],
        "marathon": ["race_pace", "tempo", "race_pace", "cruise_intervals"],
    },
    "taper": {"*": ["race_pace"]},
}
THRESHOLD_ROTATION = ["cruise_intervals", "tempo"]
SECOND_ROTATION = {
    "5k": ["vo2_intervals", "reps", "race_pace"],
    "10k": ["vo2_intervals", "race_pace", "reps"],
    "half": ["vo2_intervals", "race_pace"],
    "marathon": ["race_pace"],
    "maintenance": ["vo2_intervals", "reps"],
}


# ------------------------------------------------------------------ age & injury history

INJURIES = ("shin", "knee", "achilles", "plantar", "hip", "stress_fracture", "back", "other")
INJURY_LABEL = {"shin": "shin splints", "knee": "knee pain", "achilles": "Achilles or calf trouble",
                "plantar": "plantar fasciitis", "hip": "hip or IT band trouble", "stress_fracture": "a stress fracture",
                "back": "back pain", "other": "a past injury"}
REENTRY_WEEKS = 2                 # injured now: this many easy-only weeks to start
REENTRY_VOLUME = 0.8              # ...starting from this share of current mileage


@dataclass(frozen=True)
class Care:
    """How the plan is softened for age and injury history. Every field can only make training gentler."""
    max_increase: float = G.MAX_WEEKLY_INCREASE
    cutback_every: int | None = None
    long_step_km: float = LONG_STEP_KM
    peak_factor: float = 1.0
    avoid: frozenset[str] = frozenset()
    easy_weeks: int = 0
    start_factor: float = 1.0
    notes: tuple[str, ...] = ()


def care_for(p: Profile) -> Care:
    inj = set(p.injuries) & set(INJURIES)
    age = p.age or 0
    notes: list[str] = []
    inc, every, step, peak, avoid = G.MAX_WEEKLY_INCREASE, None, LONG_STEP_KM, 1.0, set()
    if age >= 50 or inj:
        inc, step = 0.07, mi_to_km(1.5)
        why = ("of your age and injury history" if age >= 50 and inj
               else "you're 50+" if age >= 50 else "of your injury history")
        notes.append(f"Mileage grows at most 7% a week (not 10%) and long runs by 1.5 mi at a time, because {why}.")
    if age >= 50 or len(inj) >= 2:
        every = 3
        notes.append("A lighter recovery week every 3rd week instead of every 4th.")
    if age >= 60:
        peak *= 0.9
    if "stress_fracture" in inj:
        peak *= 0.9
    if peak < 1.0:
        notes.append("Your top weekly mileage is capped 10% lower to protect your bones and joints.")
    if inj & {"achilles", "plantar"}:
        avoid.add("hills")
        notes.append("No hill repeats (they load the calf, Achilles and foot); progression runs instead.")
    if inj & {"shin", "stress_fracture"}:
        avoid.add("reps")
        notes.append("No short, very fast reps (hard on shins); cruise intervals instead.")
    easy_weeks, start = 0, 1.0
    if p.injured_now:
        easy_weeks, start = REENTRY_WEEKS, REENTRY_VOLUME
        notes.append(f"You said you're sore or injured now: the first {REENTRY_WEEKS} weeks are easy runs only at "
                     f"{round(REENTRY_VOLUME * 100)}% of your current mileage before the plan builds. "
                     "If it hurts to run, get it checked first.")
    return Care(inc, every, step, peak, frozenset(avoid), easy_weeks, start, tuple(notes))


SUBSTITUTE = {"hills": "progression", "reps": "cruise_intervals"}

# ------------------------------------------------------------------ helpers

def goal_paces(vdot: float, goal: str) -> dict[str, PaceRange]:
    """Training paces plus RP (goal race pace, ±1.5 %)."""
    paces = training_paces(vdot)
    dist = GOAL_DISTANCE_M.get(goal, 10000.0)
    rp = predict_time_from_vdot(vdot, dist) / (dist / 1000.0)
    paces["RP"] = PaceRange(rp * 0.985, rp * 1.015)
    return paces


def validate_profile(p: Profile) -> None:
    if p.goal not in GOALS:
        raise ValueError(f"goal must be one of {GOALS}")
    if p.experience not in EXPERIENCE:
        raise ValueError(f"experience must be one of {EXPERIENCE}")
    if not 2 <= p.runs_per_week <= 6:
        raise ValueError("runs per week must be 2–6")
    if not 0 <= p.long_run_day <= 6:
        raise ValueError("long-run day must be 0 (Mon) – 6 (Sun)")
    if p.long_run_day in p.rest_days:
        raise ValueError("long-run day can't be a rest day")
    if any(not 0 <= d <= 6 for d in p.rest_days):
        raise ValueError("rest days must be 0–6")
    if 7 - len(p.rest_days) < p.runs_per_week:
        raise ValueError("not enough non-rest days for that many runs")
    if p.weekly_km < p.runs_per_week * MIN_RUN_KM:
        raise ValueError(f"current weekly volume is too low for {p.runs_per_week} runs a week")
    if p.weekly_km > mi_to_km(120):
        raise ValueError("current weekly volume looks too high")
    if p.longest_run_km < 0:
        raise ValueError("longest run can't be negative")
    if not VDOT_MIN <= p.vdot <= VDOT_MAX:
        raise ValueError("fitness (VDOT) out of range; check the race result")
    if p.units not in ("mi", "km"):
        raise ValueError("units must be mi or km")
    if p.race_date is not None and p.goal == "maintenance":
        raise ValueError("maintenance plans have no race date")
    if p.race_date is None and p.plan_weeks is None:
        raise ValueError("give a race date or a plan length")
    if p.plan_weeks is not None and p.race_date is None and not MIN_WEEKS <= p.plan_weeks <= MAX_WEEKS:
        raise ValueError(f"plan length must be {MIN_WEEKS}–{MAX_WEEKS} weeks")


def next_monday(d: date) -> date:
    return d + timedelta(days=(7 - d.weekday()) % 7)


def plan_window(p: Profile) -> tuple[date, int, date | None]:
    """(first Monday, number of weeks, race date)."""
    start = next_monday(p.start_date)
    if p.race_date is not None:
        if p.race_date < start:
            raise ValueError("race date is before the plan would start")
        race_monday = p.race_date - timedelta(days=p.race_date.weekday())
        n = (race_monday - start).days // 7 + 1
        if n > MAX_WEEKS:
            start = race_monday - timedelta(weeks=MAX_WEEKS - 1)
            n = MAX_WEEKS
        if n < MIN_WEEKS:
            raise ValueError(f"race is only {n} weeks away; plans need at least {MIN_WEEKS} weeks")
        return start, n, p.race_date
    n = p.plan_weeks
    race = None
    if p.goal != "maintenance":
        race = start + timedelta(weeks=n - 1, days=p.long_run_day)
    return start, n, race


def taper_weeks(goal: str, n: int) -> int:
    if goal == "maintenance":
        return 0
    if goal in ("5k", "10k"):
        return 1
    if goal == "half":
        return 2 if n >= 12 else 1
    return 3 if n >= 16 else 2


def phase_list(goal: str, n: int) -> list[str]:
    if goal == "maintenance":
        return ["maintain"] * n
    t = taper_weeks(goal, n)
    r = n - t
    base = max(1, round(r * 0.4))
    peak = max(1, round(r * 0.25))
    build = r - base - peak
    if build < 1:
        base -= 1
        build += 1
    return ["base"] * base + ["build"] * build + ["peak"] * peak + ["taper"] * t


def cutback_weeks(phases: list[str], experience: str, every: int | None = None) -> set[int]:
    """1-based week indices that are cutback weeks."""
    k = every or (3 if experience == "beginner" else 4)
    out = set()
    for i in range(k, len(phases) + 1, k):
        ph = phases[i - 1]
        nxt = phases[i] if i < len(phases) else "end"
        if ph in ("base", "build", "peak", "maintain") and nxt not in ("taper", "end"):
            out.add(i)
    return out


def peak_target_km(p: Profile) -> float:
    if p.goal == "maintenance":
        return p.weekly_km
    idx = EXPERIENCE.index(p.experience)
    return max(p.weekly_km, mi_to_km(PEAK_MILES[p.goal][idx]))


def _cyc_gap(a: int, b: int) -> int:
    d = abs(a - b) % 7
    return min(d, 7 - d)


def choose_layout(available: list[int], anchor: int | None, n_runs: int, n_quality: int,
                  cyclic: bool = True, blocked: frozenset[int] = frozenset()) -> tuple[list[int], list[int]]:
    """Pick run days and quality days. anchor (long run / race) is always a run day.

    Hard days (anchor + quality) are never adjacent (cyclically across weeks when
    cyclic=True) and never on a blocked day (a neighbour in the next/previous week
    is hard). Reduces n_quality until a layout exists. Deterministic.
    """
    avail = sorted(set(available))
    for q in range(n_quality, -1, -1):
        best = None
        others = [d for d in avail if d != anchor]
        need = n_runs - (1 if anchor is not None else 0)
        for combo in itertools.combinations(others, need):
            days = sorted(combo + ((anchor,) if anchor is not None else ()))
            for qd in itertools.combinations([d for d in combo if d not in blocked], q):
                hard = sorted(qd + ((anchor,) if anchor is not None else ()))
                ok = True
                for a, b in itertools.combinations(hard, 2):
                    gap = _cyc_gap(a, b) if cyclic else abs(a - b)
                    if gap <= 1:
                        ok = False
                        break
                if not ok:
                    continue
                # score: spread hard days, spread runs, prefer midweek quality
                min_hard_gap = min((_cyc_gap(a, b) for a, b in itertools.combinations(hard, 2)), default=7)
                run_gaps = [(b - a) % 7 or 7 for a, b in zip(days, days[1:] + days[:1])] if len(days) > 1 else [7]
                midweek = sum(1 for d in qd if d in (1, 2, 3))
                score = (min_hard_gap, -max(run_gaps), -sum(g * g for g in run_gaps), midweek, [-d for d in qd], [-d for d in days])
                if best is None or score > best[0]:
                    best = (score, days, sorted(qd))
        if best is not None:
            return best[1], best[2]
    raise ValueError("no valid run layout")  # pragma: no cover - q=0 always works


def _round_down(km: float, units: str, step: float = 0.5) -> float:
    disp = to_display_distance(km, units)
    return from_display_distance(math.floor(disp / step + 1e-9) * step, units)


# ------------------------------------------------------------------ generator

class _Builder:
    def __init__(self, p: Profile, library: dict[str, Template]):
        self.p = p
        self.lib = library
        self.paces = goal_paces(p.vdot, p.goal)
        self.avail = [d for d in range(7) if d not in p.rest_days]
        self.care = care_for(p)
        self.has_long = not (p.experience == "beginner" and p.runs_per_week == 2)
        self.allowed: dict[int, float] = {}

    # -- workout construction
    def make(self, day: date, tid: str, variant: Variant, target_km: float | None, title=None) -> Workout:
        t = self.lib[tid]
        steps = resolve_steps(variant.steps, target_km, self.paces, min_fill_km=MIN_RUN_KM)
        tot = steps_totals(steps, self.paces)
        return Workout(day, tid, t.category, title or variant.title, steps,
                       tot.distance_km, tot.seconds, tot.hard_seconds)

    def easy(self, day: date, km: float, strides: bool = False, recovery: bool = False) -> Workout:
        if recovery:
            return self.make(day, "recovery", self.lib["recovery"].variants[0], km)
        v = self.lib["easy"].variants[1 if strides else 0]
        return self.make(day, "easy", v, km)

    def pick_variant(self, tid: str, budget_km: float, hard_budget_s: float, progress: float) -> Variant | None:
        variants = self.lib[tid].variants_for(self.p.goal)
        if not variants:
            return None
        target_idx = round(progress * (len(variants) - 1))
        fitting = []
        for i, v in enumerate(variants):
            tot = steps_totals(v.steps, self.paces)
            if tot.distance_km <= budget_km + 1e-9 and tot.hard_seconds <= hard_budget_s + 1e-9:
                fitting.append((i, v))
        if not fitting:
            return None
        under = [iv for iv in fitting if iv[0] <= target_idx]
        return (under[-1] if under else fitting[0])[1]

    def long_cap(self) -> float:
        cap = min(mi_to_km(LONG_CAP_MILES[self.p.goal]), G.LONG_RUN_CAP_KM)
        # 3 hours at mid-easy pace
        cap = min(cap, G.LONG_RUN_CAP_S / self.paces["E"].mid)
        return cap - 0.01  # margin for metre rounding of step distances

    # -- one week
    def build_week(self, idx: int, start: date, phase: str, target: float, cutback: bool,
                   allowed: float, prev_long: float | None, progress: float, rotation_i: int,
                   race_date: date | None, time_trial: bool,
                   blocked: frozenset[int] = frozenset()) -> Week:
        p = self.p
        wk = Week(idx, start, phase, target, cutback)
        race_week = race_date is not None and start <= race_date <= wk.end
        runs = p.runs_per_week

        # how many quality sessions
        if phase == "reentry" or idx <= self.care.easy_weeks:
            q = 0
        elif phase == "taper":
            q = 1 if runs >= 3 else 0
        elif phase == "base":
            q = 1 if (runs >= 3 and not (p.experience == "beginner" and idx <= 2)) else 0
        else:
            q = 2 if runs >= 5 else 1
            if runs == 2 and not self.has_long:
                q = 1
        if cutback:
            q = min(q, 1)
        if time_trial:
            q = 1

        anchor = p.long_run_day if self.has_long else None
        if anchor is not None and anchor in blocked:
            # e.g. long run on Sunday and race on Monday: move the long run earlier
            anchor = next((d for d in range(anchor - 1, -1, -1) if d in self.avail and d not in blocked), None)
        if race_week:
            anchor = race_date.weekday()
        avail = list(self.avail)
        if race_week and anchor not in avail:
            avail.append(anchor)
        if race_week:
            # nothing after race day in race week
            avail = [d for d in avail if d <= anchor]
        n_runs = min(runs + (1 if race_week and race_date.weekday() in p.rest_days else 0), len(avail))
        run_days, q_days = choose_layout(avail, anchor, n_runs, q, cyclic=not race_week, blocked=blocked)
        day = lambda d: start + timedelta(days=d)  # noqa: E731

        # long run distance
        long_km = 0.0
        long_w = None
        if anchor is not None and not race_week:
            frac = LONG_FRACTION[p.experience]
            if runs == 2 and p.experience != "beginner":
                frac = 0.5
            long_km = min(target * frac, self.long_cap())
            step_cap = (prev_long + self.care.long_step_km) if prev_long is not None else \
                max(p.longest_run_km + LONG_FIRST_STEP_KM, MIN_RUN_KM * 2)
            if not cutback and phase != "taper":
                long_km = min(long_km, step_cap)
            long_km = max(MIN_RUN_KM, _round_down(long_km, p.units))

        # hard-time budget for the week (≥80 % easy by time)
        est_total_s = target * self.paces["E"].mid
        hard_budget = (1 - G.MIN_EASY_TIME_FRACTION) * est_total_s * 0.95

        # marathon-pace finish on alternate long runs in build/peak
        if anchor is not None and not race_week:
            use_mp = (p.goal == "marathon" and phase in ("build", "peak") and not cutback
                      and rotation_i % 2 == 1)
            if use_mp:
                mp_variants = [v for v in self.lib["long_mp"].variants
                               if steps_totals([s for s in v.steps if not s.get("fill")], self.paces).distance_km
                               <= long_km / 3]
                mp_variants = [v for v in mp_variants
                               if fixed_totals(v.steps, self.paces).hard_seconds <= hard_budget * 0.5]
                if mp_variants:
                    long_w = self.make(day(anchor), "long_mp", mp_variants[-1], long_km)
            if long_w is None:
                long_w = self.make(day(anchor), "long", self.lib["long"].variants[0], long_km)
            hard_budget -= long_w.hard_seconds

        n_easy = len(run_days) - len(q_days) - (1 if anchor is not None else 0)
        remaining = target - (long_w.distance_km if long_w else 0.0)
        strides_cost_s = 6 * 20.0
        n_strides = 0 if phase == "reentry" else (min(2, n_easy) if n_easy >= 3 else min(1, n_easy))
        hard_budget -= n_strides * strides_cost_s

        # quality sessions
        quality: list[Workout] = []
        if q_days:
            per_budget = remaining / max(1, len(run_days) - (1 if anchor is not None else 0)) * 1.4
            per_budget = min(per_budget, remaining - n_easy * MIN_RUN_KM)
            per_hard = max(0.0, hard_budget) / len(q_days)
            tids = self.quality_ids(phase, len(q_days), rotation_i, time_trial)
            for d, tid in zip(q_days, tids):
                v = self.pick_variant(tid, per_budget, per_hard, progress)
                if v is None and tid != "time_trial":
                    # try the other threshold/aerobic options before giving up
                    for alt in ("tempo", "hills", "progression"):
                        v = self.pick_variant(alt, per_budget, per_hard, 0.0)
                        if v is not None:
                            tid = alt
                            break
                if v is None:
                    n_easy += 1  # this slot becomes an easy day
                    quality.append(None)
                    continue
                w = self.make(day(d), tid, v, None)
                extra = min(per_budget - w.distance_km, 2 * MAX_EXTRA_WU_KM)
                if long_w is not None:  # a quality day shouldn't outgrow the long run
                    extra = min(extra, long_w.distance_km - w.distance_km)
                if extra >= 0.4:
                    w = self.make(day(d), tid, replace(v, steps=_extend_wu_cd(v.steps, extra)), None,
                                  title=v.title)
                quality.append(w)
        q_pairs = list(zip(q_days, quality))
        easy_days = [d for d in run_days if d != anchor and d not in q_days] + \
                    [d for d, w in q_pairs if w is None]
        easy_days.sort()
        quality = [w for w in quality if w is not None]

        # race-week race workout
        race_w = None
        if race_week:
            dist_km = GOAL_DISTANCE_M[p.goal] / 1000.0
            race_w = self.make(day(anchor), "race", self.lib["race"].variants[0], dist_km,
                               title=f"Race: {_goal_label(p.goal)}")

        # easy runs share what is left
        easy_total = target - (long_w.distance_km if long_w else 0.0) - sum(w.distance_km for w in quality)
        easy_ws: list[Workout] = []
        if easy_days:
            hard_dates = {d for d in q_days if any(w.date == day(d) for w in quality)}
            if anchor is not None:
                hard_dates.add(anchor)
            # recovery day: day after a hard day, when there are 2+ easy runs and 5+ runs/week
            rec_day = None
            if runs >= 5 and len(easy_days) >= 2:
                for d in easy_days:
                    if (d - 1) % 7 in hard_dates:
                        rec_day = d
                        break
            weights = {d: (0.75 if d == rec_day else 1.0) for d in easy_days}
            if race_week:
                # shrink the run the day before the race
                for d in easy_days:
                    if d == anchor - 1:
                        weights[d] = 0.5
            wsum = sum(weights.values())
            stride_days = [d for d in easy_days if d != rec_day and not (race_week and d >= anchor - 1)][:n_strides]
            # no easy run longer than ~3/4 of the long run (or 1.25× an average run)
            cap = max(1.25 * target / runs, 0.75 * long_w.distance_km if long_w else 0.0, MIN_RUN_KM)
            for d in easy_days:
                share = easy_total * weights[d] / wsum
                km = max(MIN_RUN_KM, _round_down(min(share, cap * weights[d]), p.units))
                easy_ws.append(self.easy(day(d), km, strides=d in stride_days, recovery=d == rec_day))

        wk.workouts = sorted([w for w in [long_w, race_w] if w] + quality + easy_ws, key=lambda w: w.date)
        self.fit(wk, allowed)
        return wk

    def quality_ids(self, phase: str, n: int, rot: int, time_trial: bool) -> list[str]:
        if time_trial:
            return ["time_trial"]
        goal = self.p.goal
        swap = lambda t: SUBSTITUTE[t] if t in self.care.avoid else t  # noqa: E731
        if n == 1:
            table = SINGLE_ROTATION.get(phase if phase != "maintain" else "build", {})
            ids = table.get(goal) or table.get("*") or SINGLE_ROTATION["build"]["maintenance"]
            return [swap(ids[rot % len(ids)])]
        first = THRESHOLD_ROTATION[rot % len(THRESHOLD_ROTATION)]
        second_list = SECOND_ROTATION[goal]
        second = swap(second_list[rot % len(second_list)])
        if second == first:
            second = "tempo" if first != "tempo" else "progression"
        return [swap(first), second]

    def fit(self, wk: Week, allowed: float) -> None:
        """Trim the week until it satisfies volume and intensity guardrails."""
        unit_step = from_display_distance(0.5, self.p.units)
        for _ in range(200):
            over_volume = wk.actual_km > allowed + 1e-9
            low_easy = G.easy_time_fraction(wk) < G.MIN_EASY_TIME_FRACTION
            beginner_long = False
            if self.p.experience == "beginner":
                for w in wk.workouts:
                    if w.category == "long" and w.distance_km > G.BEGINNER_LONG_RUN_FRACTION * wk.actual_km + 1e-9:
                        beginner_long = True
            if not (over_volume or low_easy or beginner_long):
                return
            if low_easy:
                # less intensity: smaller quality sessions, then a plain long run, then no strides
                if self._downgrade_quality(wk) or self._plain_long(wk) or self._drop_strides(wk):
                    continue
                break
            if beginner_long:
                if self._shrink(wk, "long", unit_step):
                    continue
                # volume too low for a true long run: make it an easy run this week
                for i, w in enumerate(wk.workouts):
                    if w.category == "long":
                        wk.workouts[i] = self.easy(w.date, w.distance_km)
                continue
            # over volume: take distance from the longest easy run, then the long run
            if (self._shrink(wk, ("easy", "recovery"), unit_step) or self._shrink(wk, "long", unit_step)
                    or self._downgrade_quality(wk) or self._drop_strides(wk)):
                continue
            break
        # last resort: drop to bare minimum runs (should not happen with validated profiles)
        if wk.actual_km > allowed + 1e-9 or G.easy_time_fraction(wk) < G.MIN_EASY_TIME_FRACTION:
            raise ValueError(f"could not fit week {wk.index} within guardrails")

    def _shrink(self, wk: Week, cats, step: float) -> bool:
        cats = (cats,) if isinstance(cats, str) else cats
        cands = [w for w in wk.workouts if w.category in cats and w.distance_km - step >= MIN_RUN_KM - 0.005]
        for w in sorted(cands, key=lambda x: (x.distance_km, x.date), reverse=True):
            new = self._rebuild(w, w.distance_km - step)
            if new.distance_km < w.distance_km - 1e-6:  # fixed parts (e.g. strides) may not shrink
                wk.workouts[wk.workouts.index(w)] = new
                return True
        return False

    def _plain_long(self, wk: Week) -> bool:
        for i, w in enumerate(wk.workouts):
            if w.template_id == "long_mp":
                wk.workouts[i] = self.make(w.date, "long", self.lib["long"].variants[0], w.distance_km)
                return True
        return False

    def _drop_strides(self, wk: Week) -> bool:
        for i, w in enumerate(wk.workouts):
            if w.template_id == "easy" and w.title != self.lib["easy"].variants[0].title:
                km = max(MIN_RUN_KM, _round_down(w.distance_km, self.p.units))
                wk.workouts[i] = self.easy(w.date, km)
                return True
        return False

    def _rebuild(self, w: Workout, km: float) -> Workout:
        """Same template and variant (matched by title), new target distance."""
        t = self.lib[w.template_id]
        variant = next((v for v in t.variants if v.title == w.title), t.variants[0])
        return self.make(w.date, w.template_id, variant, km, title=w.title)

    def _downgrade_quality(self, wk: Week) -> bool:
        qs = [w for w in wk.workouts if w.category == "quality"]
        if not qs:
            return False
        w = max(qs, key=lambda x: (x.hard_seconds, x.date))
        t = self.lib[w.template_id]
        vs = t.variants_for(self.p.goal)
        idx = next((i for i, v in enumerate(vs) if v.title == w.title), 0)
        i = wk.workouts.index(w)
        if idx > 0:
            wk.workouts[i] = self.make(w.date, w.template_id, vs[idx - 1], None)
        else:
            km = max(MIN_RUN_KM, _round_down(w.distance_km, self.p.units))
            wk.workouts[i] = self.easy(w.date, km)
        return True


def _extend_wu_cd(steps: list, extra_km: float) -> list:
    """Lengthen warm-up and cool-down by extra_km in total (in 100 m units)."""
    out = [dict(s) for s in steps]
    ends = [s for s in (out[0], out[-1]) if s.get("kind") in ("warmup", "cooldown") and "distance_m" in s]
    if not ends:
        return steps
    add = int(extra_km * 1000 / len(ends) / 100) * 100
    for s in ends:
        s["distance_m"] = s["distance_m"] + add
    return out


def _goal_label(goal: str) -> str:
    return {"5k": "5K", "10k": "10K", "half": "Half marathon", "marathon": "Marathon"}.get(goal, goal)


def generate_plan(p: Profile, library: dict[str, Template] | None = None) -> Plan:
    validate_profile(p)
    lib = library or load_library()
    start, n, race_date = plan_window(p)
    phases = phase_list(p.goal, n)
    b = _Builder(p, lib)
    care = b.care
    cutbacks = cutback_weeks(phases, p.experience, care.cutback_every)
    peak = max(p.weekly_km, peak_target_km(p) * care.peak_factor) if p.goal != "maintenance" else peak_target_km(p)
    weeks: list[Week] = []
    prev_long: float | None = None
    rotation = 0
    taper_total = phases.count("taper")
    non_taper = n - taper_total
    for i in range(1, n + 1):
        ph = phases[i - 1]
        wk_start = start + timedelta(weeks=i - 1)
        ref = G.reference_volume(weeks, p.weekly_km)
        allowed = G.allowed_volume(ref, care.max_increase)
        cut = i in cutbacks
        if ph == "taper":
            peak_actual = max((w.actual_km for w in weeks if w.is_full), default=p.weekly_km)
            k = i - non_taper  # 1-based within taper
            fr = TAPER_FRACTIONS[p.goal][taper_total][k - 1]
            target = peak_actual * fr
        elif cut:
            target = ref * CUTBACK_FACTOR
        elif i == 1:
            target = min(p.weekly_km * care.start_factor, allowed)
        elif i <= care.easy_weeks:
            target = min(p.weekly_km * care.start_factor, allowed)
        else:
            desired = p.weekly_km if p.goal == "maintenance" else max(peak, ref)
            target = min(allowed, desired)
        progress = min(1.0, (i - 1) / max(1, non_taper - 1))
        tt = (i == 1 and p.vdot_confidence == "low")
        blocked: set[int] = set()
        if race_date is not None and race_date.weekday() == 0 and race_date == wk_start + timedelta(days=7):
            blocked.add(6)  # race next Monday: no hard day this Sunday
        if weeks and any(w.hard and w.date == wk_start - timedelta(days=1) for w in weeks[-1].workouts):
            blocked.add(0)  # hard day last Sunday: no hard day this Monday
        wk = b.build_week(i, wk_start, ph, target, cut, allowed, prev_long, progress, rotation,
                          race_date, tt, frozenset(blocked))
        b.allowed[i] = allowed
        weeks.append(wk)
        if not cut and ph not in ("taper",):
            rotation += 1
        lw = [w.distance_km for w in wk.workouts if w.category == "long"]
        if lw and wk.is_full:
            prev_long = lw[0]
    plan = Plan(p, start, weeks, race_date, p.vdot, p.weekly_km)
    _fix_cross_week_hard(plan, b)
    return plan


def _fix_cross_week_hard(plan: Plan, b: _Builder) -> None:
    """Safety net: if two hard days end up adjacent (e.g. across the race week boundary),
    turn the quality one into an easy run."""
    for _ in range(50):
        hard = sorted(((w.date, wk, w) for wk in plan.weeks for w in wk.workouts if w.hard),
                      key=lambda x: x[0])
        changed = False
        for (d1, wk1, w1), (d2, wk2, w2) in zip(hard, hard[1:]):
            if (d2 - d1).days <= 1:
                if "quality" in (w1.category, w2.category):
                    wk, w = (wk2, w2) if w2.category == "quality" else (wk1, w1)
                    km = max(MIN_RUN_KM, _round_down(w.distance_km, plan.profile.units))
                else:
                    # a long run right before (or after) race day: make it a short easy run
                    wk, w = (wk1, w1) if w1.category == "long" else (wk2, w2)
                    km = max(MIN_RUN_KM, _round_down(w.distance_km * 0.5, plan.profile.units))
                wk.workouts[wk.workouts.index(w)] = b.easy(w.date, km)
                b.fit(wk, b.allowed[wk.index])
                changed = True
                break
        if not changed:
            return



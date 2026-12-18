"""Age and injury history make the plan gentler, never harder, and every plan still passes the guardrails."""
from dataclasses import replace
from datetime import date

import pytest

from engine import guardrails as G
from engine.models import Profile
from engine.plan_generator import INJURIES, care_for, generate_plan
from engine.units import mi_to_km

BASE = Profile(goal="half", start_date=date(2026, 12, 7), weekly_km=mi_to_km(20), longest_run_km=mi_to_km(6),
               vdot=42, runs_per_week=5, long_run_day=5, rest_days=frozenset({6}),
               experience="intermediate", race_date=date(2027, 3, 28))


def increases(plan):
    out, ref = [], plan.baseline_km
    for wk in plan.weeks:
        if wk.is_full and not wk.is_cutback and wk.phase != "taper":
            out.append(wk.actual_km / ref - 1)
        if wk.is_full:
            ref = wk.actual_km
    return out


def templates(plan):
    return {w.template_id for wk in plan.weeks for w in wk.workouts}


def test_no_history_changes_nothing():
    assert care_for(BASE).notes == ()
    a, b = generate_plan(BASE), generate_plan(replace(BASE, age=30))
    assert [w.actual_km for w in a.weeks] == [w.actual_km for w in b.weeks]


@pytest.mark.parametrize("change", [{"age": 55}, {"injuries": frozenset({"knee"})}])
def test_gentler_ramp(change):
    plain, gentle = generate_plan(BASE), generate_plan(replace(BASE, **change))
    assert max(increases(gentle)) <= 0.07 + 1e-6
    assert max(increases(plain)) > 0.07
    assert sum(w.actual_km for w in gentle.weeks) < sum(w.actual_km for w in plain.weeks)


def test_more_recovery_weeks_at_50_or_with_two_injuries():
    for p in (replace(BASE, age=52), replace(BASE, injuries=frozenset({"knee", "hip"}))):
        cut = [w.index for w in generate_plan(p).weeks if w.is_cutback]
        assert cut[:2] == [3, 6]


def test_achilles_or_plantar_drops_hills():
    assert "hills" in templates(generate_plan(BASE))
    for inj in ("achilles", "plantar"):
        assert "hills" not in templates(generate_plan(replace(BASE, injuries=frozenset({inj}))))


def test_shins_drop_short_reps():
    p = replace(BASE, goal="5k", race_date=date(2027, 3, 7), injuries=frozenset({"shin"}))
    assert "reps" in templates(generate_plan(replace(p, injuries=frozenset())))
    assert "reps" not in templates(generate_plan(p))


def test_lower_peak_at_60_and_after_stress_fracture():
    # a runner already near the peak, so the cap (not the ramp) decides how high the plan goes
    high = replace(BASE, weekly_km=mi_to_km(32), longest_run_km=mi_to_km(10))
    peak = lambda p: max(w.actual_km for w in generate_plan(p).weeks)  # noqa: E731
    assert peak(replace(high, age=64)) < peak(replace(high, age=55))
    assert peak(replace(high, injuries=frozenset({"stress_fracture"}))) < peak(replace(high, injuries=frozenset({"knee"})))


def test_injured_now_starts_easy_and_lower():
    plan = generate_plan(replace(BASE, injured_now=True))
    for wk in plan.weeks[:2]:
        assert not any(w.category == "quality" for w in wk.workouts)
        assert wk.actual_km <= BASE.weekly_km * 0.8 + 1e-6
    assert any(w.category == "quality" for w in plan.weeks[2].workouts)
    # after the easy start it builds normally, so the peak isn't stuck near where it started
    assert max(w.actual_km for w in plan.weeks) > BASE.weekly_km * 1.3
    assert any("checked" in n for n in care_for(replace(BASE, injured_now=True)).notes)


@pytest.mark.parametrize("change", [
    {"age": 70}, {"injuries": frozenset(INJURIES)}, {"injured_now": True, "age": 58, "injuries": frozenset({"shin"})},
    {"goal": "marathon", "race_date": date(2027, 4, 25), "age": 61, "injuries": frozenset({"achilles", "stress_fracture"})},
    {"goal": "5k", "race_date": date(2027, 2, 28), "experience": "beginner", "runs_per_week": 3, "injured_now": True},
])
def test_adjusted_plans_pass_guardrails(change):
    assert G.check_plan(generate_plan(replace(BASE, **change))) == []

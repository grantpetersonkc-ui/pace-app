from dataclasses import replace
from datetime import date, timedelta

import pytest

from engine import guardrails as G
from engine.models import Profile
from engine.plan_generator import (choose_layout, cutback_weeks, generate_plan, goal_paces, next_monday,
                                   phase_list, plan_window, taper_weeks, validate_profile)
from engine.units import km_to_mi, mi_to_km

BASE = Profile(goal="half", start_date=date(2026, 12, 7), weekly_km=mi_to_km(25), longest_run_km=mi_to_km(8),
               vdot=45, runs_per_week=4, long_run_day=5, rest_days=frozenset({6}),
               experience="intermediate", race_date=date(2027, 3, 14))


@pytest.mark.parametrize("change", [
    {"goal": "ultra"}, {"experience": "pro"}, {"runs_per_week": 7}, {"runs_per_week": 1},
    {"long_run_day": 6}, {"long_run_day": 9}, {"rest_days": frozenset({0, 1, 2, 3})},
    {"rest_days": frozenset({8})}, {"weekly_km": 1.0}, {"weekly_km": 500.0}, {"longest_run_km": -1},
    {"vdot": 5}, {"units": "yd"}, {"race_date": None, "plan_weeks": None},
    {"race_date": None, "plan_weeks": 30}, {"goal": "maintenance"},
])
def test_validate_rejects(change):
    with pytest.raises(ValueError):
        validate_profile(replace(BASE, **change))


def test_next_monday():
    assert next_monday(date(2026, 12, 7)) == date(2026, 12, 7)
    assert next_monday(date(2026, 12, 6)) == date(2026, 12, 7)
    assert next_monday(date(2026, 12, 8)) == date(2026, 12, 14)


def test_plan_window_race():
    start, n, race = plan_window(BASE)
    assert start == date(2026, 12, 7) and race == date(2027, 3, 14)
    assert start + timedelta(weeks=n - 1) <= race <= start + timedelta(weeks=n - 1, days=6)


def test_plan_window_far_race_starts_later():
    start, n, _ = plan_window(replace(BASE, race_date=date(2027, 9, 5)))
    assert n == 20 and start > date(2026, 12, 7)


def test_plan_window_errors():
    with pytest.raises(ValueError):
        plan_window(replace(BASE, race_date=date(2027, 1, 10)))
    with pytest.raises(ValueError):
        plan_window(replace(BASE, race_date=date(2026, 11, 1)))


def test_plan_window_length_only_sets_race_on_long_day():
    start, n, race = plan_window(replace(BASE, race_date=None, plan_weeks=10))
    assert n == 10 and race.weekday() == 5
    _, _, race = plan_window(replace(BASE, goal="maintenance", race_date=None, plan_weeks=10))
    assert race is None


@pytest.mark.parametrize("goal,n,expected", [
    ("5k", 10, 1), ("10k", 10, 1), ("half", 10, 1), ("half", 14, 2), ("marathon", 12, 2),
    ("marathon", 18, 3), ("maintenance", 10, 0),
])
def test_taper(goal, n, expected):
    assert taper_weeks(goal, n) == expected
    ph = phase_list(goal, n)
    assert len(ph) == n
    assert ph.count("taper") == expected


def test_phase_order():
    ph = phase_list("marathon", 18)
    order = ["base", "build", "peak", "taper"]
    assert [order.index(p) for p in ph] == sorted(order.index(p) for p in ph)
    assert {"base", "build", "peak", "taper"} <= set(ph)
    assert set(phase_list("maintenance", 8)) == {"maintain"}
    assert "build" in phase_list("5k", 8)


def test_cutbacks():
    ph = phase_list("marathon", 18)
    assert cutback_weeks(ph, "intermediate") == {4, 8, 12}
    assert cutback_weeks(ph, "beginner") == {3, 6, 9, 12}


def test_layout_no_adjacent_hard_days():
    days, q = choose_layout([0, 1, 2, 3, 4, 5], 5, 4, 2)
    hard = q + [5]
    assert 5 in days and len(days) == 4
    for a in hard:
        for b in hard:
            if a != b:
                assert min(abs(a - b) % 7, 7 - abs(a - b) % 7) > 1


def test_layout_reduces_quality_when_impossible():
    days, q = choose_layout([4, 5, 6], 5, 3, 2)
    assert q == []
    _, q = choose_layout([0, 1, 2, 3, 4, 5], 5, 4, 1, blocked=frozenset({0, 1, 2, 3}))
    assert q == []


def test_generated_plan_basics():
    plan = generate_plan(BASE)
    assert G.check_plan(plan) == []
    assert plan.weeks[0].start == date(2026, 12, 7)
    last = plan.weeks[-1]
    race = [w for w in last.workouts if w.category == "race"]
    assert len(race) == 1 and race[0].date == date(2027, 3, 14)
    assert race[0].distance_km == pytest.approx(21.0975, abs=0.01)
    assert all(w.date <= race[0].date for w in last.workouts)
    # peak volume grows toward the goal
    peak = max(w.actual_km for w in plan.weeks)
    assert peak > BASE.weekly_km
    # cutback weeks are lighter than the week before
    for a, b in zip(plan.weeks, plan.weeks[1:]):
        if b.is_cutback:
            assert b.actual_km < a.actual_km
    # taper weeks get lighter
    tapers = [w.actual_km for w in plan.weeks if w.phase == "taper"]
    assert tapers == sorted(tapers, reverse=True)


def test_deterministic():
    assert generate_plan(BASE).to_dict() == generate_plan(BASE).to_dict()


def test_low_confidence_schedules_time_trial():
    plan = generate_plan(replace(BASE, vdot_confidence="low"))
    assert any(w.template_id == "time_trial" for w in plan.weeks[0].workouts)
    plan = generate_plan(BASE)
    assert not any(w.template_id == "time_trial" for w in plan.all_workouts())


def test_maintenance_plan():
    plan = generate_plan(replace(BASE, goal="maintenance", race_date=None, plan_weeks=8))
    assert plan.race_date is None
    assert not any(w.category == "race" for w in plan.all_workouts())
    assert G.check_plan(plan) == []


def test_marathon_has_mp_long_runs_and_caps():
    p = replace(BASE, goal="marathon", weekly_km=mi_to_km(35), longest_run_km=mi_to_km(12),
                race_date=date(2027, 4, 11))
    plan = generate_plan(p)
    assert any(w.template_id == "long_mp" for w in plan.all_workouts())
    longest = max(w.distance_km for w in plan.all_workouts() if w.category == "long")
    assert km_to_mi(longest) <= 20


def test_five_runs_get_two_quality_after_base():
    plan = generate_plan(replace(BASE, runs_per_week=5, weekly_km=mi_to_km(35)))
    builds = [w for w in plan.weeks if w.phase in ("build", "peak") and not w.is_cutback]
    assert any(sum(x.category == "quality" for x in w.workouts) == 2 for w in builds)
    base = [w for w in plan.weeks if w.phase == "base"]
    assert all(sum(x.category == "quality" for x in w.workouts) <= 1 for w in base)


def test_beginner_two_runs_has_no_long_run():
    plan = generate_plan(replace(BASE, experience="beginner", runs_per_week=2, weekly_km=mi_to_km(8)))
    assert not any(w.category == "long" for w in plan.all_workouts())


def test_race_on_monday_after_sunday_long():
    p = replace(BASE, long_run_day=6, rest_days=frozenset(), race_date=date(2027, 3, 15))
    assert G.check_plan(generate_plan(p)) == []


def test_goal_paces_rp():
    p = goal_paces(50, "marathon")
    assert p["RP"].fast < p["RP"].slow
    # marathon race pace sits inside/near the M zone
    assert p["M"].fast * 0.97 <= p["RP"].mid <= p["M"].slow * 1.03

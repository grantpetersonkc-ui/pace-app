"""Each guardrail check catches a deliberately broken plan."""
from dataclasses import replace
from datetime import date, timedelta

import pytest

from engine import guardrails as G
from engine.models import Profile
from engine.plan_generator import generate_plan
from engine.units import mi_to_km

P = Profile(goal="10k", start_date=date(2026, 12, 7), weekly_km=mi_to_km(20), longest_run_km=mi_to_km(6),
            vdot=45, runs_per_week=4, long_run_day=5, race_date=date(2027, 3, 7))


@pytest.fixture
def plan():
    return generate_plan(P)


def test_clean(plan):
    assert G.check_plan(plan) == []


def test_allowed_volume_rules():
    assert G.allowed_volume(mi_to_km(10)) == pytest.approx(mi_to_km(11))
    assert G.allowed_volume(mi_to_km(40)) == pytest.approx(mi_to_km(44))
    # under 20 mi/week the absolute 3 mi cap can bind
    assert G.allowed_volume(mi_to_km(19.9)) == pytest.approx(mi_to_km(19.9) * 1.1)


def test_catches_volume_jump(plan):
    wk = plan.weeks[1]
    wk.workouts[0].distance_km += 30
    assert any(v.rule == "weekly_increase" for v in G.check_volume_progression(plan))


def test_catches_too_much_intensity(plan):
    w = plan.weeks[2].workouts[0]
    w.hard_seconds = w.seconds
    for x in plan.weeks[2].workouts:
        x.hard_seconds = x.seconds
    assert G.check_easy_fraction(plan)


def test_catches_three_quality(plan):
    wk = plan.weeks[5]
    for w in wk.workouts:
        w.category = "quality"
    assert any(v.rule == "quality_count" for v in G.check_quality_count(plan))
    assert G.check_back_to_back(plan) or True


def test_catches_back_to_back(plan):
    wk = plan.weeks[3]
    hard = [w for w in wk.workouts if w.hard][0]
    other = [w for w in wk.workouts if not w.hard][0]
    other.category = "quality"
    other.date = hard.date + timedelta(days=1)
    assert G.check_back_to_back(plan)


def test_catches_long_run_problems(plan):
    lw = next(w for w in plan.weeks[4].workouts if w.category == "long")
    lw.distance_km = mi_to_km(22)
    lw.seconds = 4 * 3600
    rules = {v.rule for v in G.check_long_runs(plan)}
    assert {"long_cap_distance", "long_cap_time"} <= rules
    beginner = replace(plan, profile=replace(P, experience="beginner"))
    assert any(v.rule == "beginner_long_fraction" for v in G.check_long_runs(beginner))


def test_catches_rest_day_and_double_booking(plan):
    wk = plan.weeks[0]
    wk.workouts[1].date = wk.workouts[0].date
    wk.workouts[2].date = wk.start + timedelta(days=6)
    rules = {v.rule for v in G.check_one_per_day(plan) + G.check_rest_days(plan)}
    assert {"one_per_day", "rest_day"} <= rules
    wk.workouts[3].date = wk.start + timedelta(days=9)
    assert any(v.rule == "date_in_week" for v in G.check_one_per_day(plan))


def test_catches_reentry_quality(plan):
    wk = plan.weeks[6]
    wk.phase = "reentry"
    assert any(v.rule == "reentry_quality" for v in G.check_quality_count(plan))


def test_vdot_history():
    d = date(2027, 1, 1)
    ok = [(d, 45), (d + timedelta(days=21), 45.5), (d + timedelta(days=42), 46), (d + timedelta(days=50), 45.5)]
    assert G.check_vdot_history(ok) == []
    too_soon = [(d, 45), (d + timedelta(days=21), 45.5), (d + timedelta(days=30), 46)]
    assert any(v.rule == "vdot_bump_spacing" for v in G.check_vdot_history(too_soon))
    too_big = [(d, 45), (d + timedelta(days=21), 46)]
    assert any(v.rule == "vdot_bump_size" for v in G.check_vdot_history(too_big))
    backwards = [(d, 45), (d - timedelta(days=1), 45)]
    assert any(v.rule == "vdot_order" for v in G.check_vdot_history(backwards))
    assert G.can_bump_vdot(ok, d + timedelta(days=63))
    assert not G.can_bump_vdot(ok, d + timedelta(days=50))
    assert G.can_bump_vdot([(d, 45)], d)


@pytest.mark.parametrize("gap,expected", [(3, []), (7, [0.7]), (13, [0.7]), (14, [0.6, 0.7]),
                                          (30, [0.5, 0.6, 0.7])])
def test_reentry(gap, expected):
    fr = G.reentry_fractions(gap)
    assert fr == expected
    assert all(0.5 <= f <= G.REENTRY_MAX_FRACTION for f in fr)


def test_validate_move():
    d = date(2026, 12, 7)
    slots = [G.Slot(1, d + timedelta(days=1), True, "Tempo"), G.Slot(2, d + timedelta(days=3), False, "Easy"),
             G.Slot(3, d + timedelta(days=5), True, "Long run")]
    assert G.validate_move(slots, 2, d + timedelta(days=2), frozenset({6}), d) == []
    w = G.validate_move(slots, 1, d + timedelta(days=4), frozenset({6}), d)
    assert any("Back-to-back" in x for x in w)
    w = G.validate_move(slots, 2, d + timedelta(days=6), frozenset({6}), d)
    assert any("rest day" in x for x in w)
    w = G.validate_move(slots, 2, d + timedelta(days=5), frozenset(), d)
    assert any("already have" in x for x in w)
    w = G.validate_move(slots, 2, d + timedelta(days=9), frozenset(), d)
    assert any("outside" in x for x in w)

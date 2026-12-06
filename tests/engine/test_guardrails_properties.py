"""Property tests: every guardrail holds for hundreds of random valid profiles."""
from hypothesis import HealthCheck, given, settings

from engine import guardrails as G
from engine.plan_generator import generate_plan
from engine.workout_library import load_library

from .strategies import profiles

LIB = load_library()
PROPS = settings(max_examples=300, deadline=None, suppress_health_check=[HealthCheck.too_slow])


@PROPS
@given(profiles())
def test_weekly_volume_increase(p):
    assert G.check_volume_progression(generate_plan(p, LIB)) == []


@PROPS
@given(profiles())
def test_easy_time_fraction(p):
    assert G.check_easy_fraction(generate_plan(p, LIB)) == []


@PROPS
@given(profiles())
def test_quality_count_and_no_back_to_back(p):
    plan = generate_plan(p, LIB)
    assert G.check_quality_count(plan) == []
    assert G.check_back_to_back(plan) == []


@PROPS
@given(profiles())
def test_long_runs(p):
    assert G.check_long_runs(generate_plan(p, LIB)) == []


@PROPS
@given(profiles())
def test_schedule_respects_rest_days_and_run_count(p):
    plan = generate_plan(p, LIB)
    assert G.check_rest_days(plan) == []
    assert G.check_one_per_day(plan) == []


@PROPS
@given(profiles())
def test_all_rules_together(p):
    plan = generate_plan(p, LIB)
    assert G.check_plan(plan) == []
    # paces never progress inside a generated plan: one VDOT for the whole plan
    assert plan.vdot == p.vdot

from datetime import date, timedelta

import pytest
from hypothesis import given, strategies as st

from engine import adapter as A
from engine import guardrails as G
from engine.plan_generator import goal_paces
from engine.workout_library import load_library, resolve_steps, steps_totals

D = date(2027, 1, 4)
PACES = goal_paces(50, "10k")
LIB = load_library()


def test_match_runs_rules():
    planned = [A.PlannedRef(1, D, 8.0), A.PlannedRef(2, D + timedelta(days=2), 10.0),
               A.PlannedRef(3, D + timedelta(days=4), 5.0)]
    runs = [A.RunRef("a", D, 8.3),                       # same day, close
            A.RunRef("b", D + timedelta(days=3), 9.0),   # day after #2
            A.RunRef("c", D + timedelta(days=4), 11.0)]  # too long for #3, even on the day (over double)
    m = A.match_runs(planned, runs)
    assert m == {1: "a", 2: "b"}
    # on the day itself a run counts from 40 % to 200 % of the plan
    assert A.match_runs([A.PlannedRef(3, D, 5.0)], [A.RunRef("d", D, 9.0)]) == {3: "d"}
    assert A.match_runs([A.PlannedRef(3, D, 5.0)], [A.RunRef("e", D, 1.5)]) == {}


def test_match_prefers_same_day_and_uses_each_run_once():
    planned = [A.PlannedRef(1, D, 8.0), A.PlannedRef(2, D + timedelta(days=1), 8.0)]
    runs = [A.RunRef("x", D + timedelta(days=1), 8.0)]
    assert A.match_runs(planned, runs) == {2: "x"}
    assert A.match_runs([A.PlannedRef(1, D, 0)], runs) == {}


def _tempo():
    return resolve_steps(LIB["tempo"].variants[1].steps, None, PACES)


def test_score_with_splits():
    steps = _tempo()  # wu, T, cd
    t = PACES["T"]
    good = [A.Split(1609, 1.609 * PACES["E"].mid), A.Split(4000, 4 * t.mid), A.Split(1609, 1.609 * PACES["E"].mid)]
    s = A.score_run(steps, PACES, 7.2, sum(x.seconds for x in good), good, avg_hr=150)
    assert s.hit and s.method == "splits" and s.compliance == 1.0 and s.avg_hr == 150
    bad = [good[0], A.Split(4000, 4 * t.slow * 1.10), good[2]]
    s = A.score_run(steps, PACES, 7.2, sum(x.seconds for x in bad), bad)
    assert not s.hit and s.compliance == 0.0


def test_score_average_fallback():
    steps = _tempo()
    tot = steps_totals(steps, PACES)
    s = A.score_run(steps, PACES, tot.distance_km, tot.seconds)
    assert s.hit and s.method == "average"
    s = A.score_run(steps, PACES, tot.distance_km, tot.seconds * 1.2)
    assert not s.hit
    assert not A.score_run(steps, PACES, 0, 100).hit
    # mismatched split count falls back to average
    s = A.score_run(steps, PACES, tot.distance_km, tot.seconds, [A.Split(1000, 300)])
    assert s.method == "average"


def test_score_effort_steps():
    steps = resolve_steps(LIB["hills"].variants[0].steps, None, PACES)
    tot = steps_totals(steps, PACES)
    assert A.score_run(steps, PACES, tot.distance_km, tot.seconds).hit


def q(day, hit=True, rpe=7, feel="ok"):
    return A.QualityResult(D + timedelta(days=day), hit, rpe, feel)


def test_bump_after_three_good_sessions():
    res = [q(0), q(3), q(6)]
    d = A.evaluate_pace_change(res, 50, [(D - timedelta(days=60), 50)], D + timedelta(days=6))
    assert d.action == "bump" and d.new_vdot == 50.5
    assert "sped up" in d.reason and "s/mi" in d.reason


def test_no_bump_when_rpe_high_or_pain_or_too_soon():
    assert A.evaluate_pace_change([q(0), q(3), q(6, rpe=9)], 50, [], D).action != "bump"
    assert A.evaluate_pace_change([q(0), q(3, feel="pain"), q(6)], 50, [], D).action != "bump"
    assert A.evaluate_pace_change([q(0), q(3), q(6, rpe=None)], 50, [], D).action == "none"
    hist = [(D - timedelta(days=30), 49.5), (D - timedelta(days=10), 50)]
    d = A.evaluate_pace_change([q(0), q(3), q(6)], 50, hist, D)
    assert d.action == "none" and "3 weeks" in d.reason


def test_hold_and_ease():
    d = A.evaluate_pace_change([q(0), q(3, hit=False), q(6, hit=False)], 50, [], D)
    assert d.action == "hold" and d.new_vdot == 50
    d = A.evaluate_pace_change([q(0, rpe=9), q(3, rpe=10)], 50, [], D)
    assert d.action == "hold"
    d = A.evaluate_pace_change([q(0, hit=False), q(3, rpe=9), q(6, feel="pain")], 50, [], D, units="km")
    assert d.action == "ease" and d.new_vdot == 49.5 and "s/km" in d.reason
    assert A.evaluate_pace_change([], 50, [], D).action == "none"


@given(st.lists(st.tuples(st.booleans(), st.integers(1, 10), st.sampled_from(A.FEELS)), max_size=8),
       st.floats(min_value=30, max_value=70))
def test_decision_never_breaks_pace_guardrails(rows, vdot):
    res = [A.QualityResult(D + timedelta(days=i * 3), h, r, f) for i, (h, r, f) in enumerate(rows)]
    hist = [(D - timedelta(days=5), vdot)]
    d = A.evaluate_pace_change(res, vdot, hist, D + timedelta(days=30))
    assert d.new_vdot - vdot <= G.VDOT_BUMP + 1e-9
    assert vdot - d.new_vdot <= G.VDOT_BUMP + 1e-9
    if d.action == "bump":
        assert all(r.hit and r.rpe <= 8 and r.feel != "pain" for r in res[-3:])
        assert G.check_vdot_history(hist + [(D + timedelta(days=30), d.new_vdot)]) == []
    if d.action != "none":
        assert d.reason


def test_repeat_week():
    assert A.repeat_week_needed(4, 2) and not A.repeat_week_needed(4, 1) and not A.repeat_week_needed(0, 0)
    assert "2 runs were missed" in A.repeat_week_reason(2)


def test_modes():
    start, end = A.not_feeling_window(D, 5)
    assert (end - start).days == 4
    with pytest.raises(ValueError):
        A.not_feeling_window(D, 10)
    assert A.not_feeling_distance(10) == pytest.approx(7)
    assert A.not_feeling_distance(2) == 2.4
    assert A.hot_day_factor(0.05) == pytest.approx(1.05)
    with pytest.raises(ValueError):
        A.hot_day_factor(0.1)
    assert "slowed 5%" in A.hot_day_reason(0.05, PACES, "mi")
    assert A.reentry_reason(3) == ""
    assert "2 week(s) at 60%, 70%" in A.reentry_reason(20)

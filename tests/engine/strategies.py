"""Hypothesis strategies for valid runner profiles."""
from datetime import date, timedelta

from hypothesis import strategies as st

from engine.models import Profile
from engine.units import mi_to_km

START = date(2026, 12, 7)


@st.composite
def profiles(draw, goal=None):
    goal = goal or draw(st.sampled_from(["5k", "10k", "half", "marathon", "maintenance"]))
    runs = draw(st.integers(2, 6))
    long_day = draw(st.integers(0, 6))
    others = [d for d in range(7) if d != long_day]
    max_rest = 7 - runs
    rest = draw(st.lists(st.sampled_from(others), unique=True, max_size=max_rest))
    min_mi = runs * 1.5 / 1.0 + 0.01
    weekly_mi = draw(st.floats(min_value=min_mi, max_value=70))
    longest_mi = draw(st.floats(min_value=0, max_value=max(1.0, weekly_mi * 0.5)))
    vdot = draw(st.floats(min_value=28, max_value=72))
    start = START + timedelta(days=draw(st.integers(0, 6)))
    if goal == "maintenance" or draw(st.booleans()):
        race_date, weeks = None, draw(st.integers(8, 20))
    else:
        race_date, weeks = start + timedelta(days=draw(st.integers(8 * 7, 24 * 7))), None
    return Profile(
        goal=goal, start_date=start, weekly_km=mi_to_km(weekly_mi), longest_run_km=mi_to_km(longest_mi),
        vdot=vdot, runs_per_week=runs, long_run_day=long_day, rest_days=frozenset(rest),
        experience=draw(st.sampled_from(["beginner", "intermediate", "advanced"])),
        race_date=race_date, plan_weeks=weeks,
        vdot_confidence=draw(st.sampled_from(["high", "low"])),
        units=draw(st.sampled_from(["mi", "km"])),
    )

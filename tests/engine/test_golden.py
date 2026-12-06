"""Golden snapshots: plan JSON for three fixed profiles. Regressions show up as diffs.

Regenerate after an intentional change:  UPDATE_GOLDEN=1 pytest tests/engine/test_golden.py
"""
import json
import os
from datetime import date
from pathlib import Path

import pytest

from engine.models import Profile
from engine.pace_calculator import vdot_from_race
from engine.plan_generator import generate_plan
from engine.units import mi_to_km

GOLDEN = Path(__file__).parent / "golden"
START = date(2026, 12, 7)

PROFILES = {
    "5k_15mpw": Profile(goal="5k", start_date=START, weekly_km=mi_to_km(15), longest_run_km=mi_to_km(5),
                        vdot=vdot_from_race(5000, 25 * 60), runs_per_week=3, long_run_day=5,
                        experience="beginner", plan_weeks=10),
    "half_25mpw_14wk": Profile(goal="half", start_date=START, weekly_km=mi_to_km(25), longest_run_km=mi_to_km(8),
                               vdot=vdot_from_race(10000, 48 * 60), runs_per_week=4, long_run_day=5,
                               experience="intermediate", plan_weeks=14),
    "marathon_35mpw_18wk": Profile(goal="marathon", start_date=START, weekly_km=mi_to_km(35),
                                   longest_run_km=mi_to_km(13), vdot=vdot_from_race(21097.5, 95 * 60),
                                   runs_per_week=5, long_run_day=5, experience="intermediate", plan_weeks=18),
}


@pytest.mark.parametrize("name", sorted(PROFILES))
def test_golden(name):
    got = generate_plan(PROFILES[name]).to_dict()
    path = GOLDEN / f"{name}.json"
    if os.environ.get("UPDATE_GOLDEN") or not path.exists():
        path.write_text(json.dumps(got, indent=1, sort_keys=True) + "\n")
    assert got == json.loads(path.read_text())

import math

import pytest
from hypothesis import given, strategies as st

from engine import pace_calculator as pc
from engine.units import KM_PER_MI, format_pace, parse_duration, pace_to_display


def per_mile(sec_per_km):
    return sec_per_km * KM_PER_MI


def mmss(text):
    m, s = text.split(":")
    return int(m) * 60 + int(s)


def test_reference_vdot_20min_5k():
    assert pc.vdot_from_race(5000, 20 * 60) == pytest.approx(49.8, abs=0.1)


def test_reference_threshold_vdot50():
    t = pc.training_paces(50)["T"]
    assert per_mile(t.mid) == pytest.approx(mmss("6:51"), abs=5)


def test_reference_easy_vdot50():
    e = pc.training_paces(50)["E"]
    assert per_mile(e.fast) == pytest.approx(mmss("8:15"), abs=5)
    assert per_mile(e.slow) == pytest.approx(mmss("9:05"), abs=5)


def test_zone_order_vdot50():
    p = pc.training_paces(50)
    # faster zones have smaller sec/km
    assert p["R"].mid < p["I"].mid < p["T"].mid < p["M"].mid < p["E"].mid
    for r in p.values():
        assert r.fast < r.slow


def test_velocity_roundtrip():
    for v in (150.0, 200.0, 250.0, 350.0):
        assert pc.velocity_from_vo2(pc.vo2_from_velocity(v)) == pytest.approx(v, rel=1e-9)


@given(st.floats(min_value=pc.VDOT_MIN, max_value=pc.VDOT_MAX))
def test_paces_get_faster_with_fitness(vdot):
    a = pc.training_paces(vdot)
    b = pc.training_paces(min(pc.VDOT_MAX, vdot + 1) if vdot + 1 <= pc.VDOT_MAX else vdot)
    for z in pc.ZONES:
        assert b[z].mid <= a[z].mid + 1e-9


@given(st.floats(min_value=1000, max_value=42195), st.floats(min_value=1.05, max_value=2.0))
def test_slower_time_lower_vdot(dist, factor):
    t = dist / 1000 * 240  # 4:00/km
    assert pc.vdot_from_race(dist, t * factor) < pc.vdot_from_race(dist, t)


def test_invalid_inputs():
    with pytest.raises(ValueError):
        pc.vdot_from_race(0, 100)
    with pytest.raises(ValueError):
        pc.vdot_from_race(5000, -1)
    with pytest.raises(ValueError):
        pc.training_paces(10)
    with pytest.raises(ValueError):
        pc.zone_pace(50, "X")
    with pytest.raises(ValueError):
        pc.velocity_from_vo2(-100)


def test_heat_adjusted():
    p = pc.training_paces(50)
    h = pc.heat_adjusted(p, 0.05)
    assert h["T"].mid == pytest.approx(p["T"].mid * 1.05)
    with pytest.raises(ValueError):
        pc.heat_adjusted(p, 0.2)


def test_estimate_from_guess_matches_race():
    assert pc.estimate_vdot_from_5k_guess(1500) == pc.vdot_from_race(5000, 1500)


def test_pace_range_helpers():
    r = pc.PaceRange(300, 320)
    assert r.mid == 310
    assert r.scaled(2).slow == 640


def test_units_helpers():
    assert format_pace(411.4) == "6:51"
    assert parse_duration("20:00") == 1200
    assert parse_duration("1:30:00") == 5400
    assert pace_to_display(300, "km") == 300
    for bad in ("", "a:b", "0", "1::2"):
        with pytest.raises(ValueError):
            parse_duration(bad)
    with pytest.raises(ValueError):
        pace_to_display(300, "furlong")

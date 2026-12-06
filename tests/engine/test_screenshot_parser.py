from datetime import date

import pytest

from engine.screenshot_parser import parse_activity_text
from engine.units import KM_PER_MI

TODAY = date(2026, 12, 6)


def test_typical_summary_labels_above_values():
    text = """Morning Run
December 5, 2026 at 6:12 AM
Distance Pace Moving Time
5.02 mi 8:15 /mi 41:25
Elevation Gain Calories Avg Heart Rate
112 ft 520 Cal 152 bpm
Elapsed Time
43:10"""
    p = parse_activity_text(text, TODAY)
    assert p.date == date(2026, 12, 5)
    assert p.distance_km == pytest.approx(5.02 * KM_PER_MI)
    assert p.duration_s == 41 * 60 + 25
    assert p.avg_hr == 152
    assert p.pace_s_per_km == pytest.approx((8 * 60 + 15) / KM_PER_MI)


def test_moving_time_label_wins_over_elapsed():
    text = "Elapsed Time 1:05:40\nMoving Time 1:02:11\nDistance 8.0 km\nAvg Pace 7:46 /km"
    p = parse_activity_text(text, TODAY)
    assert p.duration_s == 3600 + 2 * 60 + 11
    assert p.distance_km == pytest.approx(8.0)


def test_pace_consistency_picks_duration():
    text = "10.1 km\n5:00 /km\n55:30\n50:31"
    assert parse_activity_text(text, TODAY).duration_s == 50 * 60 + 31


def test_values_without_spaces_and_comma_decimal():
    text = "Today at 7:02 AM\n6,4km 32:10 5:01/km Max 178 bpm Avg Heart Rate 149bpm"
    p = parse_activity_text(text, TODAY)
    assert p.date == TODAY
    assert p.distance_km == pytest.approx(6.4)
    assert p.duration_s == 32 * 60 + 10
    assert p.avg_hr == 149


def test_yesterday_and_dmy_dates():
    assert parse_activity_text("Yesterday 4.0 mi", TODAY).date == date(2026, 12, 5)
    assert parse_activity_text("3 Dec 2026 · 5 km", TODAY).date == date(2026, 12, 3)
    # no year: assume the most recent past occurrence
    assert parse_activity_text("Dec 20 at 6:00 AM", TODAY).date == date(2025, 12, 20)


def test_ignores_speed_and_clock_times():
    p = parse_activity_text("Avg Speed 12.3 km/h\n6:12 AM\nTime 25:00\n5 km", TODAY)
    assert p.distance_km == pytest.approx(5.0)
    assert p.duration_s == 25 * 60


def test_distance_from_pace_and_time_when_missing():
    p = parse_activity_text("Moving Time 40:00 Pace 8:00 /mi", TODAY)
    assert p.distance_km == pytest.approx(5 * KM_PER_MI, abs=0.01)


def test_nothing_found():
    p = parse_activity_text("hello world", TODAY)
    assert p == type(p)(None, None, None, None, None)

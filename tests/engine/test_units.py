import pytest

from engine import units as u


def test_conversions_roundtrip():
    assert u.km_to_mi(u.mi_to_km(13.1)) == pytest.approx(13.1)
    assert u.to_display_distance(1.609344, "mi") == pytest.approx(1.0)
    assert u.from_display_distance(1.0, "mi") == pytest.approx(1.609344)
    assert u.to_display_distance(5, "km") == 5
    assert u.from_display_distance(5, "km") == 5


def test_format_duration():
    assert u.format_duration(59) == "0:59"
    assert u.format_duration(3725) == "1:02:05"

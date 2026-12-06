"""Unit helpers. Internally the engine uses kilometres, seconds and seconds-per-km."""
from __future__ import annotations

KM_PER_MI = 1.609344
M_PER_MI = 1609.344


def mi_to_km(mi: float) -> float:
    return mi * KM_PER_MI


def km_to_mi(km: float) -> float:
    return km / KM_PER_MI


def to_display_distance(km: float, units: str) -> float:
    """km -> km or miles depending on units ("mi" | "km")."""
    _check_units(units)
    return km if units == "km" else km_to_mi(km)


def from_display_distance(value: float, units: str) -> float:
    _check_units(units)
    return value if units == "km" else mi_to_km(value)


def pace_to_display(sec_per_km: float, units: str) -> float:
    """seconds/km -> seconds per display unit."""
    _check_units(units)
    return sec_per_km if units == "km" else sec_per_km * KM_PER_MI


def format_pace(sec_per_unit: float) -> str:
    """Format seconds-per-unit as m:ss (rounded to the nearest second)."""
    total = int(round(sec_per_unit))
    return f"{total // 60}:{total % 60:02d}"


def format_duration(seconds: float) -> str:
    total = int(round(seconds))
    h, rem = divmod(total, 3600)
    m, s = divmod(rem, 60)
    return f"{h}:{m:02d}:{s:02d}" if h else f"{m}:{s:02d}"


def parse_duration(text: str) -> float:
    """Parse "h:mm:ss", "mm:ss" or plain seconds into seconds."""
    parts = text.strip().split(":")
    if not 1 <= len(parts) <= 3 or any(p == "" for p in parts):
        raise ValueError(f"bad duration: {text!r}")
    total = 0.0
    for p in parts:
        total = total * 60 + float(p)
    if total <= 0:
        raise ValueError(f"duration must be positive: {text!r}")
    return total


def _check_units(units: str) -> None:
    if units not in ("mi", "km"):
        raise ValueError(f"units must be 'mi' or 'km', got {units!r}")

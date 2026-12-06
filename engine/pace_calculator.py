"""VDOT fitness and training paces (Daniels–Gilbert equations).

v: velocity in metres/minute, t: race time in minutes.
    VO2   = -4.60 + 0.182258·v + 0.000104·v²
    %max  = 0.8 + 0.1894393·e^(-0.012778·t) + 0.2989558·e^(-0.1932605·t)
    VDOT  = VO2 / %max

Training paces take a percentage of VDOT as the target VO2 and solve the VO2
quadratic for v.

Zone percentages are calibrated so that VDOT 50 reproduces the reference paces
in SPEC.md (threshold ≈ 6:51/mi, easy ≈ 8:15–9:05/mi). The SPEC's raw ranges
(E 59–74 %, T 83–88 %) do not reproduce its own reference values, so the
calibrated ranges below win; see PROGRESS.md.
"""
from __future__ import annotations

import math
from dataclasses import dataclass

# zone -> (low %, high %) of VDOT. Low % = slower end of the range.
ZONE_PERCENTS: dict[str, tuple[float, float]] = {
    "E": (0.62, 0.70),   # easy / long / recovery
    "M": (0.80, 0.84),   # marathon pace
    "T": (0.865, 0.895), # threshold
    "I": (0.96, 1.00),   # interval
    "R": (1.05, 1.10),   # repetition
}
ZONES = tuple(ZONE_PERCENTS)

VDOT_MIN = 20.0
VDOT_MAX = 85.0


def vo2_from_velocity(v_m_per_min: float) -> float:
    return -4.60 + 0.182258 * v_m_per_min + 0.000104 * v_m_per_min ** 2


def velocity_from_vo2(vo2: float) -> float:
    """Positive root of 0.000104·v² + 0.182258·v + (-4.60 - vo2) = 0."""
    a, b, c = 0.000104, 0.182258, -4.60 - vo2
    disc = b * b - 4 * a * c
    if disc < 0:
        raise ValueError("no real velocity for this VO2")
    v = (-b + math.sqrt(disc)) / (2 * a)
    if v <= 0:
        raise ValueError("VO2 too low to produce a positive velocity")
    return v


def percent_max(t_min: float) -> float:
    return 0.8 + 0.1894393 * math.exp(-0.012778 * t_min) + 0.2989558 * math.exp(-0.1932605 * t_min)


def vdot_from_race(distance_m: float, time_s: float) -> float:
    """VDOT from a race or time-trial result."""
    if distance_m <= 0 or time_s <= 0:
        raise ValueError("distance and time must be positive")
    t_min = time_s / 60.0
    v = distance_m / t_min
    return vo2_from_velocity(v) / percent_max(t_min)


@dataclass(frozen=True)
class PaceRange:
    """A pace range in seconds per km. fast < slow."""
    fast: float
    slow: float

    @property
    def mid(self) -> float:
        return (self.fast + self.slow) / 2

    def scaled(self, factor: float) -> "PaceRange":
        return PaceRange(self.fast * factor, self.slow * factor)


def pace_for_percent(vdot: float, pct: float) -> float:
    """Seconds per km at pct·VDOT."""
    v = velocity_from_vo2(vdot * pct)  # m/min
    return 1000.0 / v * 60.0


def zone_pace(vdot: float, zone: str) -> PaceRange:
    if zone not in ZONE_PERCENTS:
        raise ValueError(f"unknown zone {zone!r}")
    lo, hi = ZONE_PERCENTS[zone]
    return PaceRange(fast=pace_for_percent(vdot, hi), slow=pace_for_percent(vdot, lo))


def training_paces(vdot: float) -> dict[str, PaceRange]:
    """All zone pace ranges (sec/km) for a VDOT."""
    if not VDOT_MIN <= vdot <= VDOT_MAX:
        raise ValueError(f"VDOT {vdot:.1f} outside supported range {VDOT_MIN}-{VDOT_MAX}")
    return {z: zone_pace(vdot, z) for z in ZONES}


def heat_adjusted(paces: dict[str, PaceRange], slowdown_pct: float) -> dict[str, PaceRange]:
    """Slow all paces by slowdown_pct (Hot Day toggle: 3–8 %)."""
    if not 0 <= slowdown_pct <= 0.08:
        raise ValueError("heat slowdown must be between 0 and 8 %")
    return {z: p.scaled(1 + slowdown_pct) for z, p in paces.items()}


def estimate_vdot_from_5k_guess(time_s: float) -> float:
    """'What could you run a 5K in today?' — same maths, caller marks it low-confidence."""
    return vdot_from_race(5000.0, time_s)

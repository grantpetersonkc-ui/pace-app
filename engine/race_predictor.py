"""Race-time prediction from VDOT, cross-checked with Riegel."""
from __future__ import annotations

from dataclasses import dataclass

from .pace_calculator import VDOT_MAX, VDOT_MIN, vdot_from_race

RACE_DISTANCES_M: dict[str, float] = {
    "1mi": 1609.344,
    "5k": 5000.0,
    "10k": 10000.0,
    "half": 21097.5,
    "marathon": 42195.0,
}
RIEGEL_EXPONENT = 1.06
DISAGREE_THRESHOLD = 0.03


def predict_time_from_vdot(vdot: float, distance_m: float) -> float:
    """Binary-search the time (s) at which distance_m gives exactly this VDOT.

    VDOT decreases monotonically as time increases for a fixed distance.
    """
    if distance_m <= 0:
        raise ValueError("distance must be positive")
    if not VDOT_MIN <= vdot <= VDOT_MAX:
        raise ValueError(f"VDOT {vdot:.1f} outside supported range")
    lo, hi = 1.0, 24 * 3600.0
    if vdot_from_race(distance_m, hi) > vdot or vdot_from_race(distance_m, lo) < vdot:
        raise ValueError("VDOT out of predictable range for this distance")
    for _ in range(100):
        mid = (lo + hi) / 2
        if vdot_from_race(distance_m, mid) > vdot:
            lo = mid
        else:
            hi = mid
        if hi - lo < 0.01:
            break
    return (lo + hi) / 2


def riegel(time1_s: float, d1_m: float, d2_m: float, exponent: float = RIEGEL_EXPONENT) -> float:
    if time1_s <= 0 or d1_m <= 0 or d2_m <= 0:
        raise ValueError("inputs must be positive")
    return time1_s * (d2_m / d1_m) ** exponent


@dataclass(frozen=True)
class Prediction:
    distance_m: float
    vdot_time_s: float
    riegel_time_s: float | None
    disagree: bool  # True when the two differ by more than 3 %

    def as_dict(self) -> dict:
        return {
            "distance_m": self.distance_m,
            "vdot_time_s": round(self.vdot_time_s, 1),
            "riegel_time_s": None if self.riegel_time_s is None else round(self.riegel_time_s, 1),
            "disagree": self.disagree,
        }


def predict(vdot: float, distance_m: float, reference: tuple[float, float] | None = None) -> Prediction:
    """Predict a race time. reference = (distance_m, time_s) of the race the VDOT came from."""
    vt = predict_time_from_vdot(vdot, distance_m)
    rt = None
    disagree = False
    if reference is not None:
        rt = riegel(reference[1], reference[0], distance_m)
        disagree = abs(vt - rt) / vt > DISAGREE_THRESHOLD
    return Prediction(distance_m, vt, rt, disagree)

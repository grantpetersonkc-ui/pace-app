"""Plain dataclasses shared by the engine modules."""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, timedelta

GOALS = ("5k", "10k", "half", "marathon", "maintenance")
EXPERIENCE = ("beginner", "intermediate", "advanced")
PHASES = ("base", "build", "peak", "taper", "maintain", "reentry")
GOAL_DISTANCE_M = {"5k": 5000.0, "10k": 10000.0, "half": 21097.5, "marathon": 42195.0}


@dataclass(frozen=True)
class Profile:
    goal: str
    start_date: date
    weekly_km: float
    longest_run_km: float
    vdot: float
    runs_per_week: int
    long_run_day: int                     # 0 = Monday … 6 = Sunday
    rest_days: frozenset[int] = frozenset({6})
    experience: str = "intermediate"
    race_date: date | None = None
    plan_weeks: int | None = None
    vdot_confidence: str = "high"         # "high" | "low"
    units: str = "mi"
    age: int | None = None
    injuries: frozenset[str] = frozenset()  # past running injuries, see plan_generator.INJURIES
    injured_now: bool = False             # sore or injured right now


@dataclass
class Workout:
    date: date
    template_id: str
    category: str                         # easy | recovery | long | quality | race
    title: str
    steps: list
    distance_km: float
    seconds: float
    hard_seconds: float

    @property
    def hard(self) -> bool:
        return self.category in ("quality", "long", "race")

    def to_dict(self) -> dict:
        return {
            "date": self.date.isoformat(),
            "template_id": self.template_id,
            "category": self.category,
            "title": self.title,
            "steps": self.steps,
            "distance_km": round(self.distance_km, 2),
            "seconds": round(self.seconds),
            "hard_seconds": round(self.hard_seconds),
        }


@dataclass
class Week:
    index: int                            # 1-based
    start: date                           # Monday
    phase: str
    target_km: float
    is_cutback: bool = False
    workouts: list[Workout] = field(default_factory=list)

    @property
    def end(self) -> date:
        return self.start + timedelta(days=6)

    @property
    def training_workouts(self) -> list[Workout]:
        """Workouts that count toward volume / intensity rules (the race itself doesn't)."""
        return [w for w in self.workouts if w.category != "race"]

    @property
    def actual_km(self) -> float:
        return sum(w.distance_km for w in self.training_workouts)

    @property
    def is_full(self) -> bool:
        """A reference week for the 10 % rule. Re-entry weeks count, so volume climbs
        back gradually from the re-entry level instead of jumping to the pre-gap level."""
        return not self.is_cutback and self.phase != "taper"

    def to_dict(self) -> dict:
        return {
            "index": self.index,
            "start": self.start.isoformat(),
            "phase": self.phase,
            "target_km": round(self.target_km, 2),
            "actual_km": round(self.actual_km, 2),
            "is_cutback": self.is_cutback,
            "workouts": [w.to_dict() for w in self.workouts],
        }


@dataclass
class Plan:
    profile: Profile
    start: date
    weeks: list[Week]
    race_date: date | None
    vdot: float
    baseline_km: float

    def all_workouts(self) -> list[Workout]:
        return [w for wk in self.weeks for w in wk.workouts]

    def to_dict(self) -> dict:
        return {
            "goal": self.profile.goal,
            "start": self.start.isoformat(),
            "race_date": self.race_date.isoformat() if self.race_date else None,
            "vdot": round(self.vdot, 2),
            "baseline_km": round(self.baseline_km, 2),
            "weeks": [w.to_dict() for w in self.weeks],
        }

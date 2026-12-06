"""Workout templates loaded from editable JSON files in engine/workouts/.

Step format (JSON):
  simple step: {"kind": "warmup|work|recovery|cooldown",
                "distance_m": N | "duration_s": N | "fill": true,
                "target": {"zone": "E|M|T|I|R|RP"} | {"effort": "jog|hill|all-out"},
                "note": "optional"}
  repeat group: {"repeat": N, "steps": [simple steps]}

"fill": true means "whatever distance is left to reach the workout's target distance".
Zone "RP" is goal race pace, resolved from the race predictor.
"""
from __future__ import annotations

import copy
import json
from dataclasses import dataclass, field
from pathlib import Path

from .pace_calculator import PaceRange

DEFAULT_DIR = Path(__file__).parent / "workouts"

STEP_KINDS = {"warmup", "work", "recovery", "cooldown"}
CATEGORIES = {"easy", "recovery", "long", "quality", "race"}
HARD_ZONES = {"M", "T", "I", "R", "RP"}
HARD_EFFORTS = {"hill", "all-out"}
EFFORTS = {"jog", "hill", "all-out"}


@dataclass(frozen=True)
class Variant:
    title: str
    steps: list
    goals: tuple[str, ...] | None = None

    def allowed_for(self, goal: str) -> bool:
        return self.goals is None or goal in self.goals


@dataclass(frozen=True)
class Template:
    id: str
    name: str
    category: str
    description: str
    variants: tuple[Variant, ...]
    family: str | None = None
    goals: tuple[str, ...] | None = None

    @property
    def hard(self) -> bool:
        return self.category in ("quality", "long", "race")

    def allowed_for(self, goal: str) -> bool:
        return self.goals is None or goal in self.goals

    def variants_for(self, goal: str) -> list[Variant]:
        return [v for v in self.variants if v.allowed_for(goal)]


def _validate_step(step: dict, where: str, in_repeat: bool = False) -> None:
    if "repeat" in step:
        if in_repeat:
            raise ValueError(f"{where}: nested repeat groups are not supported")
        if not isinstance(step["repeat"], int) or step["repeat"] < 1:
            raise ValueError(f"{where}: repeat must be a positive integer")
        if not step.get("steps"):
            raise ValueError(f"{where}: repeat group needs steps")
        for i, s in enumerate(step["steps"]):
            _validate_step(s, f"{where}.steps[{i}]", in_repeat=True)
        return
    if step.get("kind") not in STEP_KINDS:
        raise ValueError(f"{where}: kind must be one of {sorted(STEP_KINDS)}")
    ends = [k for k in ("distance_m", "duration_s", "fill") if k in step]
    if len(ends) != 1:
        raise ValueError(f"{where}: exactly one of distance_m, duration_s, fill")
    if "fill" in step and in_repeat:
        raise ValueError(f"{where}: fill not allowed inside a repeat")
    for k in ("distance_m", "duration_s"):
        if k in step and not (isinstance(step[k], (int, float)) and step[k] > 0):
            raise ValueError(f"{where}: {k} must be positive")
    target = step.get("target") or {}
    if "zone" in target:
        if target["zone"] not in {"E", "M", "T", "I", "R", "RP"}:
            raise ValueError(f"{where}: unknown zone {target['zone']}")
    elif "effort" in target:
        if target["effort"] not in EFFORTS:
            raise ValueError(f"{where}: unknown effort {target['effort']}")
    else:
        raise ValueError(f"{where}: target needs zone or effort")


def parse_template(data: dict, source: str = "<dict>") -> Template:
    for k in ("id", "name", "category", "variants"):
        if k not in data:
            raise ValueError(f"{source}: missing {k}")
    if data["category"] not in CATEGORIES:
        raise ValueError(f"{source}: bad category {data['category']}")
    variants = []
    for vi, v in enumerate(data["variants"]):
        steps = v.get("steps") or []
        if not steps:
            raise ValueError(f"{source}: variant {vi} has no steps")
        fills = 0
        for si, s in enumerate(steps):
            _validate_step(s, f"{source}: variants[{vi}].steps[{si}]")
            fills += 1 if s.get("fill") else 0
        if fills > 1:
            raise ValueError(f"{source}: variant {vi} has more than one fill step")
        variants.append(Variant(v["title"], steps, tuple(v["goals"]) if v.get("goals") else None))
    if not variants:
        raise ValueError(f"{source}: no variants")
    return Template(
        id=data["id"], name=data["name"], category=data["category"],
        description=data.get("description", ""), variants=tuple(variants),
        family=data.get("family"), goals=tuple(data["goals"]) if data.get("goals") else None,
    )


def load_library(directory: Path | str = DEFAULT_DIR) -> dict[str, Template]:
    lib: dict[str, Template] = {}
    for path in sorted(Path(directory).glob("*.json")):
        t = parse_template(json.loads(path.read_text()), path.name)
        if t.id in lib:
            raise ValueError(f"duplicate template id {t.id}")
        lib[t.id] = t
    if not lib:
        raise ValueError(f"no workout templates in {directory}")
    return lib


# ---------------------------------------------------------------- step maths

def target_pace(target: dict, paces: dict[str, PaceRange]) -> PaceRange:
    """Pace range (sec/km) used to estimate time/distance for a target.

    paces must contain E/M/T/I/R and RP (goal race pace).
    """
    if "zone" in target:
        return paces[target["zone"]]
    effort = target["effort"]
    e = paces["E"]
    if effort == "jog":
        return PaceRange(e.slow, e.slow * 1.08)
    if effort == "hill":
        return paces["T"].scaled(1.15)  # uphill is slower for the same effort
    if effort == "all-out":
        return paces["I"]
    raise ValueError(f"unknown effort {effort}")


def is_hard_target(target: dict) -> bool:
    return target.get("zone") in HARD_ZONES or target.get("effort") in HARD_EFFORTS


@dataclass
class Totals:
    distance_km: float = 0.0
    seconds: float = 0.0
    hard_seconds: float = 0.0

    def add(self, other: "Totals", times: int = 1) -> None:
        self.distance_km += other.distance_km * times
        self.seconds += other.seconds * times
        self.hard_seconds += other.hard_seconds * times


def _step_totals(step: dict, paces: dict[str, PaceRange]) -> Totals:
    pace = target_pace(step["target"], paces).mid  # sec/km
    if "distance_m" in step:
        km = step["distance_m"] / 1000.0
        sec = km * pace
    elif "duration_s" in step:
        sec = float(step["duration_s"])
        km = sec / pace
    else:
        raise ValueError("unresolved fill step")
    return Totals(km, sec, sec if is_hard_target(step["target"]) else 0.0)


def steps_totals(steps: list, paces: dict[str, PaceRange]) -> Totals:
    tot = Totals()
    for s in steps:
        if "repeat" in s:
            inner = Totals()
            for c in s["steps"]:
                inner.add(_step_totals(c, paces))
            tot.add(inner, s["repeat"])
        else:
            tot.add(_step_totals(s, paces))
    return tot


def fixed_totals(steps: list, paces: dict[str, PaceRange]) -> Totals:
    """Totals of everything except a fill step."""
    return steps_totals([s for s in steps if not s.get("fill")], paces)


def resolve_steps(steps: list, target_km: float | None, paces: dict[str, PaceRange],
                  min_fill_km: float = 0.5) -> list:
    """Return a deep copy with any fill step replaced by a concrete distance_m."""
    out = copy.deepcopy(steps)
    fill = [s for s in out if s.get("fill")]
    if not fill:
        return out
    if target_km is None:
        raise ValueError("fill step needs a target distance")
    rest = fixed_totals(out, paces).distance_km
    fill_km = max(min_fill_km, target_km - rest)
    s = fill[0]
    del s["fill"]
    s["distance_m"] = round(fill_km * 1000.0)
    return out

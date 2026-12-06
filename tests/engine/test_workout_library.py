import json

import pytest

from engine.pace_calculator import PaceRange
from engine.plan_generator import goal_paces
from engine.workout_library import (DEFAULT_DIR, fixed_totals, is_hard_target, load_library,
                                    parse_template, resolve_steps, steps_totals, target_pace)

PACES = goal_paces(50, "half")


def test_all_templates_load():
    lib = load_library()
    for tid in ("easy", "recovery", "long", "long_mp", "tempo", "cruise_intervals", "vo2_intervals",
                "reps", "hills", "progression", "race_pace", "time_trial", "race"):
        assert tid in lib
    assert lib["tempo"].hard and not lib["easy"].hard
    assert lib["long_mp"].allowed_for("marathon") and not lib["long_mp"].allowed_for("5k")


def test_variants_ordered_by_size():
    lib = load_library()
    for t in lib.values():
        if t.category != "quality":
            continue
        for goal in ("5k", "marathon"):
            sizes = [steps_totals(v.steps, PACES).hard_seconds for v in t.variants_for(goal)]
            assert sizes == sorted(sizes), t.id


def _tmpl(steps, **kw):
    return {"id": "x", "name": "X", "category": "quality", "variants": [{"title": "X", "steps": steps}], **kw}


@pytest.mark.parametrize("steps", [
    [],
    [{"kind": "sprint", "distance_m": 100, "target": {"zone": "E"}}],
    [{"kind": "work", "target": {"zone": "E"}}],
    [{"kind": "work", "distance_m": 100, "duration_s": 10, "target": {"zone": "E"}}],
    [{"kind": "work", "distance_m": -1, "target": {"zone": "E"}}],
    [{"kind": "work", "distance_m": 100, "target": {"zone": "Z"}}],
    [{"kind": "work", "distance_m": 100, "target": {"effort": "flying"}}],
    [{"kind": "work", "distance_m": 100, "target": {}}],
    [{"repeat": 0, "steps": [{"kind": "work", "distance_m": 100, "target": {"zone": "E"}}]}],
    [{"repeat": 2, "steps": []}],
    [{"repeat": 2, "steps": [{"repeat": 2, "steps": []}]}],
    [{"repeat": 2, "steps": [{"kind": "work", "fill": True, "target": {"zone": "E"}}]}],
    [{"kind": "work", "fill": True, "target": {"zone": "E"}}, {"kind": "work", "fill": True, "target": {"zone": "E"}}],
])
def test_parse_rejects_bad_steps(steps):
    with pytest.raises(ValueError):
        parse_template(_tmpl(steps))


def test_parse_rejects_bad_template():
    with pytest.raises(ValueError):
        parse_template({"id": "x"})
    with pytest.raises(ValueError):
        parse_template(_tmpl([{"kind": "work", "distance_m": 1, "target": {"zone": "E"}}], category="nap"))
    with pytest.raises(ValueError):
        parse_template({"id": "x", "name": "X", "category": "easy", "variants": []})


def test_load_library_errors(tmp_path):
    with pytest.raises(ValueError):
        load_library(tmp_path)
    t = _tmpl([{"kind": "work", "distance_m": 100, "target": {"zone": "E"}}])
    (tmp_path / "a.json").write_text(json.dumps(t))
    (tmp_path / "b.json").write_text(json.dumps(t))
    with pytest.raises(ValueError):
        load_library(tmp_path)


def test_resolve_fill_hits_target_distance():
    lib = load_library()
    steps = resolve_steps(lib["easy"].variants[1].steps, 10.0, PACES)
    assert steps_totals(steps, PACES).distance_km == pytest.approx(10.0, abs=0.01)
    assert "fill" not in steps[0]
    # original template untouched
    assert lib["easy"].variants[1].steps[0]["fill"] is True


def test_resolve_without_target_errors():
    lib = load_library()
    with pytest.raises(ValueError):
        resolve_steps(lib["easy"].variants[0].steps, None, PACES)
    with pytest.raises(ValueError):
        steps_totals(lib["easy"].variants[0].steps, PACES)


def test_resolve_no_fill_is_copy():
    lib = load_library()
    s = resolve_steps(lib["tempo"].variants[0].steps, None, PACES)
    assert s == lib["tempo"].variants[0].steps and s is not lib["tempo"].variants[0].steps


def test_totals_and_hardness():
    lib = load_library()
    tempo = lib["tempo"].variants[0]  # 1mi wu + 12 min T + 1mi cd
    tot = steps_totals(tempo.steps, PACES)
    assert tot.hard_seconds == pytest.approx(12 * 60)
    assert fixed_totals(tempo.steps, PACES).distance_km == pytest.approx(tot.distance_km)
    assert is_hard_target({"zone": "T"}) and is_hard_target({"effort": "hill"})
    assert not is_hard_target({"zone": "E"}) and not is_hard_target({"effort": "jog"})


def test_target_pace_efforts():
    assert target_pace({"effort": "jog"}, PACES).fast == PACES["E"].slow
    assert target_pace({"effort": "all-out"}, PACES) == PACES["I"]
    assert target_pace({"effort": "hill"}, PACES).mid > PACES["T"].mid
    with pytest.raises(ValueError):
        target_pace({"effort": "nap"}, PACES)


def test_default_dir_exists():
    assert DEFAULT_DIR.is_dir()

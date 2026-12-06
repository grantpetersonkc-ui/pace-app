import pytest
from hypothesis import given, strategies as st

from engine.pace_calculator import vdot_from_race
from engine.race_predictor import RACE_DISTANCES_M, predict, predict_time_from_vdot, riegel


def test_predict_roundtrip_reference():
    v = vdot_from_race(5000, 1200)
    assert predict_time_from_vdot(v, 5000) == pytest.approx(1200, abs=1)


@given(st.sampled_from(list(RACE_DISTANCES_M.values())), st.floats(min_value=30, max_value=75))
def test_predict_inverse_property(dist, vdot):
    t = predict_time_from_vdot(vdot, dist)
    assert vdot_from_race(dist, t) == pytest.approx(vdot, abs=0.01)


def test_longer_race_takes_longer():
    ts = [predict_time_from_vdot(50, d) for d in sorted(RACE_DISTANCES_M.values())]
    assert ts == sorted(ts)


def test_riegel():
    assert riegel(1200, 5000, 10000) == pytest.approx(1200 * 2 ** 1.06)
    with pytest.raises(ValueError):
        riegel(0, 5000, 10000)


def test_predict_disagreement_flag():
    v = vdot_from_race(5000, 1200)
    close = predict(v, 10000, reference=(5000, 1200))
    assert close.riegel_time_s is not None and close.disagree is False
    # a reference race from a different fitness level disagrees by more than 3 %
    far = predict(v, 10000, reference=(5000, 1500))
    assert far.disagree is True
    assert far.as_dict()["disagree"] is True
    assert predict(v, 10000).riegel_time_s is None


def test_predict_errors():
    with pytest.raises(ValueError):
        predict_time_from_vdot(50, 0)
    with pytest.raises(ValueError):
        predict_time_from_vdot(1, 5000)

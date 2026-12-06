import json

from engine.bridge import call

from .test_app import ONBOARD


def test_bridge_roundtrip():
    s = json.loads(call("onboard", json.dumps({"state": None, "body": ONBOARD, "today": "2026-12-06"})))["ok"]
    t = json.loads(call("today_view", json.dumps({"state": s, "today": "2026-12-07"})))["ok"]
    assert t["workout"]["date"] == "2026-12-07"


def test_bridge_errors():
    assert "unknown" in json.loads(call("__import__", "{}"))["error"]
    assert json.loads(call("workout_view", json.dumps({"state": None, "workout_id": 1})))["error"]
    err = json.loads(call("onboard", json.dumps({"state": None, "body": dict(ONBOARD, race_date="2027-01-01"),
                                                 "today": "2026-12-06"})))["error"]
    assert "weeks" in err
    assert json.loads(call("defaults", ""))["ok"]["units"] == "mi"

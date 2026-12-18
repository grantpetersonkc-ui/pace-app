import json
from datetime import date, timedelta

import pytest

from engine import app as App
from engine.units import KM_PER_MI

TODAY = date(2026, 12, 6)  # Sunday; plans start Monday Dec 7
ONBOARD = {
    "units": "mi", "goal": "half", "race_date": "2027-03-14", "weekly": 25, "longest_run": 8,
    "runs_per_week": 4, "long_run_day": 5, "rest_days": [6], "experience": "intermediate",
    "fitness": {"distance": "10k", "time": "48:00"},
}


@pytest.fixture
def state():
    return App.onboard(App.empty_state(), ONBOARD, TODAY)


def workouts(state):
    return state["plan"]["workouts"]


def test_state_is_json_roundtrippable(state):
    again = json.loads(json.dumps(state))
    assert App.plan_view(again) == App.plan_view(state)


def test_onboarding_creates_plan(state):
    assert App.status(state) == {"onboarded": True, "has_plan": True}
    assert App.status(App.empty_state()) == {"onboarded": False, "has_plan": False}
    plan = App.plan_view(state)
    assert plan["goal"] == "half" and plan["race_date"] == "2027-03-14" and plan["start"] == "2026-12-07"
    assert len(plan["weeks"]) == 14
    assert {p["zone"] for p in plan["paces"]} == {"E", "M", "T", "I", "R", "RP"}
    last = plan["weeks"][-1]["workouts"][-1]
    assert last["category"] == "race" and last["date"] == "2027-03-14"
    assert state["changes"][0]["what"] == "Plan created"


def test_onboarding_validation():
    with pytest.raises(App.AppError, match="weeks"):
        App.onboard(App.empty_state(), dict(ONBOARD, race_date="2027-01-01"), TODAY)
    with pytest.raises(App.AppError):
        App.onboard(App.empty_state(), dict(ONBOARD, fitness={"distance": "5k", "time": "abc"}), TODAY)
    with pytest.raises(App.AppError):
        App.onboard(App.empty_state(), dict(ONBOARD, fitness={"distance": "3k", "time": "12:00"}), TODAY)
    with pytest.raises(App.AppError):
        App.onboard(App.empty_state(), dict(ONBOARD, runs_per_week=9), TODAY)


def test_estimate_schedules_time_trial_and_logging_it_resets_paces():
    s = App.onboard(App.empty_state(), dict(ONBOARD, fitness={"distance": "5k", "time": "25:00", "is_estimate": True}), TODAY)
    assert App.profile_view(s)["vdot_confidence"] == "low"
    tt = next(w for w in workouts(s) if w["template_id"] == "time_trial")
    view = App.workout_view(s, tt["id"])
    old_vdot = s["plan"]["vdot"]
    # run the time trial faster than the estimate (whole session incl. warm-up as one log)
    r = App.log_run(s, {"date": tt["date"], "distance": view["distance"], "duration": "45:00",
                        "rpe": 9, "feel": "ok"}, date.fromisoformat(tt["date"]))
    s2 = r["state"]
    assert r["matched"]["id"] == tt["id"] and r["decision"]["action"] == "reset"
    assert s2["plan"]["vdot"] != old_vdot
    assert App.profile_view(s2)["vdot_confidence"] == "high"


def test_maintenance_plan():
    s = App.onboard(App.empty_state(), dict(ONBOARD, goal="maintenance", race_date=None, plan_weeks=8), TODAY)
    p = App.plan_view(s)
    assert p["race_date"] is None and len(p["weeks"]) == 8


def test_today_view(state):
    t = App.today_view(state, TODAY)
    assert t["workout"] is None and t["next"]["date"] >= "2026-12-07"
    assert t["race"]["days"] == (date(2027, 3, 14) - TODAY).days
    d = date.fromisoformat(t["next"]["date"])
    t = App.today_view(state, d)
    assert t["workout"]["steps"] and t["week"]["index"] == 1 and t["week"]["done"] == 0
    assert t["checkin"] is None


def test_workout_detail(state):
    q = next(w for w in workouts(state) if w["category"] == "quality")
    d = App.workout_view(state, q["id"])
    assert d["description"] and d["steps"] and d["run"] is None
    with pytest.raises(App.AppError):
        App.workout_view(state, 999999)


def test_units_switch(state):
    mi = App.plan_view(state)
    km = App.plan_view(App.set_units(state, "km"))
    assert km["units"] == "km" and km["weeks"][2]["distance"] > mi["weeks"][2]["distance"] * 1.5
    with pytest.raises(App.AppError):
        App.set_units(state, "yd")


def test_move_warns_swaps_and_refuses(state):
    plan = App.plan_view(state)
    wk = plan["weeks"][5]
    q = next(w for w in wk["workouts"] if w["category"] == "quality")
    lr = next(w for w in wk["workouts"] if w["category"] == "long")
    easy = next(w for w in wk["workouts"] if not w["hard"])
    before_long = (date.fromisoformat(lr["date"]) - timedelta(days=1)).isoformat()
    r = App.move_workout(state, q["id"], before_long, True)
    assert not r["moved"] and any("Back-to-back" in x for x in r["warnings"]) and r["state"] is state
    r = App.move_workout(state, easy["id"], q["date"], False)
    s2 = r["state"]
    assert r["moved"]
    assert App.workout_view(s2, easy["id"])["date"] == q["date"]
    assert App.workout_view(s2, q["id"])["date"] == easy["date"] and App.workout_view(s2, q["id"])["moved"]
    # original untouched (pure)
    assert App.workout_view(state, easy["id"])["date"] == easy["date"]
    with pytest.raises(App.AppError, match="own week"):
        App.move_workout(state, easy["id"], (date.fromisoformat(wk["start"]) + timedelta(days=9)).isoformat(), False)
    race = plan["weeks"][-1]["workouts"][-1]
    with pytest.raises(App.AppError):
        App.move_workout(state, race["id"], plan["weeks"][-1]["start"], False)
    with pytest.raises(App.AppError):
        App.move_workout(state, 999999, q["date"], False)


def test_race_result_updates_paces(state):
    s2 = App.race_result(state, "5k", "20:00", TODAY)
    t_before = next(p for p in App.plan_view(state)["paces"] if p["zone"] == "T")["fast"]
    t_after = next(p for p in App.plan_view(s2)["paces"] if p["zone"] == "T")["fast"]
    assert t_after < t_before
    assert "faster" in s2["changes"][0]["reason"]
    with pytest.raises(App.AppError):
        App.race_result(state, "5k", "x", TODAY)


def test_regenerate(state):
    s2 = App.regenerate(state, {"runs_per_week": 3, "goal": "10k"}, TODAY)
    p = App.plan_view(s2)
    assert p["goal"] == "10k" and p["vdot"] == App.plan_view(state)["vdot"]
    assert all(len([w for w in wk["workouts"] if w["category"] != "race"]) <= 3 for wk in p["weeks"])
    s3 = App.regenerate(s2, {"goal": "maintenance", "plan_weeks": 10}, TODAY)
    assert App.plan_view(s3)["race_date"] is None
    with pytest.raises(App.AppError):
        App.regenerate(state, {"rest_days": [0, 1, 2, 3, 4], "runs_per_week": 6}, TODAY)
    with pytest.raises(App.AppError):
        App.regenerate(App.empty_state(), {}, TODAY)


def test_predictions(state):
    p = App.predictions(state)
    assert [x["distance"] for x in p] == ["5k", "10k", "half", "marathon"]
    assert p[1]["time"].startswith(("47:", "48:"))


def _log(state, w, today=None, **kw):
    v = App.workout_view(state, w["id"])
    body = {"date": w["date"], "distance": v["distance"], "duration": v["duration"]}
    body.update(kw)
    return App.log_run(state, body, today or date.fromisoformat(w["date"]))


def test_log_run_matches_and_marks_completed_or_partial(state):
    easy = next(w for w in workouts(state) if w["category"] == "easy")
    r = _log(state, easy, rpe=4, feel="great")
    s2 = r["state"]
    assert r["matched"]["id"] == easy["id"] and r["matched"]["status"] == "completed"
    assert App.workout_view(s2, easy["id"])["run"]["rpe"] == 4
    other = next(w for w in workouts(s2) if w["category"] == "easy" and w["id"] != easy["id"])
    v = App.workout_view(s2, other["id"])
    r = App.log_run(s2, {"date": other["date"], "distance": v["distance"] * 0.8, "duration": "30:00"},
                    date.fromisoformat(other["date"]))
    assert r["matched"]["status"] == "partial"
    # an unrelated extra run is saved but not matched
    r2 = App.log_run(r["state"], {"date": "2026-12-06", "distance": 3, "duration": "27:00"}, TODAY)
    assert r2["matched"] is None and len(App.runs_view(r2["state"])) == 3


def test_log_run_validation(state):
    for bad in ({"date": "2026-12-06", "distance": 0, "duration": "20:00"},
                {"date": "2026-12-06", "distance": 3, "duration": "nope"},
                {"date": "2027-12-06", "distance": 3, "duration": "20:00"},
                {"date": "2026-12-06", "distance": 3, "duration": "20:00", "rpe": 11},
                {"date": "2026-12-06", "distance": 3, "duration": "20:00", "feel": "meh"},
                {"distance": 3, "duration": "20:00"}):
        with pytest.raises(App.AppError):
            App.log_run(state, bad, TODAY)


def test_checkin_prompt_and_delete(state):
    easy = next(w for w in workouts(state) if w["category"] == "easy")
    d = date.fromisoformat(easy["date"])
    s2 = _log(state, easy)["state"]
    t = App.today_view(s2, d)
    assert t["checkin"] and t["checkin"]["workout_id"] == easy["id"]
    run_id = t["checkin"]["id"]
    s3 = App.checkin(s2, run_id, 5, "ok", d)["state"]
    assert App.today_view(s3, d)["checkin"] is None
    with pytest.raises(App.AppError):
        App.checkin(s2, run_id, 0, "ok", d)
    s4 = App.delete_run(s3, run_id)
    assert App.workout_view(s4, easy["id"])["status"] == "planned" and App.runs_view(s4) == []
    with pytest.raises(App.AppError):
        App.delete_run(s4, run_id)


def test_three_good_quality_sessions_speed_up_paces(state):
    s = state
    qs = [w for w in sorted(workouts(s), key=lambda w: w["date"]) if w["category"] == "quality"
          and w["template_id"] != "time_trial"][:3]
    for w in qs:
        v = App.workout_view(s, w["id"])
        fast = int(v["seconds"] * 0.9)
        r = App.log_run(s, {"date": w["date"], "distance": v["distance"],
                            "duration": f"{fast // 3600}:{fast % 3600 // 60:02d}:{fast % 60:02d}",
                            "rpe": 7, "feel": "great"}, date.fromisoformat(w["date"]))
        s = r["state"]
    assert r["decision"]["action"] == "bump"
    assert s["plan"]["vdot"] == pytest.approx(state["plan"]["vdot"] + 0.5)
    assert "sped up" in s["changes"][0]["reason"]


def test_struggling_holds_then_eases(state):
    s = state
    qs = [w for w in sorted(workouts(s), key=lambda w: w["date"]) if w["category"] == "quality"][:3]
    actions = []
    for w in qs:
        v = App.workout_view(s, w["id"])
        slow = int(v["seconds"] * 1.25)
        r = App.log_run(s, {"date": w["date"], "distance": v["distance"],
                            "duration": f"{slow // 3600}:{slow % 3600 // 60:02d}:{slow % 60:02d}",
                            "rpe": 9, "feel": "rough"}, date.fromisoformat(w["date"]))
        s = r["state"]
        actions.append(r["decision"]["action"] if r["decision"] else None)
    assert actions == [None, "hold", "ease"]
    assert s["plan"]["vdot"] == pytest.approx(state["plan"]["vdot"] - 0.5)


def test_mark_missed(state):
    first = sorted(workouts(state), key=lambda w: w["date"])[0]
    later = date.fromisoformat(first["date"]) + timedelta(days=3)
    s2 = App.mark_missed(state, later)
    assert App.workout_view(s2, first["id"])["status"] == "missed"
    assert App.mark_missed(state, TODAY) is state
    assert App.mark_missed(App.empty_state(), TODAY)["plan"] is None


def test_parse_screenshot_view():
    text = "December 5, 2026\nDistance 5.02 mi Moving Time 41:25 Pace 8:15 /mi Avg Heart Rate 152 bpm"
    v = App.parse_screenshot(text, TODAY, "mi")
    assert v == {"date": "2026-12-05", "date_found": True, "distance": 5.02, "duration": "41:25",
                 "avg_hr": 152, "found": ["distance", "duration", "avg_hr"]}
    v = App.parse_screenshot("nothing here", TODAY, "km")
    assert v["date"] == "2026-12-06" and v["found"] == []


def test_migrate():
    assert App.migrate(None)["version"] == 1
    with pytest.raises(App.AppError):
        App.migrate({"version": 99})
    with pytest.raises(App.AppError):
        App.profile_view(App.empty_state())
    assert App.defaults()["long_run_day"] == 5


def test_about_you_saved_and_shapes_plan():
    s = App.onboard(App.empty_state(), dict(ONBOARD, age=56, weight_kg="72.4", injuries=["achilles", "bogus"],
                                            injured_now=False), TODAY)
    prof = App.profile_view(s)
    assert prof["age"] == 56 and prof["weight_kg"] == 72.4 and prof["injuries"] == ["achilles"]
    notes = App.plan_view(s)["adjustments"]
    assert any("7%" in n for n in notes) and any("hill" in n.lower() for n in notes)
    assert all(w["template_id"] != "hills" for w in s["plan"]["workouts"])
    # nothing filled in: no adjustments
    assert App.plan_view(App.onboard(App.empty_state(), ONBOARD, TODAY))["adjustments"] == []


def test_about_you_editable_and_validated(state):
    s = App.regenerate(state, {"injured_now": True}, TODAY)
    assert App.profile_view(s)["injured_now"] is True
    assert any("checked" in n for n in App.plan_view(s)["adjustments"])
    with pytest.raises(App.AppError):
        App.regenerate(state, {"age": 7}, TODAY)
    with pytest.raises(App.AppError):
        App.regenerate(state, {"weight_kg": "heavy"}, TODAY)

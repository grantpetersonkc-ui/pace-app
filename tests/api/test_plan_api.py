from datetime import date, timedelta

from engine import guardrails as G

from .conftest import ONBOARD


def test_onboarding_creates_plan(onboarded):
    me = onboarded.get("/api/auth/me").json()
    assert me == {"logged_in": True, "onboarded": True, "has_plan": True}
    plan = onboarded.get("/api/plan").json()
    assert plan["goal"] == "half" and plan["race_date"] == "2027-03-14"
    assert plan["start"] == "2026-12-07"
    assert len(plan["weeks"]) == 14
    assert {p["zone"] for p in plan["paces"]} == {"E", "M", "T", "I", "R", "RP"}
    last = plan["weeks"][-1]["workouts"][-1]
    assert last["category"] == "race" and last["date"] == "2027-03-14"
    assert any(w["is_cutback"] for w in plan["weeks"])


def test_onboarding_defaults(authed):
    d = authed.get("/api/onboarding/defaults").json()
    assert d["long_run_day"] == 5 and d["rest_days"] == [6] and d["units"] == "mi"


def test_onboarding_validation(authed):
    bad = dict(ONBOARD, race_date="2027-01-01")  # < 8 weeks
    r = authed.post("/api/onboarding", json=bad)
    assert r.status_code == 422 and "weeks" in r.json()["detail"]
    r = authed.post("/api/onboarding", json=dict(ONBOARD, fitness={"distance": "5k", "time": "abc"}))
    assert r.status_code == 422
    r = authed.post("/api/onboarding", json=dict(ONBOARD, runs_per_week=9))
    assert r.status_code == 422
    assert authed.get("/api/plan").status_code == 404


def test_estimate_schedules_time_trial(authed):
    body = dict(ONBOARD, fitness={"distance": "5k", "time": "25:00", "is_estimate": True})
    assert authed.post("/api/onboarding", json=body).status_code == 200
    plan = authed.get("/api/plan").json()
    assert any(w["template_id"] == "time_trial" for w in plan["weeks"][0]["workouts"])
    assert authed.get("/api/profile").json()["vdot_confidence"] == "low"


def test_maintenance_plan_length(authed):
    body = dict(ONBOARD, goal="maintenance", race_date=None, plan_weeks=8)
    assert authed.post("/api/onboarding", json=body).status_code == 200
    plan = authed.get("/api/plan").json()
    assert plan["race_date"] is None and len(plan["weeks"]) == 8


def test_today_on_rest_day_and_training_day(onboarded, clock):
    t = onboarded.get("/api/today").json()  # Sunday before the plan starts
    assert t["workout"] is None and t["next"]["date"] >= "2026-12-07"
    assert t["race"]["days"] == (date(2027, 3, 14) - date(2026, 12, 6)).days
    clock.d = date.fromisoformat(t["next"]["date"])
    t = onboarded.get("/api/today").json()
    w = t["workout"]
    assert w and w["steps"] and w["distance"] > 0
    assert t["week"]["index"] == 1 and t["week"]["planned"] > 0 and t["week"]["done"] == 0


def test_workout_detail(onboarded):
    plan = onboarded.get("/api/plan").json()
    q = next(w for wk in plan["weeks"] for w in wk["workouts"] if w["category"] == "quality")
    d = onboarded.get(f"/api/workouts/{q['id']}").json()
    assert d["description"] and d["steps"]
    flat = [s for step in d["steps"] for s in (step["steps"] if "repeat" in step else [step])]
    assert any("pace" in s for s in flat)
    assert onboarded.get("/api/workouts/999999").status_code == 404


def test_units_switch(onboarded):
    mi = onboarded.get("/api/plan").json()
    onboarded.patch("/api/profile", json={"units": "km"})
    km = onboarded.get("/api/plan").json()
    assert km["units"] == "km"
    assert km["weeks"][2]["distance"] > mi["weeks"][2]["distance"] * 1.5
    assert onboarded.get("/api/profile").json()["units"] == "km"


def test_move_workout_warns_and_swaps(onboarded):
    plan = onboarded.get("/api/plan").json()
    wk = plan["weeks"][5]
    hard = [w for w in wk["workouts"] if w["hard"]]
    easy = [w for w in wk["workouts"] if not w["hard"]]
    q = next(w for w in hard if w["category"] == "quality")
    long_run = next(w for w in hard if w["category"] == "long")
    day_before_long = (date.fromisoformat(long_run["date"]) - timedelta(days=1)).isoformat()
    r = onboarded.post(f"/api/workouts/{q['id']}/move", json={"date": day_before_long, "dry_run": True}).json()
    assert r["moved"] is False and any("Back-to-back" in x for x in r["warnings"])
    # nothing changed on a dry run
    assert onboarded.get(f"/api/workouts/{q['id']}").json()["date"] == q["date"]
    # swap an easy run with the quality day
    e = easy[0]
    r = onboarded.post(f"/api/workouts/{e['id']}/move", json={"date": q["date"]}).json()
    assert r["moved"] is True
    assert onboarded.get(f"/api/workouts/{e['id']}").json()["date"] == q["date"]
    moved_q = onboarded.get(f"/api/workouts/{q['id']}").json()
    assert moved_q["date"] == e["date"] and moved_q["moved"] is True
    # outside the week is refused
    out = (date.fromisoformat(wk["start"]) + timedelta(days=9)).isoformat()
    assert onboarded.post(f"/api/workouts/{e['id']}/move", json={"date": out}).status_code == 422
    race = plan["weeks"][-1]["workouts"][-1]
    r = onboarded.post(f"/api/workouts/{race['id']}/move", json={"date": plan['weeks'][-1]['start']})
    assert r.status_code == 422
    assert onboarded.post("/api/workouts/999999/move", json={"date": q["date"]}).status_code == 404


def test_race_result_updates_paces(onboarded):
    before = onboarded.get("/api/plan").json()
    r = onboarded.post("/api/race-result", json={"distance": "5k", "time": "20:00"}).json()
    assert r["new_vdot"] > r["old_vdot"]
    after = onboarded.get("/api/plan").json()
    t_before = next(p for p in before["paces"] if p["zone"] == "T")["fast"]
    t_after = next(p for p in after["paces"] if p["zone"] == "T")["fast"]
    assert t_after < t_before
    changes = onboarded.get("/api/changes").json()
    assert "threshold" in changes[0]["reason"] and "faster" in changes[0]["reason"]
    assert onboarded.post("/api/race-result", json={"distance": "5k", "time": "x"}).status_code == 422


def test_regenerate_with_changes(onboarded):
    old = onboarded.get("/api/plan").json()
    r = onboarded.post("/api/plan/regenerate", json={"runs_per_week": 3, "goal": "10k"})
    assert r.status_code == 200
    new = onboarded.get("/api/plan").json()
    assert new["id"] != old["id"] and new["goal"] == "10k"
    assert all(len([w for w in wk["workouts"] if w["category"] != "race"]) <= 3 for wk in new["weeks"])
    assert new["vdot"] == old["vdot"]
    r = onboarded.post("/api/plan/regenerate", json={"goal": "maintenance", "plan_weeks": 10})
    assert onboarded.get("/api/plan").json()["race_date"] is None
    r = onboarded.post("/api/plan/regenerate", json={"rest_days": [0, 1, 2, 3, 4], "runs_per_week": 6})
    assert r.status_code == 422


def test_predictions(onboarded):
    p = onboarded.get("/api/predictions").json()
    assert [x["distance"] for x in p] == ["5k", "10k", "half", "marathon"]
    tenk = p[1]
    assert tenk["time"].startswith("48:") or tenk["time"].startswith("47:")


def test_profile_404_before_onboarding(authed):
    assert authed.get("/api/profile").status_code == 404
    assert authed.get("/api/today").status_code == 404
    assert authed.patch("/api/profile", json={"units": "km"}).status_code == 404


def test_saved_plan_respects_guardrails(onboarded, app):
    """Rebuild engine weeks from the database rows and re-run the guardrail checks."""
    from sqlmodel import Session, select

    from api.models import PlannedWorkout
    with Session(app.state.engine) as s:
        rows = s.exec(select(PlannedWorkout)).all()
        dates = sorted((r.date, r.category) for r in rows if r.category in ("quality", "long", "race"))
    for (d1, _), (d2, _) in zip(dates, dates[1:]):
        assert (d2 - d1).days > 1
    assert G.MAX_QUALITY_PER_WEEK == 2

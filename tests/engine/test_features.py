import json
from datetime import date, timedelta

import pytest

from engine import app as App
from engine import bridge
from engine import features as F

TODAY = date(2026, 12, 6)  # Sunday; plan starts Monday Dec 7
ONBOARD = {
    "units": "mi", "goal": "half", "race_date": "2027-03-14", "weekly": 25, "longest_run": 8,
    "runs_per_week": 4, "long_run_day": 5, "rest_days": [6], "experience": "intermediate",
    "fitness": {"distance": "10k", "time": "48:00"},
}


@pytest.fixture
def state():
    return App.onboard(App.empty_state(), ONBOARD, TODAY)


def ws(state):
    return sorted(state["plan"]["workouts"], key=lambda w: w["date"])


def first(state, category):
    return next(w for w in ws(state) if w["category"] == category)


def day(s):
    return date.fromisoformat(s)


# ------------------------------------------------------------------ ease off

def test_sick_turns_window_into_shorter_easy_runs(state):
    start = day(state["plan"]["start"])
    preview = F.ease_off(state, "sick", 5, start, dry_run=True)
    assert preview["state"] is state and preview["changes"]
    out = F.ease_off(state, "sick", 5, start, dry_run=False)
    window = [w for w in ws(out["state"]) if start <= day(w["date"]) <= start + timedelta(days=4)]
    paces = F._paces(out["state"])
    for w in window:
        assert w["category"] == "easy"
        before = next(x for x in ws(state) if x["id"] == w["id"])
        assert F._km(w, paces) <= max(F._km(before, paces), 2.4) + 1e-6
    assert out["state"]["changes"][0]["what"] == "Not feeling 100%"


def test_sick_days_are_limited(state):
    with pytest.raises(App.AppError):
        F.ease_off(state, "sick", 10, TODAY)


def test_trip_skips_window_and_ramps_back(state):
    start = day(state["plan"]["start"])
    out = F.ease_off(state, "trip", 14, start, dry_run=False)["state"]
    window = [w for w in ws(out) if start <= day(w["date"]) <= start + timedelta(days=13)]
    assert window and all(w["status"] == "skipped" for w in window)
    after = [w for w in ws(out) if start + timedelta(days=14) <= day(w["date"]) <= start + timedelta(days=27)]
    assert after and all(w["category"] in ("easy", "long") for w in after)


# ------------------------------------------------------------------ swaps

def test_swap_options_for_quality(state):
    q = first(state, "quality")
    ids = [o["id"] for o in F.swap_options(state, q["id"])]
    assert ids[0] == "treadmill" and "shorter" in ids and "easy" in ids
    assert "mph" in F.swap_options(state, q["id"])[0]["sub"]


def test_swap_easy_moves_quality_to_a_safe_day_or_drops_it(state):
    q = first(state, "quality")
    out = F.swap_workout(state, q["id"], "easy", TODAY)["state"]
    w = next(x for x in out["plan"]["workouts"] if x["id"] == q["id"])
    assert w["category"] == "easy"
    same_week = [x for x in out["plan"]["workouts"] if x["week"] == q["week"]]
    quality_count = sum(1 for x in same_week if x["category"] == "quality")
    before = sum(1 for x in state["plan"]["workouts"] if x["week"] == q["week"] and x["category"] == "quality")
    assert quality_count in (before, before - 1)
    # never two hard days in a row
    days = sorted((day(x["date"]), x["category"]) for x in same_week)
    for (d1, c1), (d2, c2) in zip(days, days[1:]):
        assert not ((d2 - d1).days == 1 and c1 in App.HARD and c2 in App.HARD and c1 != "long" and c2 != "long")


def test_swap_shorter_and_treadmill(state):
    q = first(state, "quality")
    paces = F._paces(state)
    short = F.swap_workout(state, q["id"], "shorter", TODAY)["state"]
    sw = next(x for x in short["plan"]["workouts"] if x["id"] == q["id"])
    assert F._km(sw, paces) < F._km(q, paces)
    tm = F.swap_workout(state, q["id"], "treadmill", TODAY)["state"]
    assert App.workout_view(tm, q["id"])["treadmill"] is True


def test_swap_rejects_done_workouts(state):
    q = first(state, "quality")
    done = App.log_run(state, {"date": q["date"], "distance": App.workout_view(state, q["id"])["distance"],
                               "duration": "50:00"}, day(q["date"]))["state"]
    with pytest.raises(App.AppError):
        F.swap_workout(done, q["id"], "easy", day(q["date"]))


# ------------------------------------------------------------------ missed

def test_missed_view_skip_and_run_today(state):
    w = ws(state)[0]
    later = day(w["date"]) + timedelta(days=2)
    missed = App.mark_missed(state, later)
    view = F.missed_view(missed, later)
    assert view and view["workout"]["id"] == w["id"] and view["week_without"] < view["week_planned"]
    skipped = F.skip_workout(missed, w["id"], later)
    assert F.missed_view(skipped, later) is None
    assert next(x for x in skipped["plan"]["workouts"] if x["id"] == w["id"])["status"] == "skipped"
    if view["can_run_today"]:
        moved = F.run_missed_today(missed, w["id"], later)
        mw = next(x for x in moved["plan"]["workouts"] if x["id"] == w["id"])
        assert mw["date"] == later.isoformat() and mw["status"] == "planned"


# ------------------------------------------------------------------ recap / load / progress

def _log_week(state, week_index):
    for w in [x for x in ws(state) if x["week"] == week_index and x["category"] != "race"]:
        v = App.workout_view(state, w["id"])
        state = App.log_run(state, {"date": w["date"], "distance": v["distance"], "duration": v["duration"],
                                    "rpe": 5, "feel": "ok"}, day(w["date"]))["state"]
    return state


def test_week_recap_after_logging(state):
    s = _log_week(state, 1)
    after = day(state["plan"]["start"]) + timedelta(days=8)
    recap = F.week_recap(s, None, after)
    assert recap["index"] == 1 and recap["runs"] == recap["workouts"] and recap["completed"] == recap["workouts"]
    assert abs(recap["done"] - recap["planned"]) < 0.6
    assert recap["next"]["index"] == 2 and recap["avg_rpe"] == 5


def test_load_and_progress_views(state):
    s = _log_week(state, 1)
    s = _log_week(s, 2)
    today = day(state["plan"]["start"]) + timedelta(days=15)
    load = F.load_view(s, today)
    assert load["ratio"] and load["zone"] in ("low", "safe", "high") and load["checks"]
    prog = F.progress_view(s, today)
    assert prog["runs"] == len(s["runs"]) and prog["weeks"] and prog["history"]


# ------------------------------------------------------------------ race

def test_race_plan_adds_up(state):
    plan = F.race_plan(state, "1:45:00", "negative")
    assert plan["rows"][-1]["clock"] == "1:45:00"
    assert len(plan["rows"]) == 14  # 13 miles + the last 0.1
    even = F.race_plan(state, None, "even")
    assert even["target"] == even["predicted"]


def test_record_race_and_next_plan(state):
    s = F.set_goal(state, {"goal_time": "1:50:00"}, TODAY)
    out = F.record_race(s, "half", "1:45:00", TODAY)
    assert out["after"] > out["before"] and out["beat_goal"] is True and out["goal_diff"] == "5:00"
    assert out["state"]["races"][0]["time_s"] == 6300
    rec = F.next_plan(out["state"], "recover", TODAY)
    assert rec["plan"]["goal"] == "maintenance"
    early = [w for w in rec["plan"]["workouts"] if w["date"] < (TODAY + timedelta(days=14)).isoformat()]
    assert all(w["category"] in ("easy", "recovery") for w in early)
    tenk = F.next_plan(out["state"], "10k", TODAY)
    assert tenk["plan"]["goal"] == "10k"


def test_goal_preview(state):
    pv = F.goal_preview(state, {"race_date": "2027-04-04", "goal_time": "1:30:00"}, TODAY)
    assert pv["weeks_new"] > pv["weeks_now"] and pv["needed_vdot"] > pv["vdot"]
    assert any(not n["ok"] for n in pv["notes"])


# ------------------------------------------------------------------ shoes & history

def test_shoes_track_miles_by_default_category(state):
    s = F.add_shoe(state, "Daily trainer", 450, 100, ["easy", "long"])
    s = F.add_shoe(s, "Workout shoe", 400, 0, ["quality"])
    e = first(s, "easy")
    v = App.workout_view(s, e["id"])
    s = F.log_run(s, {"date": e["date"], "distance": v["distance"], "duration": v["duration"]}, day(e["date"]))["state"]
    shoes = F.shoes_view(s)
    daily = next(x for x in shoes if x["name"] == "Daily trainer")
    assert daily["distance"] == pytest.approx(100 + v["distance"], abs=0.05)
    assert next(x for x in shoes if x["name"] == "Workout shoe")["distance"] == 0
    hist = F.history_view(s)
    assert hist[0]["runs"][0]["shoe"] == "Daily trainer" and hist[0]["planned"]


def test_bridge_exposes_features(state):
    out = json.loads(bridge.call("swap_options", json.dumps({"state": state, "workout_id": first(state, "quality")["id"]})))
    assert "ok" in out and out["ok"][0]["id"] == "treadmill"
    bad = json.loads(bridge.call("nope", "{}"))
    assert "error" in bad


def test_start_today_makes_a_short_first_week():
    from datetime import date
    from engine import app as App
    body = {"units": "mi", "goal": "half", "race_date": "2027-03-28", "weekly": 16, "longest_run": 7,
            "runs_per_week": 4, "long_run_day": 5, "rest_days": [1, 4, 6], "experience": "intermediate",
            "fitness": {"distance": "5k", "time": "27:30", "is_estimate": False}}
    thu = date(2026, 12, 17)
    later = App.onboard(None, body, thu)
    now = App.onboard(None, {**body, "start_today": True}, thu)
    assert later["plan"]["start"] == "2026-12-21"
    assert now["plan"]["start"] == "2026-12-14"            # week 1 = this week
    ws = now["plan"]["workouts"]
    assert ws and min(w["date"] for w in ws) >= "2026-12-17"  # nothing before today, so nothing 'missed'
    assert any(w["week"] == 1 for w in ws)                  # the rest of this week is still planned
    assert len(now["plan"]["weeks"]) == len(later["plan"]["weeks"]) + 1
    # marking missed the same day changes nothing
    assert all(w["status"] == "planned" for w in App.mark_missed(now, thu)["plan"]["workouts"])
    # on a Monday it's the same as the default
    mon = date(2026, 12, 21)
    assert App.onboard(None, {**body, "start_today": True}, mon)["plan"]["start"] == "2026-12-21"


def _started_midweek():
    from datetime import date
    from engine import app as App
    body = {"units": "mi", "goal": "half", "race_date": "2027-03-28", "weekly": 16, "longest_run": 7,
            "runs_per_week": 4, "long_run_day": 5, "rest_days": [1, 4, 6], "experience": "intermediate",
            "fitness": {"distance": "5k", "time": "27:30", "is_estimate": False}, "start_today": True}
    return App.onboard(None, body, date(2026, 12, 18))


def test_short_first_week_is_not_a_huge_jump():
    from datetime import date
    from engine import features as F
    s = _started_midweek()
    load = F.load_view(s, date(2026, 12, 23))           # week 2
    assert load["zone"] != "high"
    recap = F.week_recap(s, 1, date(2026, 12, 23))
    assert recap["short"] and recap["next"]["change_pct"] is None and recap["next"]["after_short_week"]


def test_every_missed_run_is_surfaced():
    from datetime import date
    from engine import app as App, features as F
    s = _started_midweek()
    s = App.mark_missed(s, date(2026, 12, 26))           # Mon/Wed/Thu of week 2 go unrun
    m = F.missed_view(s, date(2026, 12, 26))
    assert m["count"] >= 2
    assert m["workout"]["category"] == "quality"        # the workout leads, not just the latest
    assert len(m["others"]) == m["count"] - 1
    assert m["week_without"] < m["week_planned"]


def test_goal_preview_with_no_changes():
    from datetime import date
    from engine import features as F
    s = _started_midweek()
    pv = F.goal_preview(s, {"goal": "half", "race_date": "2027-03-28"}, date(2026, 12, 23))
    assert pv["unchanged"] and "Nothing to change" in pv["notes"][0]["text"]
    pv2 = F.goal_preview(s, {"goal": "10k", "race_date": "2027-03-28"}, date(2026, 12, 23))
    assert not pv2["unchanged"]


def test_run_insights_reads_the_run():
    from datetime import date
    from engine import features as F
    s = _started_midweek()
    # Saturday's long run: 5 mi, far quicker than easy pace, with pain logged
    s = F.log_run(s, {"date": "2026-12-19", "distance": 5, "duration": "45:00", "rpe": 6, "feel": "pain"}, date(2026, 12, 19))["state"]
    r = s["runs"][-1]
    ins = F.run_insights(s, r["id"], date(2026, 12, 19))
    kinds = {p["kind"] for p in ins["points"]}
    assert ins["headline"] == "Listen to your body" and ins["tone"] == "bad"
    assert {"pace", "feel"} <= kinds
    assert ins["next"] and ins["next_tip"] and ins["week"]["done"] == 5
    # an easy run in range reads as textbook
    s = F.log_run(s, {"date": "2026-12-21", "distance": 4.5, "duration": "52:00", "rpe": 3}, date(2026, 12, 21))["state"]
    ins2 = F.run_insights(s, s["runs"][-1]["id"], date(2026, 12, 21))
    assert ins2["headline"] == "Textbook easy run" and ins2["tone"] == "good"
    # a rest-day run is a bonus
    s = F.log_run(s, {"date": "2026-12-22", "distance": 2, "duration": "24:00"}, date(2026, 12, 22))["state"]
    assert F.run_insights(s, s["runs"][-1]["id"], date(2026, 12, 22))["headline"] == "Bonus miles"


def test_edit_run_rematches_and_keeps_the_check_in():
    from datetime import date
    from engine import features as F
    s = _started_midweek()
    s = F.log_run(s, {"date": "2026-12-19", "distance": 3, "duration": "35:00", "rpe": 4, "feel": "great"}, date(2026, 12, 19))["state"]
    rid = s["runs"][-1]["id"]
    out = F.edit_run(s, rid, {"date": "2026-12-19", "distance": 5, "duration": "57:00"}, date(2026, 12, 19))
    s2 = out["state"]
    new = next(r for r in s2["runs"] if r["id"] == out["run_id"])
    assert new["distance_km"] > 7.9 and new["rpe"] == 4 and new["feel"] == "great"
    assert len(s2["runs"]) == 1
    long_run = next(w for w in s2["plan"]["workouts"] if w["date"] == "2026-12-19")
    assert long_run["status"] == "completed"


def test_coach_next_is_from_today_for_old_runs():
    from datetime import date
    from engine import features as F
    s = _started_midweek()
    s = F.log_run(s, {"date": "2026-12-19", "distance": 5, "duration": "57:00"}, date(2026, 12, 19))["state"]
    ins = F.run_insights(s, s["runs"][-1]["id"], date(2026, 12, 26))
    assert ins["next"]["date"] >= "2026-12-26" and ins["next_label"] == "Coming up"


def test_workouts_say_why_they_matter():
    from datetime import date
    from engine import app as App
    s = _started_midweek()
    v = App._workout_view(s["plan"]["workouts"][0], s, detail=True)
    assert v["why"]


def test_workout_briefing_reads_the_context():
    from datetime import date
    from engine import features as F
    s = _started_midweek()
    ws = s["plan"]["workouts"]
    hills = next(w for w in ws if w["template_id"] == "hills")
    b = F.workout_briefing(s, hills["id"], date(2026, 12, 18))
    assert b["headline"] == "Power up" and b["focus"]
    assert any(p["kind"] == "warmup" for p in b["points"]) and any(p["kind"] == "first" for p in b["points"])
    # two hard check-ins before a workout suggest easier options
    q = next(w for w in ws if w["category"] == "quality" and w["date"] > "2026-12-25")
    day = date.fromisoformat(q["date"])
    from datetime import timedelta
    for k in (1, 2):
        s = F.log_run(s, {"date": (day - timedelta(days=k)).isoformat(), "distance": 3, "duration": "33:00", "rpe": 8, "feel": "rough"}, day)["state"]
    b2 = F.workout_briefing(s, q["id"], day)
    assert b2["adjust"] and b2["adjust"]["action"] == "swap"
    # pain recently means ease off
    s = F.log_run(s, {"date": (day - timedelta(days=1)).isoformat(), "distance": 2, "duration": "25:00", "rpe": 5, "feel": "pain"}, day)["state"]
    assert F.workout_briefing(s, q["id"], day)["adjust"]["action"] == "ease"


def test_runs_on_the_day_count_short_or_long():
    from datetime import date
    from engine import features as F
    s = _started_midweek()
    sat = next(w for w in s["plan"]["workouts"] if w["date"] == "2026-12-19")   # 5 mi long run
    s1 = F.log_run(s, {"date": "2026-12-19", "distance": 3, "duration": "35:00"}, date(2026, 12, 19))["state"]
    assert next(w for w in s1["plan"]["workouts"] if w["id"] == sat["id"])["status"] == "partial"
    s2 = F.log_run(s, {"date": "2026-12-19", "distance": 8, "duration": "1:30:00"}, date(2026, 12, 19))["state"]
    assert next(w for w in s2["plan"]["workouts"] if w["id"] == sat["id"])["status"] == "completed"
    s3 = F.log_run(s, {"date": "2026-12-19", "distance": 1, "duration": "11:00"}, date(2026, 12, 19))["state"]
    assert next(w for w in s3["plan"]["workouts"] if w["id"] == sat["id"])["status"] == "planned"


def test_points_and_levels():
    from datetime import date
    from engine import features as F
    s = _started_midweek()
    assert F.points_view(s, date(2026, 12, 18))["total"] == 0
    s = F.log_run(s, {"date": "2026-12-19", "distance": 5, "duration": "57:00", "rpe": 4, "feel": "great"}, date(2026, 12, 19))["state"]
    pv = F.points_view(s, date(2026, 12, 19))
    r = pv["runs"][str(s["runs"][-1]["id"])]
    labels = {i["label"] for i in r["items"]}
    assert {"Planned run done", "Long run finished", "Checked in"} <= labels
    # week 1 (just the long run) is now perfect
    assert any(b["label"].startswith("Perfect week") for b in pv["history"])
    assert pv["total"] == r["points"] + 100 and pv["streak"] == 1
    assert pv["level"]["name"] == "Starter" and pv["level"]["next"]["name"] == "Mover"
    # deleting the run takes its points away again
    from engine import app as App
    assert F.points_view(App.delete_run(s, s["runs"][-1]["id"]), date(2026, 12, 19))["total"] == 0
    # levels climb with points
    assert F._level(1000)["name"] == "Runner" and F._level(99999)["next"] is None


def test_skip_then_undo_upcoming_and_past(state):
    from engine import features as F
    wid = next(w["id"] for w in state["plan"]["workouts"] if w["status"] == "planned" and w["date"] > TODAY.isoformat())
    s = F.skip_workout(state, wid, TODAY)
    assert next(w for w in s["plan"]["workouts"] if w["id"] == wid)["status"] == "skipped"
    back = F.unskip_workout(s, wid, TODAY)
    assert next(w for w in back["plan"]["workouts"] if w["id"] == wid)["status"] == "planned"
    # undone after its day passed: it's a missed run again, not planned in the past
    from datetime import timedelta
    day = date.fromisoformat(next(w for w in s["plan"]["workouts"] if w["id"] == wid)["date"])
    late = F.unskip_workout(s, wid, day + timedelta(days=1))
    assert next(w for w in late["plan"]["workouts"] if w["id"] == wid)["status"] == "missed"
    with pytest.raises(Exception):
        F.unskip_workout(back, wid, TODAY)

from datetime import date

import pytest
from fastapi.testclient import TestClient

from api.config import Settings
from api.main import create_app

TODAY = date(2026, 12, 6)  # a Sunday; plans start Monday Dec 7


def make_settings(tmp_path, static_dir=None):
    return Settings(password="correct horse battery", secret_key="x" * 32, cookie_secure=False,
                    db_path=str(tmp_path / "pace.db"), backup_dir=str(tmp_path / "backups"),
                    timezone="America/Chicago", static_dir=str(static_dir or tmp_path / "nostatic"),
                    start_scheduler=False)


class Clock:
    def __init__(self, d):
        self.d = d

    def __call__(self):
        return self.d


@pytest.fixture
def clock():
    return Clock(TODAY)


@pytest.fixture
def app(tmp_path, clock):
    return create_app(make_settings(tmp_path), today_fn=clock)


@pytest.fixture
def client(app):
    with TestClient(app) as c:
        yield c


@pytest.fixture
def authed(client):
    r = client.post("/api/auth/login", json={"password": "correct horse battery"})
    assert r.status_code == 200
    return client


ONBOARD = {
    "units": "mi", "goal": "half", "race_date": "2027-03-14", "weekly": 25, "longest_run": 8,
    "runs_per_week": 4, "long_run_day": 5, "rest_days": [6], "experience": "intermediate",
    "fitness": {"distance": "10k", "time": "48:00"},
}


@pytest.fixture
def onboarded(authed):
    r = authed.post("/api/onboarding", json=ONBOARD)
    assert r.status_code == 200, r.text
    return authed

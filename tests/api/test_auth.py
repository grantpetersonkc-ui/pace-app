import time

import pytest

from api import auth
from api.config import Settings


def test_health_is_public(client):
    assert client.get("/api/health").json() == {"ok": True}


def test_api_requires_login(client):
    for path in ("/api/plan", "/api/today", "/api/profile", "/api/changes", "/api/predictions"):
        assert client.get(path).status_code == 401
    assert client.post("/api/onboarding", json={}).status_code == 401
    assert client.get("/api/auth/me").json() == {"logged_in": False}


def test_login_flow(client):
    assert client.post("/api/auth/login", json={"password": "nope"}).status_code == 401
    r = client.post("/api/auth/login", json={"password": "correct horse battery"})
    assert r.status_code == 200
    cookie = r.headers["set-cookie"]
    assert "HttpOnly" in cookie and "Max-Age=34560000" in cookie and "SameSite=lax" in cookie
    assert client.get("/api/auth/me").json() == {"logged_in": True, "onboarded": False, "has_plan": False}
    client.post("/api/auth/logout")
    assert client.get("/api/plan").status_code == 401


def test_login_rate_limit(client):
    for _ in range(5):
        assert client.post("/api/auth/login", json={"password": "bad"}).status_code == 401
    assert client.post("/api/auth/login", json={"password": "correct horse battery"}).status_code == 429


def test_tampered_or_expired_token():
    secret = "s" * 32
    tok = auth.make_token(secret)
    assert auth.verify_token(secret, tok)
    assert not auth.verify_token("other" * 8, tok)
    assert not auth.verify_token(secret, tok[:-2] + "aa")
    assert not auth.verify_token(secret, None)
    assert not auth.verify_token(secret, "garbage")
    assert not auth.verify_token(secret, "!!!.abc")
    old = auth.make_token(secret, now=time.time() - auth.MAX_AGE_S - 10)
    assert not auth.verify_token(secret, old)


def test_limiter_window():
    lim = auth.LoginLimiter()
    for i in range(5):
        lim.record_failure(now=1000 + i)
    assert lim.blocked(now=1010)
    assert not lim.blocked(now=1000 + auth.FAIL_WINDOW_S + 10)


def test_settings_require_secrets(monkeypatch):
    monkeypatch.delenv("PACE_PASSWORD", raising=False)
    with pytest.raises(RuntimeError):
        Settings.from_env()
    monkeypatch.setenv("PACE_PASSWORD", "long enough pw")
    monkeypatch.setenv("PACE_SECRET_KEY", "replace-with-random-string")
    with pytest.raises(RuntimeError):
        Settings.from_env()
    monkeypatch.setenv("PACE_SECRET_KEY", "y" * 40)
    monkeypatch.setenv("PACE_COOKIE_SECURE", "false")
    s = Settings.from_env()
    assert s.cookie_secure is False and s.password == "long enough pw"

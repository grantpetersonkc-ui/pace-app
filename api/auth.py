"""Single-password login with a long-lived signed httpOnly cookie (stdlib only)."""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import time
from collections import deque

COOKIE_NAME = "pace_session"
MAX_AGE_S = 400 * 24 * 3600   # Safari caps cookie lifetime at 400 days
FAIL_WINDOW_S = 15 * 60
MAX_FAILS = 5


def _sign(secret: str, payload: bytes) -> str:
    return base64.urlsafe_b64encode(hmac.new(secret.encode(), payload, hashlib.sha256).digest()).decode().rstrip("=")


def make_token(secret: str, now: float | None = None) -> str:
    payload = json.dumps({"iat": int(now if now is not None else time.time())}).encode()
    body = base64.urlsafe_b64encode(payload).decode().rstrip("=")
    return f"{body}.{_sign(secret, payload)}"


def verify_token(secret: str, token: str | None, now: float | None = None) -> bool:
    if not token or "." not in token:
        return False
    body, sig = token.rsplit(".", 1)
    try:
        payload = base64.urlsafe_b64decode(body + "=" * (-len(body) % 4))
        data = json.loads(payload)
    except (ValueError, json.JSONDecodeError):
        return False
    if not hmac.compare_digest(_sign(secret, payload), sig):
        return False
    iat = data.get("iat")
    now = now if now is not None else time.time()
    return isinstance(iat, int) and 0 <= now - iat <= MAX_AGE_S


def check_password(expected: str, given: str) -> bool:
    return hmac.compare_digest(expected.encode(), given.encode())


class LoginLimiter:
    """After 5 failed logins in 15 minutes, refuse further attempts until the window passes."""

    def __init__(self) -> None:
        self.fails: deque[float] = deque()

    def _prune(self, now: float) -> None:
        while self.fails and now - self.fails[0] > FAIL_WINDOW_S:
            self.fails.popleft()

    def blocked(self, now: float | None = None) -> bool:
        now = now if now is not None else time.time()
        self._prune(now)
        return len(self.fails) >= MAX_FAILS

    def record_failure(self, now: float | None = None) -> None:
        self.fails.append(now if now is not None else time.time())

    def reset(self) -> None:
        self.fails.clear()

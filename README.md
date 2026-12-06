# Pace

A personal running coach that installs to your iPhone Home Screen. It builds a race plan, shows today's workout with pace targets, and (from Phase 2) sends workouts to a Garmin watch. One user, self-hosted.

See `SPEC.md` for the full spec and `PROGRESS.md` for what's built.

## Layout

| Path | What |
|---|---|
| `engine/` | Training maths, pure Python (no web/db/Garmin). Workout templates in `engine/workouts/*.json`. |
| `api/` | FastAPI backend, SQLite via SQLModel, login, nightly backup. Serves the built web app. |
| `web/` | React + TypeScript + Vite + Tailwind PWA. |
| `tests/` | pytest + Hypothesis for the engine; TestClient for the API. |

## Run it at home (Docker + Tailscale)

On the always-on computer:

```sh
git clone https://github.com/grantpetersonkc-ui/pace-app && cd pace-app
cp .env.example .env
# edit .env: set PACE_PASSWORD, and PACE_SECRET_KEY from:
python3 -c "import secrets; print(secrets.token_urlsafe(48))"
docker compose up -d --build
```

The app listens on `127.0.0.1:8000` only. To reach it from your phone over HTTPS:

1. Install Tailscale on the computer and on your iPhone, signed in to the same account.
2. In the Tailscale admin console (DNS page), turn on MagicDNS and HTTPS Certificates.
3. On the computer: `tailscale serve --bg 8000`. It prints an address like `https://<computer>.<tailnet>.ts.net`.
4. On the iPhone, open that address in Safari, sign in, then Share → Add to Home Screen.

Updating after a merged PR: `git pull && docker compose up -d --build`.

Data lives in `./data` (SQLite database plus `backups/`, written nightly at 3:00 and kept for 14 days).

## Develop

```sh
python3 -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
.venv/bin/pytest                       # engine + API tests

cd web && npm ci && npm run dev        # http://localhost:5173, proxies /api to :8000
# in another shell, from the repo root:
PACE_PASSWORD=devpassword PACE_SECRET_KEY=dev-secret-key-1234567890 PACE_COOKIE_SECURE=false \
  .venv/bin/uvicorn api.app:app --reload
```

Golden plan snapshots: after an intentional engine change, run `UPDATE_GOLDEN=1 .venv/bin/pytest tests/engine/test_golden.py` and review the diff.

Training guidance, not medical advice. Back off on pain.

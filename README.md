# Pace

A personal running coach that lives on your iPhone. It builds a race plan, shows today's workout with pace targets, and adjusts as you log runs, either typed in or read from a screenshot of your watch or running app.

Everything runs on the phone: the Python training engine runs in the browser through Pyodide, screenshots are read on-device with tesseract.js, and your data is stored only on the phone. There is no server and no account.

See `SPEC.md` for the original spec and `PROGRESS.md` for what's built and where it differs.

## Layout

| Path | What |
|---|---|
| `engine/` | Training maths, pure Python (stdlib only). Workout templates in `engine/workouts/*.json`. `app.py` is the app layer over one JSON state document; `bridge.py` is the JSON entry point the web app calls. |
| `web/` | React + TypeScript + Vite + Tailwind PWA. `public/engine-worker.js` runs the engine in Pyodide in a Web Worker. |
| `tests/` | pytest + Hypothesis for the engine and app layer. |

## Put it on your phone

The app is a set of static files, so any static host works. Netlify is set up already (`netlify.toml`):

1. Sign in at netlify.com with GitHub → Add new site → Import from Git → pick `pace-app`. Netlify reads the settings from `netlify.toml`; just deploy.
2. Open the site address on your iPhone in Safari and wait for Today to appear (first load downloads about 14 MB, after which it works offline).
3. Share → Add to Home Screen. Use the Home Screen icon from then on: it keeps its own storage, separate from Safari.

Every push to `main` redeploys. Cloudflare Pages works too: base directory `web`, build `npm ci && npm run build`, output `dist`, `NODE_VERSION=22`.

The site itself holds no personal data (the files are the same for anyone who opens the address); your plan and runs never leave the phone.

## Logging runs

Tap **+ Log** on Today or Runs. Type distance and time, or tap **Fill from a screenshot** and pick a screenshot of the activity summary: distance, moving time, average heart rate and date are read on the phone and filled in for you to check. Add effort (1–10) and how it felt; these drive the pace adjustments. A run is matched to the planned workout within a day of it.

## Backups

Settings → Backup → **Save backup** writes a JSON file you can keep in Files or iCloud Drive. **Restore** (or "Restore a backup" on the first screen of a fresh install) loads it back. Do this before deleting the app or switching phones; deleting the Home Screen app deletes its data.

## Develop

```sh
python3 -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
.venv/bin/pytest                    # engine + app layer tests

cd web && npm ci
npm run dev                         # http://localhost:5173
npm run build && npm run smoke      # production build, then run the bundled engine in Pyodide under Node
```

`npm run dev` and `npm run build` first run `scripts/prepare.mjs`, which copies the engine (as `engine-bundle.json`), the Pyodide runtime and the OCR files into `web/public/` (git-ignored).

Golden plan snapshots: after an intentional engine change, run `UPDATE_GOLDEN=1 .venv/bin/pytest tests/engine/test_golden.py` and review the diff.

Training guidance, not medical advice. Back off on pain.

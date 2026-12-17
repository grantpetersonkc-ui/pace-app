# Progress

## Done: on-phone version (replaces the home-server setup)

Per your request, the training engine now lives on the phone and runs are entered by hand or from a screenshot.

- **Engine in the browser:** the unchanged Python engine runs in Pyodide inside a Web Worker. `engine/app.py` holds the app logic (onboarding, plan views, moves, logging, check-ins, adaptation) as pure functions over one JSON state document; `engine/bridge.py` is the JSON entry point.
- **Storage:** that state document is kept in the phone's local storage (persistent storage requested). Backup and restore as a JSON file from Settings or the first onboarding screen.
- **Logging runs:** manual form (date, distance, time, avg HR, effort 1–10, feel) or **Fill from a screenshot**: the image is cleaned up (grayscale, dark mode inverted), read on-device by tesseract.js, and `engine/screenshot_parser.py` pulls out distance, moving time, avg HR and date for you to confirm.
- **Adaptation wired up:** logged runs match a planned workout within ±1 day (completed at ≥90 % of planned distance, otherwise partial); quality runs are scored against target; effort and feel feed the pace decision (bump +0.5 at most every 21 days, ease, or hold, each with a plain-English reason in Changes). A completed time trial resets paces. Unlogged workouts more than a day old are marked missed. A post-run check-in card on Today asks for effort/feel when a run was logged without them.
- **New screens:** Runs tab (history, delete), run result on workout detail, done/partial/missed marks on Today and Plan.
- **Removed:** FastAPI backend, SQLite, login, Docker and Tailscale setup.
- **Offline:** after the first load the app, Python runtime and engine are cached by the service worker; the OCR files (about 11 MB) are cached the first time you read a screenshot.
- **CI:** pytest, type-check, production build, and a smoke test that runs the bundled engine in Pyodide under Node.
- **Hosting:** `netlify.toml` for free static hosting.

## Done: Phase 1 (engine + plan)

- **Engine** (`engine/`, pure Python):
  - VDOT and paces
  - race prediction with a Riegel cross-check
  - JSON workout library (13 templates)
  - plan generator (Base → Build → Peak → Taper, cutbacks, tapers, strides, time trial in week 1 when fitness is an estimate)
  - guardrails
  - adapter logic: matching, scoring, pace decisions with plain-English reasons, modes, missed-week rule
- **Tests:** 144 total. Every guardrail has a Hypothesis property test over 300 random valid profiles. The SPEC reference values are checked (20:00 5K ≈ VDOT 49.8; VDOT 50: threshold ≈ 6:51/mi, easy ≈ 8:15–9:05/mi). Golden snapshots cover the three SPEC profiles. API tests use TestClient.
- **Backend:**
  - single-password login with a 400-day httpOnly cookie, rate limited after 5 failures
  - onboarding, plan, today, workout detail, move (with warnings; swaps days), race result, regenerate, predictions, changes feed
  - nightly SQLite backup
- **PWA:** onboarding seeded with your defaults (4 runs, Saturday long run, Sunday rest, miles), Today, Plan with a Move sheet, Workout detail, and Settings. Also: manifest, icons, iOS splash screens, safe-area padding, and offline reading of today's workout and the plan.
- **Ops (since removed):** Docker + Tailscale home-server setup.

## Not planned now

Garmin delivery (SPEC Phase 2) needs a server to talk to Garmin Connect, so it's out of scope for the on-phone version. The engine is unchanged, so it could be added later on a server without touching the training logic.

## Decisions and deviations from SPEC

- **Pace zone percentages are calibrated, not the SPEC ranges.** The SPEC's ranges (Easy 59–74 %, Threshold 83–88 %) don't reproduce its own reference paces: at VDOT 50 they give easy 7:52–9:26/mi and threshold 6:50–7:10/mi. The calibrated ranges are E 62–70 %, M 80–84 %, T 86.5–89.5 %, I 96–100 % and R 105–110 %. They hit the reference values, and the tests assert the reference values.
- **"HealthKit run" in Adaptation means a Garmin activity.** The watch records runs.
- **Pace bumps:** "+0.5 (max +1 per 3 weeks)" conflicts with "progress at most once every 3 weeks". The stricter reading is enforced: +0.5 at most, at least 21 days apart. A race result entered in Settings is direct evidence and resets paces immediately.
- **10 % rule reference:** the comparison is against the most recent *full* week (not a cutback or taper week); otherwise you could never return to normal volume after a cutback. Re-entry weeks count as reference weeks, so volume climbs back 10 % at a time.
- **"≤3 mi absolute under 20 mi/week"** never binds, because 10 % of anything under 20 mi is under 2 mi. It's implemented anyway.
- **"7-day plans" rule:** runs per week max out at 6, so this rule never applies.
- **Long-run caps** (20 mi and 3 hours) apply to every goal, not only the marathon. There are also goal caps: 5K 10 mi, 10K 12, half 15.
- **Beginners:**
  - With 2 runs a week there is no long run (two medium runs instead).
  - The 30 % long-run rule means a beginner's long run can be shorter than an easy run on 3-run weeks. If volume is too low for a legal long run, that week's long run becomes an easy run.
- **Moving a workout** is limited to its own week. Moving onto a day that has a workout swaps the two days.
- **No login.** With no server, there's nothing to log in to: the hosted files contain no personal data, and your data stays on the phone. This replaces SPEC's "every page behind my login".
- **"HealthKit run" / Garmin activity** is now a run you log (typed or from a screenshot).
- **Screenshot reading is best-effort.** It looks for values by their units (mi/km, h:mm:ss, /mi, bpm) and labels like "Moving time" and "Avg", so it works with most activity summaries, but you always confirm before saving.
- **A run matches a workout up to a day either side**, so a run logged the day before can check off tomorrow's workout.
- **Node 22** in CI and on Netlify, because Vite 8 needs Node 20.19+.
- **Dependencies added** for the on-phone version: `pyodide`, `tesseract.js`, `@tesseract.js-data/eng` (all self-hosted, nothing loaded from a CDN). Routing is still a tiny built-in router.

## MVP v1 (Dec 2026)

New athletic design (black, orange #FF5A1F, Barlow Condensed) with light, dark and auto themes, and these screens: onboarding with an animated "generating your plan" runner, Today, week plan with phase chart, full plan, workout detail, swap (treadmill/shorter/tempo/hills/easy), ease off (sick or travel), missed-workout decision, run summary with check-in and shoe, run history with filters, progress (fitness trend, weekly mileage, predictions, why the plan changed), weekly recap, training load and guardrails, race plan with splits, race result with what's-next plan, change goal with preview, shoes, settings (schedule, units, theme, backup by file or copy/paste) and the Home Screen install guide. New engine module `engine/features.py` with tests. Hash routing and relative paths so the same build runs on Netlify and as a claude.ai preview; the service worker is skipped when embedded. Garmin sync is deferred.

## Known issues

- In the claude.ai preview, screenshot reading is hidden (its language file can't be served there) and backups use Copy instead of a download.

- Hot Day mode exists in the engine but has no UI yet.
- The "repeat the week after missing most of it" rule is in the engine but isn't applied to the plan automatically.
- Deleting a time-trial run doesn't undo the pace reset it caused (enter a race result in Settings to correct).
- First launch takes a few seconds while Python starts; after that it's cached.
- Plan regeneration replaces the whole active plan, starting next Monday.
- Rescheduling uses a Move sheet, not long-press drag.

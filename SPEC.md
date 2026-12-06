# Pace — Claude Code Build Spec (Runna Alternative)

*Dec 6, 2026 · Grant. Transcribed from the original PDF. Where the build deviates from this spec, PROGRESS.md says so and why.*

*Update, Dec 6, 2026: at your request the app now runs entirely on the phone (no server, no Garmin, runs logged by hand or from a screenshot). See PROGRESS.md.*

## 1. Runna at a glance

**What it is:** a subscription running-coach app, owned by Strava since April 2025. It builds a plan around a goal race, pushes each session to your watch, and adjusts the plan as you train.

**What it costs (US):** $19.99/month or $119.99/year. Strava + Runna bundle is $149.99/year.

**Core features**

- Onboarding: current running, days you can train, goal (5K, 10K, half, marathon, ultra, or maintenance). Free couch-to-5K and Return to Running plans.
- Weekly plan of easy runs, speed/interval sessions, tempo, long runs and recovery runs, each with pace targets.
- Drag-and-drop rescheduling within the week.
- Watch sync: next two weeks of workouts pushed to Garmin, Apple Watch, COROS, Suunto or Amazfit, with pace-range alerts.
- In-app GPS recording with audio cues (speed up / slow down / on pace).
- Strength and mobility sessions (pick equipment, count and length). These stay in the app; only runs go to the watch.
- Race-time prediction that updates as fitness changes.
- Adaptation: completed runs feed back and later paces adjust. Plus Holiday Mode, Not Feeling 100%, and Adapt for Heat (forecast-based pace slowdown).
- Post-run AI insights, Strava auto-upload, progress/PBs, community.

**What users love:** personalization, workouts showing up on the watch automatically, flexibility to move runs, strength built in.

**Common complaints:** plan doesn't adjust well to missed workouts; pace progression too aggressive (a Feb 2026 WSJ report covered physical therapists seeing Runna-related injuries, and Runna has since started an academic review of pace progression, intensity and recovery); sync failures; paces unrealistic in heat; subscription/support issues.

**The takeaway for your build:** Runna's value is three things: a plan generator, a pace calculator, and watch delivery. All three are buildable for personal use, and you can fix its biggest weakness (aggressive progression) with hard guardrails.

## 2. How to use this with Claude Code

**Prerequisites:** a dev computer with Node 20+, Python 3.12+ and Docker; your Garmin watch paired to the Garmin Connect app; somewhere to run the app (see Hosting in section 3). No Apple Developer account and no App Store.

**Watch:** Garmin. Workouts land on your Garmin Connect calendar and sync to the watch the way Runna's do. Garmin offers no official way for an individual to push workouts, so this uses an unofficial open-source library (see Phase 2).

1. Create a **private** GitHub repo named `pace-app` (add a README so it isn't empty) and clone it to your dev computer.
2. Export this doc as Markdown and save it in the repo root as `SPEC.md`. Commit and push.
3. Open Claude Code in the repo folder and paste the kickoff prompt below.
4. Go one phase at a time. Each phase lands as its own branch and pull request; review it on GitHub, merge, then open the app in Safari on your iPhone and add it to your Home Screen.

**Kickoff prompt**

```
Read SPEC.md in this folder fully before doing anything. It's the spec for
"Pace", a personal running-coach web app I'm building for my own use as a
replacement for a paid subscription app. It installs to my iPhone Home Screen
as a PWA; there is no App Store or native app. Don't copy any other app's
name, branding, copy, or assets.

Your job:
1. Restate the plan in under 15 bullets and list only the questions that
would change the architecture. Then stop and wait for my answers.
2. After I answer, scaffold the repo per the Architecture section and
implement Phase 1 only.
3. Build the training engine test-first: pytest unit tests for every public
function and Hypothesis property tests for every guardrail, before any UI
uses it.
4. At the end of each phase: run all tests and a production build, fix
failures, update PROGRESS.md (done / next / known issues), and give me exact
steps to run it and open it on my phone.

Rules:
- Backend: Python 3.12, FastAPI, SQLModel on SQLite. Frontend: React +
TypeScript + Vite + Tailwind, mobile-first, installable PWA. One docker-
compose.yml runs everything.
- Single user. Every page and API route sits behind my login (see Hosting).
Secrets only in .env, never committed.
- Keep all training math in a pure Python package with no web, database or
Garmin imports.
- Workout templates live in editable JSON, not hard-coded.
- No dependencies beyond those named in SPEC.md without asking.
- Git: this repo is on GitHub (private). Work on a branch per phase (phase-1,
phase-2...), commit in small logical steps with clear messages, push, and
open a pull request with gh. Never commit .env, Garmin tokens, the SQLite
database or backups; set up .gitignore and a committed .env.example first.
- Add a GitHub Actions workflow in Phase 1 that runs the engine and API tests
and the frontend build on every push and PR. Keep it green.
- Don't start the next phase until I say so.
```

## 3. Build spec: goals, stack, architecture

**Goal:** a web app I open from my iPhone Home Screen that generates a personalized race training plan, shows today's workout, pushes structured workouts with pace targets to my Garmin watch, pulls completed runs back from Garmin, and adjusts upcoming paces safely. Single user, personal use.

**Non-goals:** App Store or native app, social/community, multi-user accounts, subscriptions, Apple Watch, phone GPS recording (the watch records runs).

**Stack**

- Frontend: React + TypeScript + Vite, Tailwind CSS, `vite-plugin-pwa` (manifest, icons, service worker; today's workout and the plan readable offline). Designed for an iPhone-sized screen first.
- Backend: Python 3.12, FastAPI, SQLModel on SQLite, APScheduler for scheduled jobs.
- Training engine: pure Python package, tested with pytest + Hypothesis.
- Garmin: `garminconnect` + `curl_cffi`, called from the backend (Phase 2).
- Charts: Recharts (Phase 4).
- Optional: Web Push for a morning "today's workout" notification (works for Home Screen web apps on iOS 16.4+); a weather API for heat adjustment.

**Architecture**

- `engine/` (pure package): `pace_calculator`, `race_predictor`, `plan_generator`, `workout_library` (loads `workouts/*.json`), `adapter`, `guardrails`.
- `api/` (FastAPI): routes for profile, plan, workouts, activities, sync status; SQLModel models (section 6); login.
- `garmin/`: `auth` (token cache), `mapper` (plan → Garmin workout JSON), `jobs` (push, pull), and a CLI with `--dry-run`.
- `web/` (React PWA): `Onboarding`, `Home`, `Plan`, `WorkoutDetail`, `Progress`, `Settings`.
- Garmin calls sit behind an interface with a fake implementation, so everything runs locally without a Garmin login.

**Hosting (pick one)**

- **Home computer + Tailscale (recommended to start, free):** run `docker compose` on an always-on Mac or mini PC. Tailscale gives your phone a private HTTPS address, so the app is never on the public internet. Garmin also sees a normal home IP, which it is less likely to block.
- **Small VPS (~$5/month) + Caddy for HTTPS:** reachable anywhere without Tailscale, but it is public, so the login matters and the server needs patching. Garmin sometimes rate-limits or blocks datacenter IPs; if that happens, run only the Garmin jobs from home.
- Either way: password login with a long-lived httpOnly session cookie (so the Home Screen app stays signed in), and a nightly SQLite backup.

## 4. Training engine

### Pace zones (VDOT model)

Compute fitness (VDOT) from a recent race or time trial using the published Daniels–Gilbert equations:

- Velocity `v` in meters/minute, race time `t` in minutes.
- `VO2 = -4.60 + 0.182258·v + 0.000104·v²`
- `%max = 0.8 + 0.1894393·e^(-0.012778·t) + 0.2989558·e^(-0.1932605·t)`
- `VDOT = VO2 / %max`

Training paces: take a % of VDOT as the target VO2 and solve the VO2 quadratic for `v`.

- Easy: 59–74%
- Marathon: 75–84%
- Threshold: 83–88%
- Interval: 95–100%
- Repetition: ~105–110%

Show each pace as a range in min/mi or min/km (user setting). No recent race? Schedule a 1-mile or 5K time trial in week 0, or estimate from "what could you run a 5K in today?" and mark it low-confidence.

**Race prediction:** for a target distance, binary-search the time whose VDOT equals current VDOT. Cross-check with Riegel (`T2 = T1 · (D2/D1)^1.06`) and show both if they differ by more than 3%.

### Plan generation

**Inputs:** goal (5K, 10K, half, marathon, maintenance), race date or plan length (8–20 weeks), current weekly mileage, longest recent run, recent race/time trial, runs per week (2–6), long-run day, fixed rest days, experience level.

**Structure:** Base → Build → Peak → Taper. Taper: 1 week for 5K/10K, 1–2 for half, 2–3 for marathon. Cutback week every 4th week (every 3rd for beginners) at ~20–25% less volume.

**Weekly mix:** 3 runs = easy + quality + long. 4 runs = add an easy. 5+ runs = two quality sessions after base phase (one threshold, one interval/race-pace). Strides added to 1–2 easy runs.

**Workout library (JSON templates):** easy, recovery, long (optional marathon-pace finish), tempo, cruise intervals, VO2 intervals (e.g. 5×1000m @ I), reps (e.g. 8×200m @ R), hills, progression, race-pace. Each template = ordered steps (warmup, work/recovery repeats, cooldown) by distance or time, with a pace zone or effort target.

### Guardrails (the anti-injury layer)

This is where Runna drew criticism, so these are hard rules, enforced in code and tested:

- Weekly volume increase ≤10% (and ≤3 mi absolute for runners under 20 mi/week).
- ~80% of weekly time at easy intensity. Max 2 quality sessions per week. Never two hard days back to back.
- Long run ≤30% of weekly volume for beginners; marathon long run caps at ~20 mi or 3 hours.
- Paces progress at most once every 3 weeks, and only with evidence (see Adaptation).
- 7-day plans: one session per week capped by time/distance.
- After a gap of 7+ days: re-entry week at 50–70% volume, no quality; longer gaps scale the ramp.
- Property tests: generate plans for hundreds of random valid profiles and assert every rule above.

### Adaptation

- **Matching:** a HealthKit run on the scheduled day (±1 day) with distance within 30% of plan counts as completed.
- **Scoring:** per-step pace compliance if splits exist, otherwise average pace vs target plus average HR.
- **Post-run check-in:** RPE 1–10 and a feel tag (great / ok / rough / pain).
- **Pace bump:** quality targets hit or beaten on 3 consecutive quality sessions, with RPE ≤8 and no pain tags → VDOT +0.5 (max +1 per 3 weeks).
- **Hold or ease off:** missed targets twice in a row, or RPE ≥9 twice → hold; three times → VDOT −0.5.
- **Missed workouts:** never stack them onto later days. Two or more missed in a week → repeat that week's volume instead of progressing.
- **Modes:** Not Feeling 100% (next 3–7 days easy-only and shorter), Pause/Vacation (pick dates; re-entry ramp after), Hot Day toggle (slows all paces 3–8% for that session).
- **Rescheduling:** any workout can be dragged to another day; the engine re-validates and warns on back-to-back hard days.
- **Explain every change:** each adaptation writes a plain-English reason, e.g. "Threshold pace sped up 5 s/mi: you beat target on your last 3 tempo runs." Template-based, no AI needed.

## 5. Screens and features by phase

**My defaults (seed these in onboarding):** 3–4 runs per week, long run on Saturday, Sunday always a rest day, early-morning runner, miles.

### Phase 1: Engine + plan (no Garmin yet)

- `engine/` package with its full test suite.
- FastAPI + SQLite backend, login, docker compose.
- Onboarding flow → generated plan.
- **Home:** today's workout card (type, distance/time, paces, steps), this week's progress, race countdown.
- **Plan:** week-by-week list with phase labels and cutback weeks; move a workout to another day with a touch-friendly control (long-press drag or a "Move" sheet).
- **Workout detail:** step list with pace ranges, total distance and estimated time.
- **Settings:** units, edit profile, enter a new race result (recomputes paces), regenerate plan.
- **PWA:** manifest, icons, splash screen, standalone display, safe-area padding for the iPhone notch; Add to Home Screen works from Safari.

### Phase 2: Garmin delivery

- **Why this approach:** Garmin's official Training API is for approved businesses only, and its new Personal API can't push workouts. So v1 uses the open-source `garminconnect` Python library (unofficial; logs in the way the Garmin Connect mobile app does). Pin the version: it has broken before when Garmin changed its login flow, and could again.
- **Push job:** runs daily at 4:30am and whenever the plan changes. Maps the next 14 days of workouts to Garmin running workouts (warmup / interval / recovery / cooldown steps, repeat groups, pace-range targets, distance or time end conditions), uploads them, and schedules each on its date. Names like "Pace · Threshold 5×1mi".
- **Idempotent:** store Garmin workout IDs keyed by planned-workout ID + content hash. When the plan changes, unschedule/delete stale workouts and upload the new ones. Never touch workouts the app didn't create.
- **Pull job:** every 2 hours from 5am to 9pm, plus a "Sync now" button. Fetches the last 14 days of running activities (laps/splits, average HR, distance, time) into `CompletedRun`.
- **Auth:** first Garmin login from Settings or the CLI (MFA supported). Tokens cached in a mounted volume, encrypted with a key from `.env`. The Garmin password is never stored.
- **Safety:** `--dry-run` prints the exact JSON it would send; mapper tests run on fixtures.
- **Settings:** last successful sync, any error, and a re-login button.
- **If the library breaks:** export .FIT workout files from the app as a stopgap; longer term, a Connect IQ watch app (Garmin's official SDK) that fetches today's workout from the app's API.

### Phase 3: Read-back + adaptation

- Auto-match Garmin activities to planned workouts.
- Completed / partial / missed states on the plan.
- Post-run check-in (RPE + feel) prompted the next time I open the app after a run.
- Adaptation engine live, with a "Changes" feed showing each reason.
- Run history with splits and HR.

### Phase 4: Progress

- Charts: weekly mileage, pace trend by workout type, VDOT trend.
- Race predictor card and PBs.

### Phase 5: Extras

- Web Push morning reminder with today's workout.
- Heat adjustment from a weather forecast.
- Strength is low priority (I use a separate strength app): at most a simple checklist with a timer.
- Strava needs nothing here: Garmin Connect can already sync runs to Strava.

## 6. Data model, testing, install, out of scope

### Data model (SQLModel)

- `RunnerProfile`: units, runs/week, rest days, long-run day, experience, current weekly mileage.
- `Plan`: goal, race date, start date, current VDOT, VDOT history.
- `PlanWeek`: index, phase, target volume, isCutback.
- `PlannedWorkout`: date, type, steps (JSON), status, Garmin workout ID, sync status, linked Garmin activity ID.
- `WorkoutStep`: kind (warmup/work/recovery/cooldown), distance or duration, pace range or effort, repeat count.
- `CompletedRun`: Garmin activity ID, date, distance, duration, average pace, average HR, splits, RPE, feel.
- `AdaptationEvent`: date, what changed, reason text.
- `SyncLog`: job, started/finished, result, error.

### Testing

- Engine unit tests. Reference checks (±5 s/mi tolerance): a 20:00 5K ≈ VDOT 49.8; at VDOT 50, threshold ≈ 6:51/mi and easy ≈ 8:15–9:05/mi.
- Hypothesis property tests for every guardrail.
- Golden tests: snapshot the JSON plan for 3 fixed profiles (e.g. 15 mi/wk 5K, 25 mi/wk half in 14 weeks, 35 mi/wk marathon in 18 weeks) so regressions show up as diffs.
- API tests with FastAPI's TestClient; Garmin mapper tests on fixtures; everything runs against the fake Garmin client.
- **GitHub Actions CI** on every push and PR: pytest (engine + API), frontend type-check and build, and a Docker build. CI never logs in to Garmin and holds no Garmin secrets.
- Optional: a Playwright smoke test at an iPhone viewport.

### Getting it on your phone

1. `docker compose up -d` on the host.
2. Open the app's HTTPS address (Tailscale or VPS) in Safari on your iPhone and log in.
3. Share → Add to Home Screen. It opens full-screen like an app.
4. Updates: after merging a PR on GitHub, run `git pull && docker compose up -d --build` on the host; the app picks up the new version next time you open it.

### Out of scope (for now)

- App Store or native app, multi-user, social, payments, AI chat coach, Apple Watch, phone GPS recording.
- Garmin's official Training API (business-only). The Connect IQ watch app is a fallback only if the unofficial library proves too fragile.

*Personal-use tool. Training math is general guidance, not medical advice; back off on pain.*

# Progress

## Done: Phase 1 (engine + plan, no Garmin)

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
- **Ops:** Dockerfile (multi-stage), docker-compose.yml (bound to localhost; Tailscale Serve provides HTTPS), and GitHub Actions running pytest, the frontend type-check and build, and a Docker build.

## Next: Phase 2 (Garmin delivery)

`garmin/` package: an interface with a fake client, token cache, mapper (plan → Garmin workout JSON), push and pull jobs, and a `--dry-run` CLI. Pinned `garminconnect` and `curl_cffi`.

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
- **Login protects every API route.** The static app shell (HTML/JS, no data) loads without login and shows the sign-in screen. Combined with Tailscale (never public), that seemed the right trade-off for the service worker.
- **Node 22** in CI and Docker, because Vite 8 needs Node 20.19+.
- **No extra dependencies:** routing is a tiny built-in router (no react-router), and auth uses stdlib HMAC (no itsdangerous/bcrypt). `httpx` is test-only (FastAPI's TestClient needs it).

## Known issues

- Adaptation logic exists in the engine but isn't wired to the UI yet. That's Phase 3, which also covers Not Feeling 100%, Pause/Vacation and Hot Day.
- The week-progress "done" figure stays at 0 until runs come back from Garmin (Phase 3).
- Plan regeneration replaces the whole active plan, starting next Monday.
- Rescheduling uses a Move sheet, not long-press drag.

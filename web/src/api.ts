import { clearAsyncCache } from "./useAsync";
export type Units = "mi" | "km";
export type Zone = "E" | "M" | "T" | "I" | "R" | "RP";
export type Category = "easy" | "recovery" | "long" | "quality" | "race";

export interface PaceRange { fast: string; slow: string }
export interface ZonePace extends PaceRange { zone: Zone; label: string }

export interface StepView {
  kind: "warmup" | "work" | "recovery" | "cooldown";
  note?: string | null;
  distance?: number;
  distance_m?: number;
  duration?: string;
  duration_s?: number;
  zone?: Zone;
  target: string;
  effort?: string;
  pace?: PaceRange;
}
export interface RepeatView { repeat: number; steps: StepView[] }
export type StepOrRepeat = StepView | RepeatView;
export const isRepeat = (s: StepOrRepeat): s is RepeatView => "repeat" in s;

export interface Workout {
  why?: string | null;
  id: number;
  date: string;
  category: Category;
  template_id: string;
  title: string;
  distance: number;
  seconds: number;
  duration: string;
  status: string;
  hard: boolean;
  moved: boolean;
  treadmill?: boolean;
  week?: number;
  main_pace?: ZonePace;
  steps?: StepOrRepeat[];
  description?: string;
  run?: Run | null;
}

export interface Week {
  id: number;
  index: number;
  start: string;
  phase: string;
  is_cutback: boolean;
  distance: number;
  workouts: Workout[];
}

export interface Plan {
  id: number;
  goal: string;
  race_date: string | null;
  start: string;
  vdot: number;
  units: Units;
  paces: ZonePace[];
  weeks: Week[];
  begins?: string;
  /** how age and injury history shaped the plan, in plain language */
  adjustments?: string[];
}

export interface Today {
  today: string;
  workout: Workout | null;
  next: Workout | null;
  week: {
    index: number | null;
    phase: string | null;
    is_cutback: boolean;
    planned: number;
    done: number;
    runs: { id: number; date: string; title: string; category: Category; status: string }[];
  };
  race: { date: string; days: number; goal: string } | null;
  plan_start: string;
  units: Units;
  checkin: Run | null;
  unlogged: Workout | null;
}

export type Injury = "shin" | "knee" | "achilles" | "plantar" | "hip" | "stress_fracture" | "back" | "other";
export const INJURY_OPTIONS: { value: Injury; label: string }[] = [
  { value: "shin", label: "Shin splints" }, { value: "knee", label: "Knee" }, { value: "achilles", label: "Achilles / calf" },
  { value: "plantar", label: "Plantar fasciitis" }, { value: "hip", label: "Hip / IT band" },
  { value: "stress_fracture", label: "Stress fracture" }, { value: "back", label: "Back" }, { value: "other", label: "Other" },
];

export interface Profile {
  age?: number | null; weight_kg?: number | null; injuries?: Injury[]; injured_now?: boolean;
  units: Units;
  runs_per_week: number;
  rest_days: number[];
  long_run_day: number;
  experience: string;
  weekly: number;
  longest_run: number;
  preferred_time: string;
  goal: string;
  race_date: string | null;
  plan_weeks: number | null;
  reference_distance_m: number | null;
  reference_time_s: number | null;
  vdot_confidence: string;
  goal_time_s?: number | null;
}

export interface Status { onboarded: boolean; has_plan: boolean }
export interface Change { date: string; what: string; reason: string }
export interface Prediction { distance: string; time: string; riegel: string | null; disagree: boolean }
export type Feel = "great" | "ok" | "rough" | "pain";
export interface Run {
  id: number;
  date: string;
  distance: number;
  duration: string;
  duration_s: number;
  pace: string | null;
  avg_hr: number | null;
  rpe: number | null;
  feel: Feel | null;
  source: string | null;
  workout_id: number | null;
  hit: boolean | null;
  workout_title?: string | null;
}
export interface RunInput {
  date: string;
  distance: number;
  duration: string;
  avg_hr?: number | null;
  rpe?: number | null;
  feel?: Feel | null;
  source?: "manual" | "screenshot";
}
export interface Decision { action: "bump" | "ease" | "hold" | "reset"; reason: string }
export interface LogResult { matched: Workout | null; decision: Decision | null; message: string }
export interface ScreenshotFields {
  date: string;
  date_found: boolean;
  distance?: number;
  duration?: string;
  avg_hr?: number;
  found: string[];
}

export interface SwapOption { id: string; title: string; sub: string; distance: number }
export interface EaseRow { date: string; was: string; now: string }
export interface EaseResult { changes: EaseRow[]; back: string }
export interface LevelInfo { index: number; name: string; colour: string; from: number; progress: number; next: { index: number; name: string; at: number; colour: string } | null }
export interface RunPoints { run_id: number; date: string; points: number; items: { label: string; pts: number }[] }
export interface PointsView {
  total: number; level: LevelInfo; this_week: number; streak: number; best_streak: number;
  runs: Record<string, RunPoints>; history: { date: string; label: string; pts: number; run_id: number | null }[];
  levels: { index: number; name: string; at: number; colour: string }[]; rules: Record<string, number>;
}
export interface Briefing {
  headline: string; focus: string;
  points: { kind: string; tone: "good" | "warn" | "bad"; text: string }[];
  adjust: { action: "swap" | "ease"; text: string } | null; units: Units;
}
export interface RunInsights {
  kcal?: number | null;
  headline: string; tone: "good" | "warn" | "bad";
  points: { kind: string; tone: "good" | "warn" | "bad"; text: string }[];
  week: { index: number; done: number; planned: number } | null;
  next: { id: number; date: string; title: string; category: Category; distance: number } | null;
  next_tip: string | null; next_label?: string; units: Units;
}
export interface MissedView {
  workout: Workout; others: Workout[]; count: number; week_planned: number; week_without: number; can_run_today: boolean;
  repeat_warning: string | null; week: number | null;
}
export interface Recap {
  index: number; start: string; phase: string; planned: number; done: number; runs: number; workouts: number;
  completed: number; time: string; avg_rpe: number | null; units: Units; short?: boolean; first_day?: string; end?: string;
  highlights: { kind: "hit" | "long" | "pace"; text: string }[];
  next: { index: number; distance: number; phase: string; change_pct: number | null; after_short_week?: boolean; key: string[]; is_cutback: boolean } | null;
}
export interface SeriesWeek { index: number; start: string; phase: string; is_cutback: boolean; planned: number; done: number | null; current: boolean; short?: boolean }
export interface LoadView {
  ratio: number | null; zone: "low" | "safe" | "high" | null; this_week: number; average: number | null;
  series: SeriesWeek[]; checks: { ok: boolean; text: string }[]; units: Units;
}
export interface ProgressView {
  vdot: number; vdot_start: number; history: { date: string; vdot: number }[]; weeks: SeriesWeek[];
  total: number; runs: number; units: Units; since: string;
}
export interface RacePlan {
  goal: string; target: string; predicted: string; safe: string; avg_pace: string; units: Units; strategy: string;
  rows: { unit: string; split: string; clock: string; segment: "start" | "middle" | "finish" | "end" }[];
  race_date: string | null;
}
export interface RaceRecord { before: number; after: number; goal_diff: string | null; beat_goal: boolean | null }
export interface GoalPreview {
  weeks_now: number; weeks_new: number | null; vdot: number; needed_vdot: number | null; notes: { ok: boolean; text: string }[];
  unchanged?: boolean;
}
export interface Shoe {
  id: number; name: string; distance: number; limit: number; fraction: number; status: "good" | "replace";
  default_for: string[]; retired: boolean;
}
export interface HistoryRun {
  id: number; date: string; distance: number; duration: string; pace: string | null; title: string; category: Category;
  workout_id: number | null; hit: boolean | null; rpe: number | null; feel: Feel | null; shoe: string | null;
}
export interface HistoryWeek { start: string; index: number | null; distance: number; planned: number | null; runs: HistoryRun[] }

/* Everything below runs on this device: state lives in localStorage and the Python
   engine (in a Web Worker via Pyodide) computes plans, views and adaptations. */
import { callEngine } from "./engine";
import { loadState, saveState, type State } from "./storage";

export function todayISO(d = new Date()): string {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, "0"), day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

// Serialise every read/write so two quick taps can't clobber each other's state.
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const next = queue.then(fn, fn);
  queue = next.catch(() => undefined);
  return next;
}

const view = <T,>(fn: string, extra: Record<string, unknown> = {}) =>
  serial(() => callEngine<T>(fn, { state: loadState(), ...extra }));

/** Run an engine function that returns a new state (directly, or as `.state`) and save it. */
function mutate<T = Record<string, never>>(fn: string, extra: Record<string, unknown> = {}, wrapped = false) {
  return serial(async () => {
    const out = await callEngine<Record<string, unknown>>(fn, { state: loadState(), ...extra });
    if (wrapped) {
      const { state, ...rest } = out;
      saveState(state as State);
      window.dispatchEvent(new Event("pace:changed"));
      return rest as T;
    }
    saveState(out as State);
    window.dispatchEvent(new Event("pace:changed"));
    return {} as T;
  });
}

const today = () => todayISO();

export const api = {
  status: () => view<Status>("status"),
  /** On launch: migrate stored data and mark past unlogged workouts as missed. */
  refresh: async () => {
    if (!loadState()) return;
    await mutate("migrate");
    await mutate("mark_missed", { today: today() });
  },
  defaults: () => callEngine<Record<string, unknown>>("defaults"),
  onboard: (body: unknown) => mutate("onboard", { body, today: today() }),
  profile: () => view<Profile>("profile_view"),
  setUnits: (units: Units) => mutate("set_units", { units }),
  plan: () => view<Plan>("plan_view"),
  today: () => view<Today>("today_view", { today: today() }),
  workout: (id: number) => view<Workout>("workout_view", { workout_id: id }),
  move: (id: number, date: string, dry_run: boolean) =>
    dry_run
      ? view<{ warnings: string[]; moved: boolean }>("move_workout", { workout_id: id, new_date: date, dry_run })
      : mutate<{ warnings: string[]; moved: boolean }>("move_workout", { workout_id: id, new_date: date, dry_run }, true),
  raceResult: (distance: string, time: string) => mutate("race_result", { distance, time, today: today() }),
  regenerate: (changes: unknown) => mutate("regenerate", { changes, today: today() }),
  predictions: () => view<Prediction[]>("predictions"),
  changes: () => view<Change[]>("changes_view"),
  runs: () => view<Run[]>("runs_view"),
  points: () => view<PointsView>("points_view", { today: today() }),
  briefing: (workoutId: number) => view<Briefing>("workout_briefing", { workout_id: workoutId, today: today() }),
  insights: (runId: number) => view<RunInsights>("run_insights", { run_id: runId, today: today() }),
  logRun: (run: RunInput) => mutate<LogResult>("log_run", { run, today: today() }, true),
  swapOptions: (id: number) => view<SwapOption[]>("swap_options", { workout_id: id }),
  swap: (id: number, option: string) => mutate<{ message: string }>("swap_workout", { workout_id: id, option, today: today() }, true),
  easePreview: (mode: "sick" | "trip", days: number) => view<EaseResult & { state: unknown }>("ease_off", { mode, days, today: today(), dry_run: true }),
  ease: (mode: "sick" | "trip", days: number) => mutate<EaseResult>("ease_off", { mode, days, today: today(), dry_run: false }, true),
  missed: () => view<MissedView | null>("missed_view", { today: today() }),
  skip: (id: number) => mutate("skip_workout", { workout_id: id, today: today() }),
  unskip: (id: number) => mutate("unskip_workout", { workout_id: id, today: today() }),
  runMissedToday: (id: number) => mutate("run_missed_today", { workout_id: id, today: today() }),
  recap: (week: number | null) => view<Recap>("week_recap", { week_index: week, today: today() }),
  series: () => view<SeriesWeek[]>("weekly_series", { today: today() }),
  load: () => view<LoadView>("load_view", { today: today() }),
  progress: () => view<ProgressView>("progress_view", { today: today() }),
  racePlan: (goal_time: string | null, strategy: "even" | "negative") => view<RacePlan>("race_plan", { goal_time, strategy }),
  recordRace: (distance: string, time: string) => mutate<RaceRecord>("record_race", { distance, time, today: today() }, true),
  nextPlan: (choice: string) => mutate("next_plan", { choice, today: today() }),
  goalPreview: (changes: Record<string, unknown>) => view<GoalPreview>("goal_preview", { changes, today: today() }),
  setGoal: (changes: Record<string, unknown>) => mutate("set_goal", { changes, today: today() }),
  shoes: () => view<Shoe[]>("shoes_view"),
  addShoe: (name: string, limit: number | null, start: number | null, default_for: string[]) =>
    mutate("add_shoe", { name, limit, start, default_for }),
  retireShoe: (shoe_id: number) => mutate("retire_shoe", { shoe_id }),
  setRunShoe: (run_id: number, shoe_id: number | null) => mutate("set_run_shoe", { run_id, shoe_id }),
  history: () => view<HistoryWeek[]>("history_view"),
  checkin: (run_id: number, rpe: number, feel: Feel) =>
    mutate<{ decision: Decision | null }>("checkin", { run_id, rpe, feel, today: today() }, true),
  deleteRun: (run_id: number) => mutate("delete_run", { run_id }),
  editRun: (run_id: number, run: Partial<RunInput>) => mutate<{ run_id: number; message: string | null }>("edit_run", { run_id, run, today: today() }, true),
  parseScreenshot: (text: string, units: Units) =>
    callEngine<ScreenshotFields>("parse_screenshot", { text, today: today(), units }),
  /** Validate and upgrade a backup file, then replace all data with it. */
  importBackup: (data: unknown) =>
    serial(async () => {
      const state = await callEngine<State>("migrate", { state: data });
      saveState(state);
      window.dispatchEvent(new Event("pace:changed"));
    }),
  exportState: () => loadState(),
  reset: () => serial(async () => { clearAsyncCache(); try { localStorage.removeItem("pace-welcome"); localStorage.removeItem("pace-level-seen"); } catch { /* ignore */ } saveState(null); window.dispatchEvent(new Event("pace:changed")); }),
};

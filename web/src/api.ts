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
}

export interface Profile {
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
  logRun: (run: RunInput) => mutate<LogResult>("log_run", { run, today: today() }, true),
  checkin: (run_id: number, rpe: number, feel: Feel) =>
    mutate<{ decision: Decision | null }>("checkin", { run_id, rpe, feel, today: today() }, true),
  deleteRun: (run_id: number) => mutate("delete_run", { run_id }),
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
  reset: () => serial(async () => { saveState(null); window.dispatchEvent(new Event("pace:changed")); }),
};

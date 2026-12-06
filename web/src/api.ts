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

export interface Me { logged_in: boolean; onboarded?: boolean; has_plan?: boolean }
export interface Change { date: string; what: string; reason: string }
export interface Prediction { distance: string; time: string; riegel: string | null; disagree: boolean }

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method,
    credentials: "same-origin",
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    let msg = res.statusText;
    try {
      const data = await res.json();
      if (typeof data.detail === "string") msg = data.detail;
      else if (Array.isArray(data.detail)) msg = data.detail.map((d: { msg: string }) => d.msg).join("; ");
    } catch {
      /* not JSON */
    }
    if (res.status === 401 && path !== "/api/auth/login") window.dispatchEvent(new Event("pace:logged-out"));
    throw new ApiError(res.status, msg);
  }
  return res.json() as Promise<T>;
}

export const api = {
  me: () => request<Me>("GET", "/api/auth/me"),
  login: (password: string) => request<{ ok: boolean }>("POST", "/api/auth/login", { password }),
  logout: () => request<{ ok: boolean }>("POST", "/api/auth/logout"),
  onboard: (body: unknown) => request<{ plan_id: number }>("POST", "/api/onboarding", body),
  profile: () => request<Profile>("GET", "/api/profile"),
  patchProfile: (body: Partial<Profile>) => request<Profile>("PATCH", "/api/profile", body),
  plan: () => request<Plan>("GET", "/api/plan"),
  today: () => request<Today>("GET", "/api/today"),
  workout: (id: number) => request<Workout>("GET", `/api/workouts/${id}`),
  move: (id: number, date: string, dry_run: boolean) =>
    request<{ warnings: string[]; moved: boolean }>("POST", `/api/workouts/${id}/move`, { date, dry_run }),
  raceResult: (distance: string, time: string) =>
    request<{ old_vdot: number; new_vdot: number }>("POST", "/api/race-result", { distance, time }),
  regenerate: (body: unknown) => request<{ plan_id: number }>("POST", "/api/plan/regenerate", body),
  predictions: () => request<Prediction[]>("GET", "/api/predictions"),
  changes: () => request<Change[]>("GET", "/api/changes"),
};

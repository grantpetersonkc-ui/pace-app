import type { Category, Units, Zone } from "./api";

export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const DAYS_LONG = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** Parse "YYYY-MM-DD" as a local date (no timezone shift). */
export function parseDate(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function isoDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function addDays(s: string, n: number): string {
  const d = parseDate(s);
  d.setDate(d.getDate() + n);
  return isoDate(d);
}

/** 0 = Monday … 6 = Sunday */
export function weekday(s: string): number {
  return (parseDate(s).getDay() + 6) % 7;
}

export function fmtDay(s: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric" }) {
  return parseDate(s).toLocaleDateString(undefined, opts);
}

export function fmtDist(n: number, units: Units, digits = 1): string {
  return `${n.toFixed(digits).replace(/\.0$/, "")} ${units}`;
}

export const GOAL_LABEL: Record<string, string> = {
  "5k": "5K", "10k": "10K", half: "Half marathon", marathon: "Marathon", maintenance: "Maintenance",
};

/** One colour per phase, used everywhere phases appear. */
export const PHASE_STYLE: Record<string, { bar: string; text: string }> = {
  base: { bar: "bg-easy", text: "text-easy-text" }, reentry: { bar: "bg-easy", text: "text-easy-text" }, maintain: { bar: "bg-easy", text: "text-easy-text" },
  build: { bar: "bg-thr", text: "text-thr-text" }, peak: { bar: "bg-long", text: "text-long-text" }, taper: { bar: "bg-good", text: "text-good" },
};

export const PHASE_LABEL: Record<string, string> = {
  base: "Base", build: "Build", peak: "Peak", taper: "Taper", maintain: "Maintain", reentry: "Re-entry",
};

/** Colour tokens per workout type: bar (solid), text, tint (background). */
export const CATEGORY_STYLE: Record<Category, { label: string; bar: string; text: string; tint: string }> = {
  easy: { label: "Easy", bar: "bg-easy", text: "text-easy-text", tint: "bg-easy-tint" },
  recovery: { label: "Recovery", bar: "bg-easy", text: "text-easy-text", tint: "bg-easy-tint" },
  long: { label: "Long", bar: "bg-long", text: "text-long-text", tint: "bg-long-tint" },
  quality: { label: "Workout", bar: "bg-thr", text: "text-thr-text", tint: "bg-thr-tint" },
  race: { label: "Race", bar: "bg-accent", text: "text-accent-text", tint: "bg-accent-tint" },
};

export const ZONE_STYLE: Record<Zone, string> = {
  E: "text-easy-text", M: "text-long-text", T: "text-thr-text", I: "text-accent-text", R: "text-bad-text", RP: "text-long-text",
};

export const STATUS_LABEL: Record<string, string> = {
  planned: "Planned", completed: "Done", partial: "Partly done", missed: "Missed", skipped: "Skipped",
};

/** "7:30" (min per mile) -> "8.0 mph"; km pace -> km/h. */
export function speedFromPace(pace: string, units: Units): string {
  const [m, sec] = pace.split(":").map(Number);
  const perHour = 3600 / (m * 60 + (sec || 0));
  return `${perHour.toFixed(1)} ${units === "mi" ? "mph" : "km/h"}`;
}

export function greeting(d = new Date()): string {
  const h = d.getHours();
  return h < 12 ? "Morning" : h < 17 ? "Afternoon" : "Evening";
}

export const FEEL_LABEL: Record<string, string> = { great: "Great", ok: "Good", rough: "Rough", pain: "Pain" };

export const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;

export function todayStr(): string { return isoDate(new Date()); }

/** "9:41" -> 581 seconds */
export function paceSecs(p: string | null | undefined): number | null {
  if (!p) return null;
  const [m, s] = p.split(":").map(Number);
  return Number.isFinite(m) && Number.isFinite(s) ? m * 60 + s : null;
}
const fmtPace = (secs: number) => `${Math.floor(secs / 60)}:${String(Math.round(secs % 60)).padStart(2, "0")}`;

/** Coaching note when an easy-type run was clearly too fast (Runna-style). Null when it was fine. */
export function paceVerdict(category: string, target: { fast: string; slow: string } | undefined, runPace: string | null | undefined, units: Units): string | null {
  const fast = paceSecs(target?.fast), slow = paceSecs(target?.slow), run = paceSecs(runPace);
  if (fast == null || slow == null || run == null) return null;
  if (["easy", "long", "recovery"].includes(category) && run < fast - 10)
    return `${fmtPace(fast - run)}/${units} faster than your easy range (${target!.fast}–${target!.slow}). Easy days should feel easy; slowing down saves your legs for the hard sessions.`;
  return null;
}
export const runPace = (distance: number, duration: string): string | null => {
  const p = duration.split(":").map(Number);
  const secs = p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + p[1];
  return distance > 0 && secs > 0 ? fmtPace(secs / distance) : null;
};

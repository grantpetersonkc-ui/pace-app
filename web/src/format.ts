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

export const PHASE_LABEL: Record<string, string> = {
  base: "Base", build: "Build", peak: "Peak", taper: "Taper", maintain: "Maintain", reentry: "Re-entry",
};

export const CATEGORY_STYLE: Record<Category, { label: string; dot: string; chip: string }> = {
  easy: { label: "Easy", dot: "bg-emerald-400", chip: "bg-emerald-400/15 text-emerald-300" },
  recovery: { label: "Recovery", dot: "bg-teal-300", chip: "bg-teal-300/15 text-teal-200" },
  long: { label: "Long", dot: "bg-sky-400", chip: "bg-sky-400/15 text-sky-300" },
  quality: { label: "Quality", dot: "bg-amber-400", chip: "bg-amber-400/15 text-amber-300" },
  race: { label: "Race", dot: "bg-fuchsia-400", chip: "bg-fuchsia-400/15 text-fuchsia-300" },
};

export const ZONE_STYLE: Record<Zone, string> = {
  E: "text-emerald-300",
  M: "text-sky-300",
  T: "text-amber-300",
  I: "text-orange-400",
  R: "text-rose-400",
  RP: "text-fuchsia-300",
};

export const STATUS_LABEL: Record<string, string> = {
  planned: "Planned", completed: "Done", partial: "Partly done", missed: "Missed",
};

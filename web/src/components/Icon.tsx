/** A small, consistent line-icon set (24-unit grid, 2px strokes) used in place of text symbols. */
const PATHS: Record<string, string> = {
  clock: "M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z",
  distance: "M4 12h16M8 8l-4 4 4 4M16 8l4 4-4 4",
  heart: "M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z",
  alert: "M12 8v5M12 16.5v.5M10.3 3.9 2.6 17.4A2 2 0 0 0 4.3 20.4h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z",
  bolt: "M13 2 4 14h7l-1 8 9-12h-7z",
  plus: "M12 5v14M5 12h14",
  trend: "M3 17l6-6 4 4 8-8M15 7h6v6",
  refresh: "M20 11a8 8 0 0 0-14.6-4.5L4 8M4 4v4h4M4 13a8 8 0 0 0 14.6 4.5L20 16M20 20v-4h-4",
  target: "M12 12m-9 0a9 9 0 1 0 18 0 9 9 0 1 0-18 0M12 12m-5 0a5 5 0 1 0 10 0 5 5 0 1 0-10 0M12 12h.01",
  fuel: "M7 3h7v6a3.5 3.5 0 0 1-7 0zM10.5 12.5V21M7.5 21h6",
  check: "M20 6 9 17l-5-5",
  calendar: "M4 6h16v14H4zM4 10h16M9 3v4M15 3v4",
  flame: "M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2.5 1.5-4 2.5-5 .3 2 1.5 3 2.5 3 0-3-1-5 0-8z",
  star: "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z",
  shoe: "M3 16c0-3 2-6 4-7l3 2 4-1 7 4v3H3zM3 19h18",
};

export function Icon({ name, size = 16, className = "" }: { name: keyof typeof PATHS | string; size?: number; className?: string }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"
      strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d={PATHS[name] ?? PATHS.check} />
    </svg>
  );
}

/** Which icon a coach note shows, by its kind. */
export const NOTE_ICON: Record<string, string> = {
  pace: "clock", distance: "distance", effort: "heart", feel: "alert", fuel: "fuel", extra: "plus",
  context: "calendar", warmup: "flame", first: "star", milestone: "trend", shoe: "shoe",
};
export const NOTE_TONE: Record<string, string> = { good: "text-good", warn: "text-thr-text", bad: "text-bad-text" };

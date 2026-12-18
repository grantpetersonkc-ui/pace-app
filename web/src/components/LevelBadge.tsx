/** A level shown as a shield in the level's colour, with its number. */
export function LevelBadge({ index, colour, size = 40, progress, glow = false }: { index: number; colour: string; size?: number; progress?: number; glow?: boolean }) {
  const dark = ["#FFD60A", "#FF9F1C", "#3DDC84", "#E8E8E8"].includes(colour.toUpperCase());
  const r = 46, c = 2 * Math.PI * r;
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 100 100" style={glow ? { filter: `drop-shadow(0 0 ${size / 6}px ${colour}88)` } : undefined}>
      {progress != null && (
        <>
          <circle cx="50" cy="50" r={r} fill="none" stroke="var(--line)" strokeWidth="5" />
          <circle cx="50" cy="50" r={r} fill="none" stroke={colour} strokeWidth="5" strokeLinecap="round" transform="rotate(-90 50 50)"
            strokeDasharray={c} strokeDashoffset={c * (1 - Math.max(0.02, Math.min(1, progress)))} style={{ transition: "stroke-dashoffset 1s cubic-bezier(.2,.8,.2,1)" }} />
        </>
      )}
      <path d={progress != null ? "M50 16 L77 27 V52 C77 68 65 79 50 85 C35 79 23 68 23 52 V27 Z" : "M50 4 L88 19 V52 C88 74 72 90 50 97 C28 90 12 74 12 52 V19 Z"} fill={colour} />
      <text x="50" y={progress != null ? 60 : 64} textAnchor="middle" fontFamily="'Barlow Condensed', system-ui" fontWeight="900" fontStyle="italic"
        fontSize={progress != null ? 32 : 44} fill={dark ? "#000" : "#fff"}>{index}</text>
    </svg>
  );
}

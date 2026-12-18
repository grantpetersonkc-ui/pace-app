/** Animated stick-figure runner in orange shoes (still under "reduce motion"). */
const shoe = (ink: string) => (
  <>
    <path d="M95 166 Q95 162 99.5 163 L106 165 Q114 166 118 171 Q119.5 175.5 115 176 L97 176 Q93.5 176 94 172 Z" fill="var(--accent)" stroke="none" />
    <line x1="95" y1="175.5" x2="116" y2="175.5" stroke={ink} strokeWidth="2.5" />
  </>
);

/** color: the figure's colour (defaults to the theme's text colour); weight: stroke width in the 200-unit drawing. */
export function Runner({ size = 220, color = "var(--ink)", weight = 7 }: { size?: number; color?: string; weight?: number }) {
  const SHOE = shoe(color);
  return (
    <svg role="img" aria-label="Stick figure running" width={size} height={size * 0.83} viewBox="0 0 200 200" style={{ overflow: "visible" }}>
      <line className="track" x1="-20" y1="175" x2="220" y2="175" stroke="var(--accent)" strokeWidth="4" strokeLinecap="round" strokeDasharray="20 20" />
      <g className="rl" fill="none" stroke={color} strokeWidth={weight} strokeLinecap="round" strokeLinejoin="round">
        <g className="uaF" opacity="0.45"><line x1="106.6" y1="68" x2="106.6" y2="92" /><g className="faF"><line x1="106.6" y1="92" x2="106.6" y2="112" /></g></g>
        <g className="thB" opacity="0.45"><line x1="100" y1="104" x2="100" y2="138" /><g className="shB"><line x1="100" y1="138" x2="100" y2="170" />{SHOE}</g></g>
        <line x1="100" y1="104" x2="106.6" y2="66.6" />
        <circle cx="110.5" cy="50" r={11.5 + (weight - 7) * 0.6} fill={color} stroke="none" />
        <g className="thA"><line x1="100" y1="104" x2="100" y2="138" /><g className="shA"><line x1="100" y1="138" x2="100" y2="170" />{SHOE}</g></g>
        <g className="uaN"><line x1="106.6" y1="68" x2="106.6" y2="92" /><g className="faN"><line x1="106.6" y1="92" x2="106.6" y2="112" /></g></g>
      </g>
    </svg>
  );
}

import { useEffect, useRef, type KeyboardEvent } from "react";

const ROW = 36; // px per row; 5 rows visible like the iPhone Timer

export function parseTime(v: string): [number, number, number] {
  const p = v.trim().split(":").map((x) => Number(x));
  if (p.some((x) => !Number.isFinite(x))) return [0, 0, 0];
  if (p.length === 3) return [p[0], p[1], p[2]];
  if (p.length === 2) return [0, p[0], p[1]];
  return [0, 0, 0];
}

export function formatTime(h: number, m: number, s: number): string {
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** Hours / min / sec wheels. Value is "h:mm:ss" or "m:ss"; emits the shorter form when hours is 0. */
export function TimeWheel({ value, onChange, maxHours = 9, label, rows = 5 }: { value: string; onChange: (v: string) => void; maxHours?: number; label: string; rows?: 3 | 5 }) {
  const pad = (rows - 1) / 2;
  const [h, m, s] = parseTime(value);
  const set = (nh: number, nm: number, ns: number) => onChange(formatTime(nh, nm, ns));
  return (
    <div role="group" aria-label={label} className="relative rounded-[14px] bg-surface select-none" style={{ height: ROW * rows }}>
      <div aria-hidden="true" className="absolute inset-x-2 rounded-[10px] bg-raised pointer-events-none" style={{ top: ROW * pad, height: ROW }} />
      <div className="relative grid grid-cols-3 px-2">
        <Column count={maxHours + 1} value={Math.min(h, maxHours)} onChange={(x) => set(x, m, s)} unit="hr" name="Hours" pad={pad} />
        <Column count={60} value={Math.min(m, 59)} onChange={(x) => set(h, x, s)} unit="min" name="Minutes" pad={pad} />
        <Column count={60} value={Math.min(s, 59)} onChange={(x) => set(h, m, x)} unit="sec" name="Seconds" pad={pad} />
      </div>
    </div>
  );
}

function Column({ count, value, onChange, unit, name , pad = 2}: { count: number; value: number; onChange: (v: number) => void; unit: string; name: string ; pad?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const userScrolling = useRef(false);
  const touching = useRef(false); // only a finger, mouse wheel or drag counts as the person changing the value

  // follow outside changes (screenshot fill, defaults) unless the finger is on the wheel
  useEffect(() => {
    const el = ref.current;
    if (el && !userScrolling.current && Math.round(el.scrollTop / ROW) !== value) el.scrollTop = value * ROW;
  }, [value]);

  const onScroll = () => {
    if (!touching.current) return; // our own scrollTop updates
    userScrolling.current = true;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      userScrolling.current = false;
      touching.current = false;
      const el = ref.current;
      if (!el) return;
      const i = Math.max(0, Math.min(count - 1, Math.round(el.scrollTop / ROW)));
      if (i !== value) onChange(i);
    }, 110);
  };
  const go = (i: number) => {
    const n = Math.max(0, Math.min(count - 1, i));
    touching.current = true;
    ref.current?.scrollTo({ top: n * ROW, behavior: "smooth" });
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowUp") { e.preventDefault(); onChange(Math.max(0, value - 1)); }
    if (e.key === "ArrowDown") { e.preventDefault(); onChange(Math.min(count - 1, value + 1)); }
  };

  return (
    <div className="relative overflow-hidden" style={{ height: ROW * (pad * 2 + 1) }}>
      <div ref={ref} onScroll={onScroll} onKeyDown={onKey} tabIndex={0}
        onPointerDown={() => { touching.current = true; }} onTouchStart={() => { touching.current = true; }} onWheel={() => { touching.current = true; }}
        role="spinbutton" aria-label={name} aria-valuemin={0} aria-valuemax={count - 1} aria-valuenow={value} aria-valuetext={`${value} ${unit}`}
        className="wheel overflow-y-scroll snap-y snap-mandatory outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-[10px]"
        style={{ height: ROW * (pad * 2 + 1), paddingTop: ROW * pad, paddingBottom: ROW * pad }}>
        {Array.from({ length: count }, (_, i) => (
          <div key={i} onClick={() => go(i)} className="snap-center flex items-center justify-end pr-[46%] tabular cursor-pointer"
            style={{ height: ROW }}>
            <span className={`text-[22px] ${i === value ? "text-ink font-semibold" : "text-muted"}`}>{i}</span>
          </div>
        ))}
      </div>
      <span aria-hidden="true" className="absolute left-[56%] text-[15px] font-semibold text-ink pointer-events-none" style={{ top: ROW * pad, lineHeight: `${ROW}px` }}>{unit}</span>
    </div>
  );
}

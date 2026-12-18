import { useEffect, useRef, useState } from "react";

const reduce = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Counts from the previous value (0 on first show) to the new one. */
const lastById = new Map<string, number>();

export function CountUp({ value, decimals = 0, ms = 700, id }: { value: number; decimals?: number; ms?: number; id?: string }) {
  const start = reduce() ? value : id && lastById.has(id) ? lastById.get(id)! : 0;
  const [shown, setShown] = useState(start);
  const from = useRef(start);
  useEffect(() => {
    if (reduce()) { setShown(value); return; }
    const a = from.current, t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      const e = 1 - Math.pow(1 - k, 3);
      setShown(a + (value - a) * e);
      if (k < 1) raf = requestAnimationFrame(step); else { from.current = value; if (id) lastById.set(id, value); }
    };
    raf = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(raf); from.current = value; if (id) lastById.set(id, value); };
  }, [value, ms]);
  return <>{shown.toFixed(Number.isInteger(value) ? 0 : decimals)}</>;
}

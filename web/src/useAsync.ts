import { useCallback, useEffect, useRef, useState } from "react";

/** Load data; reloads automatically whenever local data changes ("pace:changed"). */
const cache = new Map<string, unknown>();
export const clearAsyncCache = () => cache.clear();

/** Shows the last result for the same query straight away (no spinner flash when you come back to a screen),
 *  then refreshes it in the background. */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const key = fn.toString() + JSON.stringify(deps);
  const [data, setData] = useState<T | null>(() => (cache.get(key) as T | undefined) ?? null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(() => !cache.has(key));
  // what's on screen now, as text, so an identical refresh doesn't re-render the page
  const shown = useRef<string | null>(cache.has(key) ? JSON.stringify(cache.get(key)) : null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(fn, deps);
  const reload = useCallback(async () => {
    if (shown.current === null) setLoading(true);
    try {
      const v = await run();
      cache.set(key, v);
      const txt = JSON.stringify(v);
      if (txt !== shown.current) { shown.current = txt; setData(v); }
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [run]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    // a new query (deps changed) starts from its own cache entry
    if (!cache.has(key)) { shown.current = null; }
    else if (shown.current !== JSON.stringify(cache.get(key))) { shown.current = JSON.stringify(cache.get(key)); setData(cache.get(key) as T); }
    void reload();
    const on = () => void reload();
    window.addEventListener("pace:changed", on);
    return () => window.removeEventListener("pace:changed", on);
  }, [reload]); // eslint-disable-line react-hooks/exhaustive-deps
  return { data, error, loading, reload };
}

import { useCallback, useEffect, useState } from "react";

/** Load data; reloads automatically whenever local data changes ("pace:changed"). */
const cache = new Map<string, unknown>();
export const clearAsyncCache = () => cache.clear();

/** Shows the last result for the same query straight away (no spinner flash when you come back to a screen),
 *  then refreshes it in the background. */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const key = fn.toString() + JSON.stringify(deps);
  const [data, setData] = useState<T | null>(() => (cache.get(key) as T | undefined) ?? null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(fn, deps);
  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const v = await run();
      cache.set(key, v);
      setData(v);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [run]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    void reload();
    const on = () => void reload();
    window.addEventListener("pace:changed", on);
    return () => window.removeEventListener("pace:changed", on);
  }, [reload]);
  return { data, error, loading, reload };
}

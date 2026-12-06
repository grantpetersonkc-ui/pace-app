import { useCallback, useEffect, useState } from "react";

/** Load data; reloads automatically whenever local data changes ("pace:changed"). */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(fn, deps);
  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await run());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [run]);
  useEffect(() => {
    void reload();
    const on = () => void reload();
    window.addEventListener("pace:changed", on);
    return () => window.removeEventListener("pace:changed", on);
  }, [reload]);
  return { data, error, loading, reload };
}

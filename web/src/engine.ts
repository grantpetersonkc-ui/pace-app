/** Talks to the Python engine running in a Web Worker (see public/engine-worker.js). */
let worker: Worker | null = null;
let seq = 0;
const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL("engine-worker.js", document.baseURI), { type: "module" });
    worker.onmessage = (e: MessageEvent<{ id: number; result?: string; error?: string }>) => {
      const p = pending.get(e.data.id);
      if (!p) return;
      pending.delete(e.data.id);
      if (e.data.error) return p.reject(new Error(`Engine failed to start: ${e.data.error}`));
      const out = JSON.parse(e.data.result!) as { ok?: unknown; error?: string };
      if (out.error) p.reject(new Error(out.error));
      else p.resolve(out.ok);
    };
  }
  return worker;
}

export function callEngine<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const id = ++seq;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
    getWorker().postMessage({ id, fn, payload: JSON.stringify(args) });
  });
}

/** Start loading Python early (it takes a couple of seconds the first time). */
export function warmUp() {
  void callEngine("defaults").catch(() => undefined);
}

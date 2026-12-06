/* Module worker. Runs the Python training engine (engine/) inside Pyodide, off the main thread.
   Messages in:  {id, fn, payload}   (payload is a JSON string)
   Messages out: {id, result}        (result is the JSON string from engine.bridge.call)
                 {id, error}         (startup failure) */
import { loadPyodide } from "/pyodide/pyodide.mjs";

let ready = null;

async function boot() {
  const pyodide = await loadPyodide({ indexURL: "/pyodide/" });
  const bundle = await (await fetch("/engine-bundle.json")).json();
  for (const [path, text] of Object.entries(bundle)) {
    const full = "/home/pyodide/" + path;
    const dir = full.slice(0, full.lastIndexOf("/"));
    pyodide.FS.mkdirTree(dir);
    pyodide.FS.writeFile(full, text);
  }
  pyodide.runPython("import sys; sys.path.insert(0, '/home/pyodide')\nfrom engine.bridge import call");
  return pyodide.globals.get("call");
}

self.onmessage = async (e) => {
  const { id, fn, payload } = e.data;
  try {
    ready = ready || boot();
    const call = await ready;
    self.postMessage({ id, result: call(fn, payload) });
  } catch (err) {
    ready = null;
    self.postMessage({ id, error: String(err && err.message ? err.message : err) });
  }
};

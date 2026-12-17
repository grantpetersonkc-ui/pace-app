/* Module worker. Runs the Python training engine (engine/) inside Pyodide, off the main thread.
   Messages in:  {id, fn, payload}   (payload is a JSON string)
   Messages out: {id, result}        (result is the JSON string from engine.bridge.call)
                 {id, error}         (startup failure) */
import { loadPyodide } from "./pyodide/pyodide.mjs";

let ready = null;

async function boot() {
  const b64 = await (await fetch(new URL("./pyodide/python_stdlib.b64.txt", self.location.href))).text();
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const stdLibURL = URL.createObjectURL(new Blob([bytes], { type: "application/zip" }));
  const pyodide = await loadPyodide({ indexURL: new URL("./pyodide/", self.location.href).href, stdLibURL });
  const bundle = await (await fetch(new URL("./engine-bundle.json", self.location.href))).json();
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

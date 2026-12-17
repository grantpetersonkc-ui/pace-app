// Copies runtime assets into web/public before dev/build (all gitignored):
//  - public/engine-bundle.json : the Python engine sources + workout JSON
//  - public/pyodide/           : the Python runtime (self-hosted, works offline)
//  - public/tesseract/         : OCR worker, core and English data (loaded only when reading a screenshot)
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const web = join(dirname(fileURLToPath(import.meta.url)), "..");
const root = join(web, "..");
const pub = join(web, "public");
const nm = join(web, "node_modules");

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? (name === "__pycache__" ? [] : walk(p)) : [p];
  });
}

// 1. engine bundle
const files = {};
for (const p of walk(join(root, "engine"))) {
  if (p.endsWith(".py") || p.endsWith(".json")) files[relative(root, p).split("\\").join("/")] = readFileSync(p, "utf8");
}
writeFileSync(join(pub, "engine-bundle.json"), JSON.stringify(files));

// 2. pyodide runtime
const py = join(pub, "pyodide");
rmSync(py, { recursive: true, force: true });
mkdirSync(py, { recursive: true });
for (const f of ["pyodide.mjs", "pyodide.asm.mjs", "pyodide.asm.wasm", "pyodide-lock.json"]) {
  cpSync(join(nm, "pyodide", f), join(py, f));
}
// The standard library ships as base64 text: some static hosts (and claude.ai artifacts) won't serve .zip files.
writeFileSync(join(py, "python_stdlib.b64.txt"), readFileSync(join(nm, "pyodide", "python_stdlib.zip")).toString("base64"));

// 3. tesseract (OCR)
const ts = join(pub, "tesseract");
rmSync(ts, { recursive: true, force: true });
mkdirSync(join(ts, "lang"), { recursive: true });
cpSync(join(nm, "tesseract.js", "dist", "worker.min.js"), join(ts, "worker.min.js"));
for (const f of readdirSync(join(nm, "tesseract.js-core"))) {
  if (/^tesseract-core-(relaxedsimd-|simd-)?lstm\.wasm\.js$/.test(f)) cpSync(join(nm, "tesseract.js-core", f), join(ts, f));
}
cpSync(join(nm, "@tesseract.js-data", "eng", "4.0.0_best_int", "eng.traineddata.gz"), join(ts, "lang", "eng.traineddata.gz"));

console.log(`prepared: ${Object.keys(files).length} engine files, pyodide, tesseract` + (existsSync(py) ? "" : " (pyodide missing!)"));

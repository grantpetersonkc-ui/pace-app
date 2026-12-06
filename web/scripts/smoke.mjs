// Runs the bundled Python engine inside Pyodide (under Node) to check the phone build works end to end.
import { loadPyodide } from "pyodide";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const bundle = JSON.parse(readFileSync(join(here, "..", "public", "engine-bundle.json"), "utf8"));
const py = await loadPyodide();
for (const [path, text] of Object.entries(bundle)) {
  const full = "/home/pyodide/" + path;
  py.FS.mkdirTree(full.slice(0, full.lastIndexOf("/")));
  py.FS.writeFile(full, text);
}
py.runPython("import sys; sys.path.insert(0, '/home/pyodide')\nfrom engine.bridge import call");
const call = py.globals.get("call");
const rpc = (fn, args) => {
  const out = JSON.parse(call(fn, JSON.stringify(args)));
  if (out.error) throw new Error(`${fn}: ${out.error}`);
  return out.ok;
};

const today = "2026-12-06";
let state = rpc("onboard", {
  state: null, today,
  body: { units: "mi", goal: "half", race_date: "2027-03-14", weekly: 15, longest_run: 6, runs_per_week: 4,
          long_run_day: 5, rest_days: [6], experience: "intermediate", fitness: { distance: "5k", time: "24:30" } },
});
const plan = rpc("plan_view", { state });
const res = rpc("log_run", { state, today, run: { date: "2026-12-06", distance: 3.1, duration: "30:15", rpe: 4, feel: "ok" } });
state = res.state;
const parsed = rpc("parse_screenshot", { text: "Yesterday\nDistance 5.02 mi\nMoving Time 47:46\nAvg Heart Rate 148 bpm", today, units: "mi" });
if (plan.weeks.length < 8 || rpc("runs_view", { state }).length !== 1 || parsed.distance !== 5.02 || parsed.duration !== "47:46")
  throw new Error("smoke check failed");
console.log(`engine OK in Pyodide: ${plan.weeks.length} weeks, VDOT ${plan.vdot}, log -> "${res.message}"`);

// The Compare page: which cars are columns (saved on this device) and each one's results. A column's results
// (lib/compare profileMetrics, ~0.1 s) are worked out one column at a time, off the render, and kept by signature,
// so a column only reruns when its profile or the test inputs change.
import { create } from 'zustand';
import { profileMetrics } from '../lib/compare.js';
import { loadJSON, saveJSON } from '../lib/format.js';

const KEY = 'baja-compare-v1', OBJ_KEY = 'baja-compare-objective';
export const MAX_COLUMNS = 6;
const readPicked = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, MAX_COLUMNS) : ['current']);

export const useCompare = create((set, get) => {
  let queue = [], timer = 0;
  // one column per tick, so the page paints between them
  const pump = () => {
    timer = 0;
    const job = queue.shift();
    if (!job) return;
    let metrics;
    try { metrics = profileMetrics(job.profile, job.sim); } catch (e) { metrics = { error: e.message }; }
    if (get().wanted.has(job.sig)) set((s) => ({ results: { ...s.results, [job.sig]: metrics } }));
    timer = setTimeout(pump, 0);
  };
  return {
    picked: readPicked(loadJSON(KEY, null)), // column keys in order: 'current' (what's on screen) or a profile id
    baseline: null, // the column key differences are shown from (null: the first column)
    results: {}, // signature -> metrics
    wanted: new Set(),

    setPicked: (picked) => { const p = readPicked(picked); set({ picked: p }); saveJSON(KEY, p); },
    setBaseline: (baseline) => set({ baseline }),
    // the team objective the cars are scored against (its name), or null
    objective: (() => { const v = loadJSON(OBJ_KEY, null); return typeof v === 'string' ? v : null; })(),
    setObjective: (name) => { set({ objective: name || null }); saveJSON(OBJ_KEY, name || null); },
    // The columns now on the page: [{ sig, profile, sim }]. Results for others are dropped; missing ones are queued.
    request: (jobs) => {
      const wanted = new Set(jobs.map((j) => j.sig)), { results } = get();
      set({ wanted, results: Object.fromEntries(Object.entries(results).filter(([sig]) => wanted.has(sig))) });
      queue = jobs.filter((j) => !(j.sig in get().results));
      if (queue.length && !timer) timer = setTimeout(pump, 0);
    },
  };
});

// The Compare panel's results: the car on screen and the car compared with it (state/overlay, the same choice that draws
// it on every chart). A car's results (lib/compare profileMetrics, ~0.1 s) are worked out one at a time, off the
// render, and kept by signature, so a column only reruns when its profile or the test inputs change. Also the team
// objective the cars are scored against.
import { create } from 'zustand';
import { profileMetrics } from '../lib/compare.js';
import { loadJSON, saveJSON } from '../lib/format.js';
import { useOverlay } from './overlay.js';

const OBJ_KEY = 'baja-compare-objective';
// The Compare panel used to keep its own list of cars (`baja-compare-v1`); its first saved car becomes the compared car
// if none is chosen yet, once.
const OLD_KEY = 'baja-compare-v1';
const old = loadJSON(OLD_KEY, null);
if (Array.isArray(old)) {
  const id = old.find((x) => typeof x === 'string' && x !== 'current');
  if (id && !useOverlay.getState().id) useOverlay.getState().show(id);
  try { globalThis.localStorage?.removeItem(OLD_KEY); } catch { /* storage unavailable */ }
}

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
    results: {}, // signature -> metrics
    wanted: new Set(),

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

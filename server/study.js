// /api/study: design studies on the server, for agents (the MCP tools in server/mcp.js call the same handlers) and
// scripts. Every number is lib/evaluate's, so it is the pages' own. A car is "default", "current" (the car on screen,
// server/live), a saved profile's id, or a profile object; `changes` edit it first (lib/evaluate applyChanges).
//   GET  /model                                         -> settings, test inputs and metrics, with what each means
//   POST /evaluate { car, changes?, tests?, metrics?, objective?, history?, withProfile? } -> { name, status, statusBy, moved?,
//                  metrics, objective?, history? (one scenario over time), profile? }
//   POST /compare  { cars: [{ car, changes?, name? }], baseline?, tests?, metrics? } -> { cars (with moved?), baseline, rows }
//   POST /sweep    { car, changes?, path, values | from, to, steps, by?, after?, tests?, metrics? } -> { path, points, metrics }
//   POST /optimize { car, changes?, axle, settings? (mine | defaults), preset?, variables?, pairs?, targets?, tests?,
//                  metrics? } -> lib/evaluate
//                  optimizeCar's result (targets before / after, broken, moved) with the changed car's checks; run in a
//                  worker thread (server/optimize-worker.js) so the server keeps answering
// moved: the hardpoints the changes moved (lib/evaluate movedPoints), so a fitTieRod's result is visible.
// evaluate, compare and sweep take objective: a saved objective's name or one inline (lib/evaluate readObjective); each
// car (or point) then gets its score and the limits it breaks.
// A bad request is a 400 saying what is wrong; an unknown profile id a 404.
import { Worker } from 'node:worker_threads';
import express from 'express';
import { applyChanges, compareCars, defaultProfile, describeModel, evaluateCar, metricsCache, movedPoints, readObjective, readTests, scenarioHistory, sweepCar } from '../src/lib/evaluate.js';
import { readProfile } from '../src/lib/profiles.js';
import { asLive } from './live.js';

const MAX_CARS = 8, OPTIMIZE_MS = 30000;

// lib/evaluate optimizeCar in a worker thread. Resolves to its result or { error }.
function inWorker(data) {
  return new Promise((resolve) => {
    const w = new Worker(new URL('./optimize-worker.js', import.meta.url), { workerData: data });
    const timer = setTimeout(() => { w.terminate(); resolve({ error: `The search took longer than ${OPTIMIZE_MS / 1000} s and was stopped.` }); }, OPTIMIZE_MS);
    w.once('message', (m) => { clearTimeout(timer); resolve(m); w.terminate(); });
    w.once('error', (e) => { clearTimeout(timer); resolve({ error: e.message }); });
  });
}
const bad = (message, status = 400) => Object.assign(new Error(message), { status, expose: true });

// The same handlers for HTTP and MCP: each takes the request body and returns the result, or throws `bad`.
export function studyHandlers(x) {
  const live = asLive(x), store = live.store;
  const run = metricsCache();
  // { name, profile, moved? } of a car reference, with its changes made
  const car = (ref, changes) => {
    let name, profile;
    if (ref === undefined || ref === 'default') { name = 'Default car'; profile = defaultProfile(); }
    else if (ref === 'current') {
      const c = live.current();
      if (!c) throw bad('No browser has the app open on this server, so there is no car on screen. Ask the user to open it, or use a saved profile.', 404);
      name = 'Car on screen'; profile = c.profile;
    }
    else if (typeof ref === 'string') {
      const e = store.get(ref);
      if (!e) throw bad(`No saved profile has the id "${ref}". list_profiles (GET /api/profiles) gives the ids.`, 404);
      name = e.name; profile = readProfile(e.profile);
    } else {
      try { profile = readProfile(ref); } catch (e) { throw bad(`The car is not a valid profile: ${e.message}`); }
      name = 'Car';
    }
    if (changes !== undefined) {
      const from = profile;
      try { profile = applyChanges(profile, changes); } catch (e) { throw bad(`Change refused: ${e.message}`); }
      if (changes.length) { const moved = movedPoints(from, profile); return { name: `${name} (changed)`, profile, ...(Object.keys(moved).length ? { moved } : {}) }; }
    }
    return { name, profile };
  };
  const tests = (t) => { try { return readTests(t); } catch (e) { throw bad(e.message); } };
  // an objective: a saved one's name, or one given inline (lib/evaluate readObjective)
  const objective = (o) => {
    if (o === undefined) return undefined;
    if (typeof o === 'string') {
      const s = store.objective && store.objective(o);
      if (!s) throw bad(`No saved objective is called "${o}". GET /api/objectives (list_objectives) lists them.`, 404);
      return readObjective(s.objective);
    }
    try { return readObjective(o); } catch (e) { throw bad(e.message); }
  };
  const study = (f) => { try { return f(); } catch (e) { throw e.status ? e : bad(e.message); } };
  const body = (b) => (b && typeof b === 'object' ? b : {});

  return {
    model: () => describeModel(),
    // a car reference's profile: "current", "default" or a saved id, with optional changes
    profile: (ref, changes) => { const c = car(ref, changes); return { name: c.name, profile: c.profile }; },
    evaluate: (b) => {
      b = body(b);
      const c = car(b.car, b.changes), t = tests(b.tests);
      const out = study(() => evaluateCar(c.profile, t, { metrics: b.metrics, objective: objective(b.objective), run }));
      if (b.history !== undefined) out.history = study(() => scenarioHistory(c.profile, t, b.history));
      return { name: c.name, ...(c.moved ? { moved: c.moved } : {}), ...out, ...(b.withProfile ? { profile: c.profile } : {}) };
    },
    compare: (b) => {
      b = body(b);
      if (!Array.isArray(b.cars) || !b.cars.length) throw bad('Give cars: [{ car, changes?, name? }].');
      if (b.cars.length > MAX_CARS) throw bad(`Compare at most ${MAX_CARS} cars at a time.`);
      const cars = b.cars.map((x, i) => {
        const c = car(x && typeof x === 'object' && !x.vehicle ? x.car : x, x && x.changes);
        return { name: (x && typeof x.name === 'string' && x.name.trim()) || c.name || `Car ${i + 1}`, profile: c.profile, moved: c.moved };
      });
      const t = tests(b.tests);
      const out = study(() => compareCars(cars, t, { baseline: b.baseline ?? 0, metrics: b.metrics, objective: objective(b.objective), run }));
      out.cars.forEach((x, i) => { if (cars[i].moved) x.moved = cars[i].moved; });
      return out;
    },
    // async: the search runs in a worker
    optimize: async (b) => {
      b = body(b);
      const c = car(b.car, b.changes), t = tests(b.tests);
      if (b.axle !== 'front' && b.axle !== 'rear') throw bad('Say which axle: front or rear.');
      const { preset, variables, pairs, targets } = b;
      // start from the user's own Optimize tab settings when the page has shared them, unless asked for the defaults
      const mine = live.current() && live.current().opt;
      if (b.settings !== undefined && b.settings !== 'mine' && b.settings !== 'defaults') throw bad('settings must be "mine" or "defaults".');
      const saved = b.settings === 'defaults' ? null : mine;
      if (b.settings === 'mine' && !mine) throw bad('No page has shared its Optimize settings: ask the user to open the app, or use settings "defaults".', 404);
      const r = await inWorker({ profile: c.profile, axle: b.axle, request: { preset, variables, pairs, targets }, tests: t, saved });
      if (r.error) throw bad(`Optimize: ${r.error}`);
      const after = study(() => evaluateCar(r.profile, t, { metrics: b.metrics ?? [`steer-${b.axle}`, `sag-${b.axle}`, `limit-${b.axle}`, `width-${b.axle}`, `droplimit-${b.axle}`, `travel-${b.axle}`, `rc-${b.axle}`, `clearance-${b.axle}`], run }));
      const { profile, ...rest } = r;
      return { name: c.name, axle: b.axle, settingsFrom: saved ? 'the user\'s Optimize tab' : 'the defaults', ...rest, status: after.status, statusBy: after.statusBy, metrics: after.metrics, ...(b.withProfile ? { profile } : {}), _profile: profile };
    },
    sweep: (b) => {
      b = body(b);
      const c = car(b.car, b.changes), t = tests(b.tests);
      const { path, variable, values, from, to, steps, by, after, metrics } = b;
      if (path === undefined && variable === undefined) throw bad('Give path (a setting or tests.<key>) or variable ({ axle, id }).');
      if (after !== undefined && !Array.isArray(after)) throw bad('after must be a list of changes.');
      return { name: c.name, ...study(() => sweepCar(c.profile, t, { path, values, from, to, steps, by: Boolean(by), after, metrics, objective: objective(b.objective), run, ...(variable ? { variable } : {}) })) };
    },
  };
}

export function studyRouter(live) {
  const h = studyHandlers(live);
  const r = express.Router();
  r.use(express.json({ limit: '1mb' }));
  r.get('/model', (req, res) => res.json(h.model()));
  for (const k of ['evaluate', 'compare', 'sweep']) r.post(`/${k}`, (req, res) => res.json(h[k](req.body)));
  r.post('/optimize', async (req, res, next) => { try { const { _profile, ...out } = await h.optimize(req.body); res.json(out); } catch (e) { next(e); } });
  r.use((err, req, res, next) => (err.type === 'entity.parse.failed' ? res.status(400).json({ error: 'The request is not valid JSON.' }) : next(err)));
  return r;
}

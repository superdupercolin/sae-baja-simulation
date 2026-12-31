// /api/study: design studies on the server, for agents (the MCP tools in server/mcp.js call the same handlers) and
// scripts. Every number is lib/evaluate's, so it is the pages' own. A car is "default", "current" (the car on screen,
// server/live), a saved profile's id, or a profile object; `changes` edit it first (lib/evaluate applyChanges).
//   GET  /model                                         -> settings, test inputs and metrics, with what each means
//   POST /evaluate { car, changes?, tests?, testBase?, metrics?, objective?, history?, limits?, withProfile? } -> { name, status,
//                  statusBy, moved?, metrics, objective?, history? (one scenario over time), limits? (every test's
//                  extremes against their thresholds, lib/evaluate testLimits), profile? }
//   POST /compare  { cars: [{ car, changes?, name? }], baseline?, tests?, metrics? } -> { cars (with moved?), baseline, rows }
//   POST /sweep    { car, changes?, path, values | from, to, steps, by?, after?, tests?, metrics? } -> { path, points, metrics }
//   POST /optimize { car, changes?, axle, settings? (mine | defaults), preset?, variables?, pairs?, targets?, tests?,
//                  metrics? } -> lib/evaluate
//                  optimizeCar's result (targets before / after, broken, moved) with the changed car's checks; run in a
//                  worker thread (server/optimize-worker.js) so the server keeps answering
//   POST /optimize-car { car, changes?, objective, variables, checks? (pass | ignore), seconds?, tests?, testBase? }
//                  -> 202 a job (server/jobs.js) running lib/carOptimizer in a worker: the whole car searched over the
//                  variables against the objective for up to `seconds` (default 120, 5 to 900)
//   GET  /jobs, GET /jobs/:id (?profile=1 adds the result's car), DELETE /jobs/:id (cancel: the best car so far is kept)
// optimize and optimize-car take show (true: the user's open pages draw the search's car beside theirs as it goes, in
// the agent's preview, server/live; when it ends a better car is saved as a proposal and shown in its place), label
// (what the screen calls it), note (why) and propose ({ name, note } for the saved proposal; label and note by default).
// moved: the hardpoints the changes moved (lib/evaluate movedPoints), so a fitTieRod's result is visible.
// tests are changes to the test inputs the page last sent (server/live), so results match the user's screen, or to the
// defaults when no page has sent them or testBase is "defaults"; every result says which in testsFrom.
// evaluate, compare and sweep take objective: a saved objective's name or one inline (lib/evaluate readObjective); each
// car (or point) then gets its score and the limits it breaks.
// evaluate and compare judge each car's frame too (lib/frameCar frameMetrics on the frame solver's answer, server/frame
// analyzeFrame) when metrics is left out or names a frame row, so they answer asynchronously; the frame's results are
// kept by car and test inputs. The rules measure from the default seat (the user's drawn seat is a view setting the
// server doesn't have).
// A bad request is a 400 saying what is wrong; an unknown profile id a 404.
import { Worker } from 'node:worker_threads';
import { randomUUID } from 'node:crypto';
import express from 'express';
import { applyChanges, compareCars, defaultProfile, describeModel, evaluateCar, metricsCache, movedPoints, readObjective, readTests, scenarioHistory, sweepCar, testLimits } from '../src/lib/evaluate.js';
import { BUDGET, readCarVariables } from '../src/lib/carOptimizer.js';
import { buildCar, COMPARE_GROUPS, signature } from '../src/lib/compare.js';
import { DRIVER_DEFAULTS, seatReference } from '../src/lib/driver.js';
import { frameMetrics, frameRequest } from '../src/lib/frameCar.js';
import { analyzeFrame } from './frame.js';
import { readProfile } from '../src/lib/profiles.js';
import { TEMPLATES, templateById } from '../src/lib/templates.js';
import { asLive } from './live.js';

const MAX_CARS = 8, OPTIMIZE_MS = 30000, FRAMES_KEPT = 50;
// the rows that need the frame solver, and whether a request's metrics name one (all of them when left out)
const FRAME_IDS = new Set(COMPARE_GROUPS.flatMap((g) => g.rows).filter((r) => r.frame).map((r) => r.id));
const wantsFrame = (metrics) => metrics === undefined || (Array.isArray(metrics) && metrics.some((id) => FRAME_IDS.has(id)));
const seatOf = (profile) => seatReference({ ...DRIVER_DEFAULTS, ...profile.seat });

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
const iso = (t) => (t ? new Date(t).toISOString() : undefined);
// A job as agents see it: the result's car only when asked for (it is long); what to do next.
function jobView(j, withProfile = false) {
  const { result, at, startedAt, finishedAt, ...rest } = j;
  const out = { ...rest, at: iso(at), ...(startedAt ? { startedAt: iso(startedAt) } : {}), ...(finishedAt ? { finishedAt: iso(finishedAt) } : {}) };
  if (result) {
    const { profile, ...r } = result;
    out.result = { ...r, ...(withProfile ? { profile } : {}) };
  }
  if (j.cancelledBy === 'user') out.next = 'The user stopped this search from their screen. result is the best car it had found; ask them what they want next.';
  else if (j.status === 'queued' || j.status === 'running') out.next = 'Still searching: check it again (check_job, GET /api/study/jobs/:id) in a while, or cancel it to keep the best car so far.';
  else if (result && !result.improved) out.next = 'Nothing better than the car as given was found in these ranges: widen them, allow other variables, or relax the objective.';
  else if (result) out.next = 'result.changes reproduce the car: pass them to evaluate_car, compare_cars or propose_car. Read broken and atRangeLimit first.';
  return out;
}

// The same handlers for HTTP and MCP: each takes the request body and returns the result, or throws `bad`.
export function studyHandlers(x) {
  const live = asLive(x), store = live.store;
  const run = metricsCache();
  // A car's frame judged under the test inputs (lib/frameCar frameMetrics), kept by signature; an answer that the
  // solver isn't running isn't kept, so the next request tries again.
  const frames = new Map();
  const frameOf = async (profile, t) => {
    const sig = signature(profile, t);
    if (frames.has(sig)) return frames.get(sig);
    const car = buildCar(profile, t);
    if (car.error) return null;
    let answer;
    try { answer = await analyzeFrame(frameRequest(profile.frame, car)); } catch (e) { answer = { error: e.expose ? e.message : 'The frame analysis failed.', offline: e.status === 503 }; }
    const f = frameMetrics(profile.frame, car, t, answer, seatOf(profile));
    if (!f.offline) { frames.set(sig, f); if (frames.size > FRAMES_KEPT) frames.delete(frames.keys().next().value); }
    return f;
  };
  // run, with each car's frame merged in when the metrics need it
  const runWithFrames = async (profiles, t, metrics) => {
    if (!wantsFrame(metrics)) return run;
    const fs = new Map(await Promise.all(profiles.map(async (p) => [signature(p, t), await frameOf(p, t)])));
    return (p, tt) => { const m = run(p, tt), f = fs.get(signature(p, tt)); return f && !m.error ? { ...m, frame: f } : m; };
  };
  // { name, profile, moved? } of a car reference, with its changes made
  const car = (ref, changes) => {
    let name, profile;
    if (ref === undefined || ref === 'default') { name = 'Default car'; profile = defaultProfile(); }
    else if (ref === 'current') {
      const c = live.current();
      if (!c) throw bad('No page has sent its car to this server yet, so there is no car on screen. Ask the user to open the app, or use a saved profile.', 404);
      // kept on the server, so it is the car as the user left it when no page is open
      name = live.pages() ? 'Car on screen' : 'Last car on screen'; profile = c.profile;
    }
    else if (typeof ref === 'string' && ref.startsWith('template:')) {
      const t = templateById(ref.slice('template:'.length));
      if (!t) throw bad(`No starting car "${ref}". The templates are ${TEMPLATES.map((x) => `template:${x.id}`).join(', ')}.`, 404);
      name = t.name; profile = t.profile;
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
  // the test inputs of a request: { t, from }. b.tests changes the user's own (the page's) or, with testBase "defaults"
  // or no page open, the defaults; testBase "mine" insists on the user's own.
  const tests = (b) => {
    const base = b.testBase;
    if (base !== undefined && base !== 'mine' && base !== 'defaults') throw bad('testBase must be "mine" or "defaults".');
    const mine = live.current() && live.current().tests;
    if (base === 'mine' && !mine) throw bad('No page has shared its test inputs: ask the user to open the app, or use testBase "defaults".', 404);
    const from = base === 'defaults' ? null : mine;
    try { return { t: readTests(b.tests, from), from: from ? 'the user\'s test inputs' : 'the defaults' }; } catch (e) { throw bad(e.message); }
  };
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
  // what a search shown on the screen is called and why, and what its result is saved as: { show, label, note, name,
  // saveNote(fallback) }
  const showing = (b, label) => {
    if (b.show !== undefined && typeof b.show !== 'boolean') throw bad('show must be true or false.');
    if (b.label !== undefined && (typeof b.label !== 'string' || !b.label.trim() || b.label.length > 48)) throw bad('label is 1 to 48 characters.');
    if (b.note !== undefined && (typeof b.note !== 'string' || b.note.length > 2000)) throw bad('note is at most 2000 characters.');
    const p = b.propose;
    if (p !== undefined && !(p && typeof p.name === 'string' && p.name.trim() && p.name.length <= 48)) throw bad('propose is { name (1 to 48 characters), note }.');
    const shown = { show: Boolean(b.show), label: b.label ? b.label.trim() : label, note: b.note ? b.note.trim() : '' };
    return { ...shown, name: p ? p.name.trim() : shown.label, saveNote: (fallback) => (p && p.note ? String(p.note) : shown.note || fallback) };
  };

  return {
    tests,
    model: () => describeModel(),
    // a car reference's profile: "current", "default" or a saved id, with optional changes
    profile: (ref, changes) => { const c = car(ref, changes); return { name: c.name, profile: c.profile }; },
    evaluate: async (b) => {
      b = body(b);
      const c = car(b.car, b.changes), { t, from } = tests(b), ob = objective(b.objective);
      const judge = await runWithFrames([c.profile], t, b.metrics);
      const out = study(() => evaluateCar(c.profile, t, { metrics: b.metrics, objective: ob, run: judge }));
      if (b.history !== undefined) out.history = study(() => scenarioHistory(c.profile, t, b.history));
      if (b.limits !== undefined && typeof b.limits !== 'boolean') throw bad('limits is true or false.');
      if (b.limits) out.limits = study(() => testLimits(c.profile, t));
      return { name: c.name, testsFrom: from, ...(c.moved ? { moved: c.moved } : {}), ...out, ...(b.withProfile ? { profile: c.profile } : {}) };
    },
    compare: async (b) => {
      b = body(b);
      if (!Array.isArray(b.cars) || !b.cars.length) throw bad('Give cars: [{ car, changes?, name? }].');
      if (b.cars.length > MAX_CARS) throw bad(`Compare at most ${MAX_CARS} cars at a time.`);
      const cars = b.cars.map((x, i) => {
        const c = car(x && typeof x === 'object' && !x.vehicle ? x.car : x, x && x.changes);
        return { name: (x && typeof x.name === 'string' && x.name.trim()) || c.name || `Car ${i + 1}`, profile: c.profile, moved: c.moved };
      });
      const { t, from } = tests(b), ob = objective(b.objective);
      const judge = await runWithFrames(cars.map((x) => x.profile), t, b.metrics);
      const out = study(() => compareCars(cars, t, { baseline: b.baseline ?? 0, metrics: b.metrics, objective: ob, run: judge }));
      out.cars.forEach((x, i) => { if (cars[i].moved) x.moved = cars[i].moved; });
      return { testsFrom: from, ...out };
    },
    // async: the search runs in a worker
    optimize: async (b) => {
      b = body(b);
      const c = car(b.car, b.changes), { t, from } = tests(b);
      if (b.axle !== 'front' && b.axle !== 'rear') throw bad('Say which axle: front or rear.');
      const { preset, variables, pairs, targets } = b;
      // start from the user's own Optimize tab settings when the page has shared them, unless asked for the defaults
      const mine = live.current() && live.current().opt;
      if (b.settings !== undefined && b.settings !== 'mine' && b.settings !== 'defaults') throw bad('settings must be "mine" or "defaults".');
      const saved = b.settings === 'defaults' ? null : mine;
      if (b.settings === 'mine' && !mine) throw bad('No page has shared its Optimize settings: ask the user to open the app, or use settings "defaults".', 404);
      const sh = showing(b, `${b.axle === 'front' ? 'Front' : 'Rear'} axle optimizer`), key = randomUUID();
      if (sh.show) live.setPreview({ key, label: sh.label, note: sh.note, source: 'optimize_axle', status: 'running' });
      const r = await inWorker({ profile: c.profile, axle: b.axle, request: { preset, variables, pairs, targets }, tests: t, saved });
      if (r.error) { if (sh.show) live.clearPreview(key); throw bad(`Optimize: ${r.error}`); }
      // shown: a result that moved something is saved as a proposal and shown in the search's place
      const proposal = sh.show ? live.endShown(key, r.moved.length ? r.profile : null, sh.name, sh.saveNote(`The ${b.axle} axle optimizer's result (the Optimize tab's search).`)) : null;
      const after = study(() => evaluateCar(r.profile, t, { metrics: b.metrics ?? [`steer-${b.axle}`, `sag-${b.axle}`, `limit-${b.axle}`, `width-${b.axle}`, `droplimit-${b.axle}`, `travel-${b.axle}`, `rc-${b.axle}`, `clearance-${b.axle}`], run }));
      const { profile, ...rest } = r;
      return { name: c.name, axle: b.axle, settingsFrom: saved ? 'the user\'s Optimize tab' : 'the defaults', testsFrom: from, ...rest, status: after.status, statusBy: after.statusBy, checks: after.checks, metrics: after.metrics,
        ...(b.withProfile ? { profile } : {}), ...(sh.show ? { shown: live.pages(), proposal } : {}), _profile: profile };
    },
    // starts the whole-car optimizer as a background job; onDone(job) may add fields once it finishes (a proposal)
    optimizeCar: (b, onDone) => {
      b = body(b);
      if (b.objective === undefined) throw bad('Give objective: a team objective\'s name (list_objectives) or inline { terms }. If the team has none, ask the user for the goals and weights.');
      const c = car(b.car, b.changes), { t, from } = tests(b), ob = objective(b.objective);
      let vars;
      try { vars = readCarVariables(c.profile, b.variables); } catch (e) { throw bad(e.message); }
      const checks = b.checks ?? 'pass';
      if (checks !== 'pass' && checks !== 'ignore') throw bad('checks must be "pass" or "ignore".');
      const seconds = b.seconds ?? BUDGET.seconds;
      if (!(Number.isFinite(seconds) && seconds >= BUDGET.min && seconds <= BUDGET.max)) throw bad(`seconds must be from ${BUDGET.min} to ${BUDGET.max}.`);
      const request = {
        car: c.name, ...(b.changes?.length ? { changes: b.changes.length } : {}),
        objective: typeof b.objective === 'string' ? b.objective : 'inline', terms: ob.terms.map((x) => x.metric),
        variables: vars.map((v) => (v.kind === 'geo' ? `${v.axle}.${v.id} ±${v.range} ${v.unit}` : `${v.path} ${v.lo} to ${v.hi}`)),
        checks, seconds, testsFrom: from,
      };
      const sh = showing(b, 'Whole-car search');
      // shown: the preview follows the search (its best car as it improves); when it ends (or the user stops it) a better
      // car is saved as a proposal and shown in its place
      const onProgress = sh.show ? (j, best) => live.updatePreview(j.id, { status: 'running', progress: j.progress, ...(best ? { profile: best } : {}) }) : undefined;
      const done = !sh.show ? onDone : (j) => {
        const res = j.result, better = Boolean(res && res.improved && j.status !== 'failed');
        const saved = live.endShown(j.id, better ? res.profile : null, sh.name,
          sh.saveNote(better ? `The best car of a whole-car search: score ${res.score.before} to ${res.score.after} (lower is better).` : ''));
        return saved ? { proposal: saved } : { proposal: null, why: 'Nothing better was found, so nothing was saved.' };
      };
      const job = live.jobs.start({ kind: 'optimize-car', request, onDone: done, onProgress,
        input: { profile: c.profile, tests: t, objective: ob, variables: b.variables, checks, seconds, show: sh.show } });
      if (sh.show) live.setPreview({ key: job.id, jobId: job.id, label: sh.label, note: sh.note, source: 'optimize_car', status: job.status });
      return { ...jobView(job), ...(sh.show ? { shown: live.pages() } : {}) };
    },
    job: (id, { withProfile = false } = {}) => {
      const j = live.jobs.get(id);
      if (!j) throw bad(`No job has the id "${id}".`, 404);
      return jobView(j, withProfile);
    },
    jobs: () => live.jobs.list().map((j) => jobView(j)),
    cancelJob: (id, by = 'agent') => {
      const j = live.jobs.cancel(id, by);
      if (!j) throw bad(`No running or queued job has the id "${id}" (a finished one can't be cancelled).`, 404);
      return jobView(j);
    },
    sweep: (b) => {
      b = body(b);
      const c = car(b.car, b.changes), { t, from: testsFrom } = tests(b);
      const { path, variable, values, from, to, steps, by, after, metrics } = b;
      if (path === undefined && variable === undefined) throw bad('Give path (a setting or tests.<key>) or variable ({ axle, id }).');
      if (after !== undefined && !Array.isArray(after)) throw bad('after must be a list of changes.');
      return { name: c.name, testsFrom, ...study(() => sweepCar(c.profile, t, { path, values, from, to, steps, by: Boolean(by), after, metrics, objective: objective(b.objective), run, ...(variable ? { variable } : {}) })) };
    },
  };
}

export function studyRouter(live) {
  const h = studyHandlers(live);
  const r = express.Router();
  r.use(express.json({ limit: '1mb' }));
  r.get('/model', (req, res) => res.json(h.model()));
  for (const k of ['evaluate', 'compare', 'sweep']) r.post(`/${k}`, async (req, res) => res.json(await h[k](req.body)));
  r.post('/optimize-car', (req, res) => res.status(202).json(h.optimizeCar(req.body)));
  r.get('/jobs', (req, res) => res.json(h.jobs()));
  r.get('/jobs/:id', (req, res) => res.json(h.job(req.params.id, { withProfile: req.query.profile === '1' })));
  r.delete('/jobs/:id', (req, res) => res.json(h.cancelJob(req.params.id)));
  r.post('/optimize', async (req, res, next) => { try { const { _profile, ...out } = await h.optimize(req.body); res.json(out); } catch (e) { next(e); } });
  r.use((err, req, res, next) => (err.type === 'entity.parse.failed' ? res.status(400).json({ error: 'The request is not valid JSON.' }) : next(err)));
  return r;
}

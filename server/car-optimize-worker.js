// One whole-car optimizer run (lib/carOptimizer) off the server's main thread, for server/jobs.js. workerData: { profile,
// tests, objective, variables, checks, seconds, cancel (a SharedArrayBuffer: 1 = stop now) }. Posts { progress } about
// once a second, then { result } (the best car found when the time ran out or it was cancelled) or { error }.
import { parentPort, workerData } from 'node:worker_threads';
import { carOptimizer } from '../src/lib/carOptimizer.js';

const { profile, tests, objective, variables, checks, seconds, cancel } = workerData;
const stop = new Int32Array(cancel);
try {
  const run = carOptimizer(profile, tests, { objective, variables, checks });
  const end = Date.now() + seconds * 1000;
  let p = run.progress();
  while (!p.done && Date.now() < end && !Atomics.load(stop, 0)) {
    p = run.tick(Math.min(1000, Math.max(1, end - Date.now())));
    parentPort.postMessage({ progress: p });
  }
  const result = p.done ? run.result() : run.stop(Atomics.load(stop, 0) ? 'cancelled' : 'budget');
  parentPort.postMessage({ result });
} catch (e) {
  parentPort.postMessage({ error: e.message });
}

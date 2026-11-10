// Runs lib/evaluate optimizeCar off the server's main thread (a search is up to about a second of solid work), for
// server/study.js. Receives { profile, axle, request, tests }; posts back the result or { error }.
import { parentPort, workerData } from 'node:worker_threads';
import { optimizeCar } from '../src/lib/evaluate.js';

const { profile, axle, request, tests } = workerData;
try { parentPort.postMessage(optimizeCar(profile, axle, request, tests)); } catch (e) { parentPort.postMessage({ error: e.message }); }

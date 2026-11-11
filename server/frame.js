// The frame solver service (frame/: OpenSees in its own container, `frame` in docker-compose.yml). FRAME_URL says where
// it is: http://frame:8080 inside compose, else http://127.0.0.1:3010 (docker compose up -d frame publishes it there).
// solveFrame(request) sends a frame and its load cases (frame/solver.py has the format) and returns
// { solver, cases: [{ id, displacements, reactions, members, checks }] }; src/engine/frame.js reads member results.
import express from 'express';
import { createHash } from 'node:crypto';
import { AXES, DEFAULTS } from '../src/lib/constants.js';
import { readDesign } from '../src/lib/designs.js';
import { frameMasses, placeFrame, readFrame, readTwist, twistRequest, unitRequest } from '../src/lib/frame.js';
import { readVehicle } from '../src/lib/vehicle.js';

export const frameUrl = () => (process.env.FRAME_URL || 'http://127.0.0.1:3010').replace(/\/$/, '');

const NOT_RUNNING = 'The frame solver isn\'t running: start it with docker compose up -d frame.';

async function call(path, init, timeout) {
  let res;
  try {
    res = await fetch(`${frameUrl()}${path}`, { ...init, signal: AbortSignal.timeout(timeout) });
  } catch (e) {
    throw Object.assign(new Error(e.name === 'TimeoutError' ? 'The frame solver didn\'t answer in time.' : NOT_RUNNING), { status: 503, expose: true });
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) throw Object.assign(new Error(body?.error || `The frame solver answered ${res.status}.`), { status: res.status === 422 || res.status === 400 ? 422 : 502, expose: true });
  return body;
}

// { ok, solver: { name, version }, workers }, or throws (status 503) when it isn't running
export const frameHealth = ({ timeout = 2000 } = {}) => call('/health', {}, timeout);

export function solveFrame(request, { timeout = 60_000 } = {}) {
  return call('/solve', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(request) }, timeout);
}

// ---- /api/frame: the frame analysis for the pages ----
//   GET  /health    the solver's { ok, solver, workers }, or 503 { error } when it isn't running
//   POST /analyze   { frame, designs: { front, rear }, vehicle } -> { solver, units: { cases: [{ id, members, checks }] },
//                   twist: { stiffness, torque }, relief } : the frame's unit cases (lib/frame unitRequest) and twist
//                   test, built here from the car with the same functions the page uses. The page sums the unit cases
//                   over its own tests (lib/frame testStress). relief: the largest support reaction in the unit cases,
//                   which inertia relief makes zero (a check, lb per lb of load). A frame that can't be solved, or no
//                   solver running, is an answer too (200 { error, offline }), not a failed request: the pages ask on
//                   every change, and the browser would log each refusal as an error. 400: a request that doesn't read.
// Answers are kept by request (the last few), so returning to a frame already solved costs nothing.
const KEEP = 16;

export async function analyzeFrame(body) {
  const bad = (message) => Object.assign(new Error(message), { status: 400, expose: true });
  if (!body || typeof body !== 'object') throw bad('Send { frame, designs, vehicle }.');
  let frame, geo, veh;
  try {
    frame = readFrame(body.frame);
    geo = Object.fromEntries(AXES.map((ax) => [ax, readDesign(body.designs?.[ax], DEFAULTS[ax])]));
    veh = readVehicle(body.vehicle);
  } catch (e) { throw bad(`Can't read it: ${e.message}`); }
  const placed = placeFrame(frame, geo, veh.wb);
  if (placed.error) throw Object.assign(new Error(placed.error), { status: 422, expose: true });
  let masses;
  try { masses = frameMasses(placed, veh, { front: geo.front.wc[2], rear: geo.rear.wc[2] }).masses; } catch (e) { throw Object.assign(new Error(e.message), { status: 422, expose: true }); }
  const twist = twistRequest(placed);
  const [units, twisted] = await Promise.all([solveFrame(unitRequest(placed, masses)), twist ? solveFrame(twist.request) : null]);
  return {
    solver: units.solver,
    // ten significant figures: far finer than any input, and half the size
    units: { cases: units.cases.map((c) => ({ id: c.id, checks: c.checks, members: Object.fromEntries(Object.entries(c.members).map(([k, f]) => [k, f.map((v) => Number(v.toPrecision(10)))])) })) },
    twist: twisted ? { stiffness: readTwist(twist, twisted.cases[0]), torque: twist.torque } : null,
    relief: Math.max(0, ...units.cases.flatMap((c) => Object.values(c.reactions).flat().map(Math.abs))),
  };
}

export function frameRouter() {
  const r = express.Router(), kept = new Map();
  r.get('/health', async (req, res) => {
    try { res.json(await frameHealth()); } catch (e) { res.status(503).json({ error: e.message }); }
  });
  r.post('/analyze', express.json({ limit: '1mb' }), async (req, res) => {
    const key = createHash('sha1').update(JSON.stringify(req.body ?? null)).digest('hex');
    try {
      let answer = kept.get(key);
      if (!answer) {
        answer = await analyzeFrame(req.body);
        kept.set(key, answer);
        if (kept.size > KEEP) kept.delete(kept.keys().next().value);
      }
      res.json(answer);
    } catch (e) {
      if (e.status === 400) return res.status(400).json({ error: e.message });
      res.json({ error: e.expose ? e.message : 'The frame analysis failed.', offline: e.status === 503 });
    }
  });
  return r;
}

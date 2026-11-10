// /api/study/size-gears: the drivetrain page's Size gears search on a car, each candidate judged on the whole car
// (lib/gearSizing sizeCarGears). The MCP tool size_gears (server/mcp.js) calls the same handler.
//   POST / { car, changes?, tests?, target?, minLanding?, metrics? }
//        -> { name, target, nominal, demand, reason?, candidates: [{ key, changes, status, statusBy, metrics, volume }] }
// A car is resolved as /api/study does (server/study.js). A bad request is a 400 saying what is wrong; an unknown
// profile id a 404. The search takes under a second, so it runs in the request.
import express from 'express';
import { readTests } from '../src/lib/evaluate.js';
import { sizeCarGears } from '../src/lib/gearSizing.js';
import { studyHandlers } from './study.js';

const bad = (message, status = 400) => Object.assign(new Error(message), { status, expose: true });

// (body) -> the result, or throws an error with status and expose
export function sizingHandler(live, h = studyHandlers(live)) {
  return (b) => {
    b = b && typeof b === 'object' ? b : {};
    const { name, profile } = h.profile(b.car, b.changes);
    let tests;
    try { tests = readTests(b.tests); } catch (e) { throw bad(e.message); }
    try {
      return { name, ...sizeCarGears(profile, tests, { target: b.target, minLanding: b.minLanding, metrics: b.metrics }) };
    } catch (e) { throw bad(`Size gears: ${e.message}`); }
  };
}

export function sizingRouter(live) {
  const size = sizingHandler(live);
  const r = express.Router();
  r.use(express.json({ limit: '1mb' }));
  r.post('/', (req, res) => res.json(size(req.body)));
  r.use((err, req, res, next) => (err.type === 'entity.parse.failed' ? res.status(400).json({ error: 'The request is not valid JSON.' }) : next(err)));
  return r;
}

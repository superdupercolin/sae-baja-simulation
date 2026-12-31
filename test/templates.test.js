// The app's starting cars (src/lib/templates.js): one per layout (the rear suspension against the cage's fore-aft
// bracing) and one with its engine inside the frame, each passing every design check, every roll cage rule and, with the frame solver, the frame's yield margin
// with the default test inputs and drivetrain; agents reach them as the car "template:<id>". The solver part is skipped
// without the solver, as in test/frame-compare.test.js, unless FRAME_REQUIRED.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import express from 'express';
import { apiRouter } from '../server/api.js';
import { openProfiles } from '../server/db.js';
import { analyzeFrame, frameHealth, frameUrl } from '../server/frame.js';
import { SIM_DEF } from '../src/lib/constants.js';
import { buildCar, checkList, profileMetrics, statusBy } from '../src/lib/compare.js';
import { DRIVE_SIM_DEF } from '../src/lib/driveSims.js';
import { JOINT, layoutFor, places, SPACE, toCar } from '../src/lib/powertrain.js';
import { defaultProfile } from '../src/lib/evaluate.js';
import { placeFrame } from '../src/lib/frame.js';
import { frameMetrics, frameRequest } from '../src/lib/frameCar.js';
import { frameRules, ruleSeat } from '../src/lib/frameRules.js';
import { readProfile } from '../src/lib/profiles.js';
import { TEMPLATES, templateById } from '../src/lib/templates.js';

// asked before any test is registered: the tests above an await start running during it, and their long synchronous
// work outlasts the call's time limit
const health = await frameHealth().catch((e) => e);
const up = !(health instanceof Error);
if (!up && process.env.FRAME_REQUIRED) throw new Error(`FRAME_REQUIRED is set but the frame solver at ${frameUrl()} isn't answering: ${health.message}`);

const TESTS = { ...SIM_DEF, ...DRIVE_SIM_DEF };
const layout = (p) => {
  const points = new Set(p.frame.nodes.map((n) => n.point).filter(Boolean));
  return `${p.designs.rear.arch ?? 'aarm'} / ${points.has('RL') ? 'rear' : ''}${points.has('PL') ? 'front' : ''} braced`;
};

const INSIDE = 'wishbone-engine-inside';

test('a starting car per layout and one with the engine inside, each a profile that reads back as itself, on the default drivetrain', () => {
  assert.equal(new Set(TEMPLATES.map((t) => t.id)).size, TEMPLATES.length);
  assert.deepEqual(TEMPLATES.filter((t) => t.id !== INSIDE).map((t) => layout(t.profile)).sort(),
    ['aarm / front braced', 'aarm / rear braced', 'trailing-links / front braced', 'trailing-links / rear braced']);
  for (const t of TEMPLATES) {
    assert.deepEqual(readProfile(JSON.parse(JSON.stringify(t.profile))), t.profile, t.id);
    assert.deepEqual(t.profile.drive, defaultProfile().drive, `${t.id}: the default drivetrain`);
    assert.ok(t.name && t.about, t.id);
    assert.equal(templateById(t.id), t);
  }
  assert.equal(templateById('nope'), null);
});

test('one starting car has room for the engine inside its frame, over the axle; its rear uprights and hoop run straight', () => {
  for (const t of TEMPLATES) {
    const car = buildCar(t.profile, TESTS), placed = placeFrame(t.profile.frame, car.geo, car.veh.wb);
    assert.equal(layoutFor(placed, car.models.rear.sw0.s0.wc[2])?.id === 'inside', t.id === INSIDE, t.id);
    if (t.id !== INSIDE) continue;
    const at = (id) => placed.nodes.find((n) => n.id === id).xyz;
    const off = (a, b, c) => { const u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]), n = Math.hypot(...w); return Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / n; };
    for (const [a, b, c] of [['rear-lcaR-L', 'rear-ucaR-L', 'RL'], ['AL', 'rear-lcaF-L', 'SL'], ['AL', 'rear-ucaF-L', 'SL'], ['SL', 'rear-shkU-L', 'BL']]) {
      assert.ok(off(at(a), at(b), at(c)) < 0.01, `${b} is on the line from ${a} to ${c}`);
    }
  }
});

test('the engine-inside car: the gearbox stands clear of the ground side of its rails and off the half shafts\' way, and the nose is square', () => {
  const { profile } = templateById(INSIDE), car = buildCar(profile, TESTS), rear = car.models.rear, hub = rear.sw0.s0.wc[2];
  const placed = placeFrame(profile.frame, car.geo, car.veh.wb), layout = layoutFor(placed, hub);
  const at = (id) => placed.nodes.find((n) => n.id === id).xyz;
  // the case as drawn, against the underside of the lower rail beside its output shaft
  const [a, b] = [at('AL'), at('rear-lcaR-L')], rail = a[2] + (layout.ahead - a[0]) / (b[0] - a[0]) * (b[2] - a[2]) - 0.5;
  const low = Math.min(...SPACE.gearbox.filter((s) => s.r).map((s) => toCar([...s.at, 0], places(layout).gearbox)[2] + hub - s.r / 25.4));
  assert.ok(low > rail - 0.3, `the case reaches ${low.toFixed(2)} in, the rail's underside ${rail.toFixed(2)}`);
  // each half shaft, 1 in, clear of every tube of the frame from full droop to full bump
  for (const s of rear.sw.pts) for (const { i, j, tube } of placed.members) {
    if (placed.nodes[i].xyz[1] < 0 && placed.nodes[j].xyz[1] < 0) continue;   // the right side's own
    const gap = between([layout.ahead, JOINT, hub + layout.up], s.wc, placed.nodes[i].xyz, placed.nodes[j].xyz) - tube.od / 2 - 0.5;
    assert.ok(gap > 0, `${placed.nodes[i].id} to ${placed.nodes[j].id}, ${gap.toFixed(2)} in at ${s.travel.toFixed(1)} in of travel`);
  }
  // the side rail runs level and straight from S to the nose, the shock's top on it, and the nose's front is upright
  const S = at('SL'), G = at('noseL');
  for (const id of ['simMidL', 'front-shkU-L']) { const p = at(id); assert.ok(Math.abs(S[2] + (p[0] - S[0]) / (G[0] - S[0]) * (G[2] - S[2]) - p[2]) < 0.05, `${id} on the rail`); }
  for (const id of ['front-lcaF-L', 'front-ucaF-L']) assert.ok(Math.abs(at(id)[0] - G[0]) < 0.01, `${id} under the nose's corner`);
});

// The least distance between the segments p-q and r-s, by ternary search along the first (it is convex).
function between(p, q, r, s) {
  const on = (a, b, t) => a.map((v, k) => v + t * (b[k] - v)), d = s.map((v, k) => v - r[k]), l = d.reduce((t, v) => t + v * v, 0);
  const to = (x) => Math.hypot(...on(r, s, Math.min(1, Math.max(0, x.reduce((t, v, k) => t + (v - r[k]) * d[k], 0) / l))).map((v, k) => v - x[k]));
  let lo = 0, hi = 1;
  for (let n = 0; n < 60; n++) { const a = lo + (hi - lo) / 3, b = hi - (hi - lo) / 3; if (to(on(p, q, a)) < to(on(p, q, b))) hi = b; else lo = a; }
  return to(on(p, q, (lo + hi) / 2));
}

// The trailing arm's own traits, flagged by the rules of thumb for a dirt car (lib/checks GUIDES) and none of them a
// failure: steep camber gain and −18° at full bump, and a motion ratio that falls toward bump. A change to any of them shows here.
const KNOWN_WARNINGS = { 'trailing-rear-braced': ['camgaincheck-rear', 'cambcheck-rear', 'mrprogcheck-rear'] };
KNOWN_WARNINGS['trailing-front-braced'] = KNOWN_WARNINGS['trailing-rear-braced'];

for (const t of TEMPLATES) {
  test(`${t.name}: no design check fails with the default test inputs, and only the layout's known ones warn`, () => {
    const m = profileMetrics(t.profile, TESTS);
    assert.ok(!m.error, m.error);
    const warn = KNOWN_WARNINGS[t.id] || [];
    assert.deepEqual(statusBy(m), { front: 'good', rear: warn.length ? 'warn' : 'good', drivetrain: 'good' });
    const list = checkList(m);
    assert.deepEqual(list.crit, []);
    assert.deepEqual(list.warn, warn);
  });

  test(`${t.name}: every roll cage rule is met, for both of the rules' drivers`, () => {
    const car = buildCar(t.profile, TESTS);
    const rows = frameRules(placeFrame(t.profile.frame, car.geo, car.veh.wb), ruleSeat(t.profile.seat));
    for (const r of rows) assert.equal(r.state, 'good', `${r.id} (${r.rule}): ${r.value} against ${r.limit}`);
    assert.ok(rows.some((r) => r.id.startsWith('clear-roof')), 'the driver clearances are among them');
  });
}

describe('the starting cars\' frames, solved', { skip: !up && `the frame solver isn't running at ${frameUrl()} (docker compose up -d frame)` }, () => {
  for (const t of TEMPLATES) {
    test(`${t.name}: the frame's least margin to yield passes`, async () => {
      const car = buildCar(t.profile, TESTS);
      const f = frameMetrics(t.profile.frame, car, TESTS, await analyzeFrame(frameRequest(t.profile.frame, car)), ruleSeat(t.profile.seat));
      assert.equal(f.solved, true, f.error);
      assert.equal(f.check[1], 'good', `least margin ${f.margin} at ${f.where}`);
      assert.equal(f.rules.state, 'good', f.rules.notMet.join('; '));
    });
  }
});

test('agents: "template:<id>" is a car; an unknown one is a 404 that lists them', async () => {
  const store = openProfiles(':memory:'), app = express();
  app.use('/api', apiRouter(store));
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const post = async (body) => {
    const r = await fetch(`http://127.0.0.1:${server.address().port}/api/study/evaluate`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  try {
    const e = await post({ car: 'template:trailing-front-braced', metrics: ['weight'], withProfile: true });
    assert.equal(e.status, 200, JSON.stringify(e.body));
    assert.equal(e.body.name, 'Trailing arm, front braced');
    assert.equal(e.body.profile.designs.rear.arch, 'trailing-links');
    const bad = await post({ car: 'template:nope' });
    assert.equal(bad.status, 404);
    assert.match(bad.body.error, /template:wishbone-rear-braced/);
  } finally { server.close(); store.close(); }
});

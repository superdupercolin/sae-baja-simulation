// The handling checks for a dirt car: toe near ride height (lib/geometry toeNearRide, lib/checks checkToeSlope: the
// steepest slope within TOE_SPAN in, and the rear toeing out into bump) and camber in the corner (lib/checks
// checkRollCamber: the outside tire's camber to the ground from the cornering sim), each checked a second way, with
// the states they give and where they show (Compare rows, the car's status, the model reference).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULTS, SIM_DEF, VEH_DEF } from '../src/lib/constants.js';
import { REAR_TOE_OUT, ROLL_CAMBER_OK, ROLL_CAMBER_WARN, TOE_SLOPE_FAIL, TOE_SLOPE_OK, axleChecks, checkRollCamber, checkToeSlope, rearToesOut } from '../src/lib/checks.js';
import { COMPARE_GROUPS, profileMetrics, statusBy } from '../src/lib/compare.js';
import { applyChanges, defaultProfile } from '../src/lib/evaluate.js';
import { buildModel, interp, rollCamber, seriesOf, TOE_SPAN, toeNearRide } from '../src/lib/geometry.js';
import { runSims } from '../src/lib/sims.js';
import { REFERENCE } from '../src/lib/assumptions.js';

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} is not within ${tol} of ${b}`);
// an axle's default design with its toe link (rear) or inner tie rod (front) end raised dz in
const withTri = (ax, dz) => { const g = structuredClone(DEFAULTS[ax]); g.pts.tri[2] += dz; return buildModel(g); };

test('toe near ride height: the steepest slope over a fine resample of the window, and the toe change into bump', () => {
  for (const [ax, dz] of [['front', 0], ['front', 0.1], ['rear', -0.1], ['rear', 0.3]]) {
    const M = withTri(ax, dz), t = toeNearRide(M), s = seriesOf(M, 'toe');
    // a second way: the toe curve resampled every 0.01 in across the window
    let steepest = 0;
    for (let x = -TOE_SPAN; x < TOE_SPAN - 1e-9; x += 0.01) steepest = Math.max(steepest, Math.abs((interp(s, x + 0.01) - interp(s, x)) / 0.01));
    // a step that straddles a sweep point mixes two segments' slopes, so the resample can only come out a hair under
    assert.ok(steepest <= t.slope + 1e-9, `${ax} ${dz}: resampled ${steepest} over ${t.slope}`);
    near(t.slope, steepest, 1e-4, `${ax} ${dz}: slope`);
    near(t.bump, (interp(s, TOE_SPAN) - interp(s, 0)) / TOE_SPAN, 1e-12, `${ax} ${dz}: into bump`);
  }
});

test('toe near ride height: flat passes, a tie rod end a tenth of an inch off warns, three tenths fails', () => {
  assert.equal(checkToeSlope('front', withTri('front', 0))[1], 'good');
  const [v1, s1] = checkToeSlope('front', withTri('front', 0.1));
  assert.ok(v1 >= TOE_SLOPE_OK && v1 < TOE_SLOPE_FAIL, `${v1}`);
  assert.equal(s1, 'warn');
  assert.equal(checkToeSlope('front', withTri('front', 0.3))[1], 'crit');
});

test('the rear warns when it toes out going into bump, however gently; toeing in is fine', () => {
  const out = withTri('rear', -0.05), inn = withTri('rear', 0.05);
  assert.ok(toeNearRide(out).slope < TOE_SLOPE_OK && toeNearRide(out).bump < -REAR_TOE_OUT, 'a gentle toe-out into bump');
  assert.deepEqual([checkToeSlope('rear', out)[1], rearToesOut(out)], ['warn', true]);
  assert.ok(toeNearRide(inn).slope < TOE_SLOPE_OK && toeNearRide(inn).bump > 0, 'a gentle toe-in into bump');
  assert.deepEqual([checkToeSlope('rear', inn)[1], rearToesOut(inn)], ['good', false]);
  // the front is judged by its slope alone
  const frontOut = withTri('front', -0.05);
  assert.ok(toeNearRide(frontOut).bump < -REAR_TOE_OUT);
  assert.equal(checkToeSlope('front', frontOut)[1], 'good');
});

test('camber in the corner is the cornering sim\'s outside tire, close to pure roll at the same body roll', () => {
  const geo = structuredClone(DEFAULTS), models = { front: buildModel(geo.front), rear: buildModel(geo.rear) };
  const sims = runSims(geo, models, VEH_DEF, SIM_DEF), row = sims.corner.rows.at(-1);
  for (const ax of ['front', 'rear']) {
    const [c, state] = checkRollCamber(sims, ax);
    assert.equal(c, row[ax].camO);
    assert.equal(state, c >= ROLL_CAMBER_OK[0] && c <= ROLL_CAMBER_OK[1] ? 'good' : 'warn');
    // a second way: the Camber in roll chart's pure roll at the same angle (no heave), within a few tenths
    near(c, rollCamber(models[ax], row.phi), 0.3, `${ax} camber in the corner against pure roll`);
  }
  assert.deepEqual(checkRollCamber(null, 'front'), [null, 'warn']);
  // the bands: pass, warn, fail
  const at = (c) => checkRollCamber({ corner: { rows: [{ front: { camO: c } }] } }, 'front')[1];
  assert.deepEqual([ROLL_CAMBER_OK[0], ROLL_CAMBER_OK[1], ROLL_CAMBER_OK[1] + 0.1, ROLL_CAMBER_WARN[0], ROLL_CAMBER_WARN[1] + 0.1].map(at), ['good', 'good', 'warn', 'warn', 'crit']);
});

test('both checks are rows in Compare and the optimizer\'s table, count in the status, and the reference quotes their thresholds', () => {
  const base = profileMetrics(defaultProfile(), SIM_DEF);
  const rows = COMPARE_GROUPS.flatMap((g) => g.rows);
  for (const id of ['toeslope-front', 'toeslope-rear', 'rollcamber-front', 'rollcamber-rear']) {
    const r = rows.find((x) => x.id === id);
    assert.ok(r && r.check, id);
    assert.equal(r.check(base)[1], 'good', `${id} on the default car`);
  }
  // a rear toe link a twentieth of an inch low: the rear toes out into bump, says so, and warns the car
  const low = profileMetrics(applyChanges(defaultProfile(), [{ path: 'designs.rear.pts.tri.z', by: -0.05 }]), SIM_DEF);
  const r = rows.find((x) => x.id === 'toeslope-rear');
  assert.equal(r.check(low)[1], 'warn');
  assert.match(r.show(r.check(low)[0], (v, d) => v.toFixed(d), low), /toes out in bump/);
  assert.equal(statusBy(low).rear, 'warn');
  const g = structuredClone(DEFAULTS.front), M = buildModel(g);
  assert.deepEqual(axleChecks('front', g, M, null, (v, d) => v.toFixed(d)).filter((c) => ['toeSlope', 'rollCamber'].includes(c.id)).map((c) => [c.id, c.state]), [['toeSlope', 'good'], ['rollCamber', 'warn']]);
  const table = REFERENCE.find((s) => s.id === 'checks').table.rows.map((x) => x.join(' ')).join('\n');
  for (const n of [TOE_SLOPE_OK, TOE_SLOPE_FAIL, REAR_TOE_OUT, ...ROLL_CAMBER_OK, ...ROLL_CAMBER_WARN]) assert.ok(table.includes(String(Math.abs(n))), `the reference quotes ${n}`);
});

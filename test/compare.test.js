// Comparing profiles: a profile's numbers are the pages' own numbers (same models, sims and drivetrain runs), they move
// the right way when the car changes, and the best of a row is judged as shown.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULTS, SIM_DEF, VEH_DEF } from '../src/lib/constants.js';
import { defaults as drive, defaultCurve, performance } from '../src/engine/drivetrain.js';
import { bestColumns, COMPARE_GROUPS, overallState, profileMetrics, rowShown, signature } from '../src/lib/compare.js';
import { driveEvents } from '../src/lib/driveSims.js';
import { buildModel, wheelTravel } from '../src/lib/geometry.js';
import { readProfile } from '../src/lib/profiles.js';
import { runSims } from '../src/lib/sims.js';
import { vehicleDriveInputs } from '../src/lib/vehicle.js';

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} is not within ${tol} of ${b}`);
const base = readProfile({ vehicle: VEH_DEF, designs: DEFAULTS, drive: { settings: drive, curve: defaultCurve } });
const m = profileMetrics(base, SIM_DEF);

test('the default car gives the reference numbers', () => {
  near(m.axle.front.travel, 10.3, 0.05, 'front travel (in)');
  near(m.axle.rear.travel, 12.0, 0.05, 'rear travel (in)');
  near(m.axle.front.rc, 6.6, 0.05, 'front roll center (in)');
  near(m.axle.rear.rc, 6.05, 0.06, 'rear roll center (in)');
  near(m.axle.front.width[0], 62.4, 0.05, 'width (in)');
  near(m.axle.front.shockForce, 228.7, 0.05, 'static front shock force (lb)');
  near(m.dropG, 5.0, 0.05, '2 ft drop (g)');
  near(m.cornerG, 0.89, 0.005, 'lateral g');
  near(m.cornerRoll, 2.95, 0.05, 'roll (deg)');
  assert.equal(m.liftG, null, 'no wheel lifts');
});

test('one value, one answer: the comparison agrees with the pages\' own calculations', () => {
  const models = { front: buildModel(DEFAULTS.front, 0), rear: buildModel(DEFAULTS.rear, 0) };
  const sims = runSims(DEFAULTS, models, VEH_DEF, SIM_DEF);
  assert.equal(m.axle.rear.travel, wheelTravel(models.rear));
  assert.equal(m.dropG, sims.drop.nz.max);
  const c = { ...drive, ...vehicleDriveInputs(VEH_DEF) };
  const ev = driveEvents(c, defaultCurve, sims.suspension), perf = performance(c, defaultCurve);
  assert.equal(m.t150, ev.t150);
  assert.equal(m.top, perf.top);
  assert.equal(m.reduction, perf.box.ratio);
  // every row reads a number, text or nothing, never undefined
  for (const g of COMPARE_GROUPS) for (const row of g.rows) {
    if (row.check) assert.equal(row.check(m).length, 2, row.id);
    else assert.notEqual(row.get(m), undefined, row.id);
  }
  assert.ok(['good', 'warn', 'crit'].includes(overallState(m)));
});

test('a heavier car on a bigger rear tire and taller gearing moves the numbers the right way', () => {
  const p = structuredClone(base);
  p.vehicle.weight = 680; p.vehicle.tires.rear.tireDia = 25; p.drive.settings.g2 = 60;
  const h = profileMetrics(p, SIM_DEF);
  assert.ok(h.axle.front.shockForce > m.axle.front.shockForce, 'more weight, more static shock force');
  assert.ok(h.axle.rear.clearance > m.axle.rear.clearance + 0.9, 'a 1 in bigger radius lifts the rear');
  near(h.axle.rear.travel, m.axle.rear.travel, 0.05, 'the tire doesn\'t change wheel travel');
  assert.ok(h.reduction > m.reduction, 'more teeth, more reduction');
  assert.ok(h.t150 > m.t150, 'heavier is slower to 150 ft');
  // the same profile and tests give the same signature; a change gives another
  assert.equal(signature(base, SIM_DEF), signature(structuredClone(base), { ...SIM_DEF }));
  assert.notEqual(signature(base, SIM_DEF), signature(p, SIM_DEF));
  assert.notEqual(signature(base, SIM_DEF), signature(base, { ...SIM_DEF, H: 3 }));
});

test('the best of a row is judged as shown: ties are all marked, a hidden difference marks none', () => {
  assert.deepEqual([...bestColumns([10.31, 10.34, 12.1], 'higher', 1)], [2]);
  assert.deepEqual([...bestColumns([3.81, 3.79, 3.7], 'higher', 1)], [0, 1], 'both show 3.8');
  assert.deepEqual([...bestColumns([90.1, 89.9], 'lower', 0)], [], 'both show 90');
  assert.deepEqual([...bestColumns([1, null, 2], 'lower', 0)], [0]);
  assert.deepEqual([...bestColumns([1, 2], null, 0)], [], 'no better direction');
  assert.deepEqual([...bestColumns([5], 'lower', 0)], [], 'one number');
});

test('the differential check row shows only when a car has a locking unit', () => {
  const row = COMPARE_GROUPS.flatMap((g) => g.rows).find((r) => r.id === 'diffcheck');
  assert.equal(rowShown(row, [{ axleMass: 0 }, null]), false);
  assert.equal(rowShown(row, [{ axleMass: 0 }, { axleMass: 2.1 }]), true);
  assert.equal(rowShown(COMPARE_GROUPS[0].rows[0], [{ axleMass: 0 }]), true);
});

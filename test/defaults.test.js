// Default-design results listed in CLAUDE.md. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULTS, SIM_DEF, VEH_DEF } from '../src/lib/constants.js';
import { axleWidth, buildModel, mirrorState, rcOf, wheelTravel } from '../src/lib/geometry.js';
import { runSims, scenarioLoad } from '../src/lib/sims.js';
import { defaultProfile, evaluateCar } from '../src/lib/evaluate.js';
import { readDriveSettings } from '../src/lib/driveSettings.js';
import { readProfile } from '../src/lib/profiles.js';

const geo = structuredClone(DEFAULTS);
const models = { front: buildModel(geo.front), rear: buildModel(geo.rear) };
const sims = runSims(geo, models, VEH_DEF, SIM_DEF);
const near = (actual, expected, tol, what) => assert.ok(Math.abs(actual - expected) <= tol, `${what}: ${actual} is not within ${tol} of ${expected}`);
const rideRC = (ax) => { const s0 = models[ax].sw.s0; return rcOf({ L: s0, R: mirrorState(s0) })[1]; };

test('front axle: wheel travel and roll center', () => {
  near(wheelTravel(models.front), 10.3, 0.05, 'front travel (in)');
  near(rideRC('front'), 6.6, 0.05, 'front roll center (in)');
});

test('rear axle: wheel travel and roll center', () => {
  near(wheelTravel(models.rear), 12.0, 0.05, 'rear travel (in)');
  near(rideRC('rear'), 6.05, 0.06, 'rear roll center (in)');
});

test('overall width is 62.4 in, under the 64 in rule', () => {
  near(axleWidth(geo.front, models.front), 62.4, 0.05, 'front width (in)');
  near(axleWidth(geo.rear, models.rear), 62.4, 0.05, 'rear width (in)');
});

test('static front shock force is 228.7 lb compression', () => {
  // the link loads the page shows for the static scenario
  const shock = scenarioLoad('static', 0, sims, geo, models, SIM_DEF, 'front').L.members.find((m) => m.key === 'shock');
  near(shock.F, -228.7, 0.05, 'static front shock force (lb)');
});

test('2 ft drop peaks at about 5.0 g', () => {
  near(sims.drop.nz.max, 5.0, 0.05, 'peak chassis load (g)');
});

test('30 ft radius at 20 mph: 0.89 g and 2.95° roll', () => {
  const last = sims.corner.rows.at(-1);
  near(last.ay, 0.89, 0.005, 'lateral g');
  near(last.phi, 2.95, 0.05, 'body roll (deg)');
});

// The app ships a car that passes its own checks: every per-axle check, gear bending and the landing shock.
test('the default car passes every design check', () => {
  const e = evaluateCar(defaultProfile(), SIM_DEF, { metrics: [] });
  assert.equal(e.status, 'good');
  assert.deepEqual(e.statusBy, { front: 'good', rear: 'good', drivetrain: 'good' });
});

// A save from before the stages had their own module and face width keeps its gearbox, not the new defaults'.
test('an older drivetrain save keeps its own module and face width on both stages', () => {
  const s = readDriveSettings({ p1: 18, g1: 54, p2: 18, g2: 54, module: 4, face: 70, allowable: 180 });
  assert.deepEqual([s.module1, s.module2, s.face1, s.face2, s.allowable], [4, 4, 70, 70, 180]);
  const own = readDriveSettings({ module: 4, face: 70, module2: 5, face2: 50 });
  assert.deepEqual([own.module1, own.module2, own.face1, own.face2], [4, 5, 70, 50], 'a stage of its own keeps it');
});

// The default CVT is the Gaged GX9's 3.90 to 0.90 (8 in driven pulley). A save that states its low ratio keeps it
// (the app saves the whole settings object, so every save of the app's own has one); only a save with no `low` at all
// takes the default.
test('an older drivetrain save keeps the low ratio it states; one without takes the default', () => {
  assert.equal(readDriveSettings({ low: 3, high: 0.9 }).low, 3);
  assert.equal(readDriveSettings({ ...defaultProfile().drive.settings, low: 3 }).low, 3);
  assert.equal(readDriveSettings({ p1: 18, g1: 54 }).low, 3.9);
  const { vehicle, designs } = defaultProfile();
  assert.equal(readProfile({ vehicle, designs, drive: { settings: { low: 3 } } }).drive.settings.low, 3);
  assert.equal(readProfile({ vehicle, designs, drive: { settings: { p1: 18 } } }).drive.settings.low, 3.9);
  assert.equal(readProfile({ vehicle, designs }).drive.settings.low, 3.9);
});

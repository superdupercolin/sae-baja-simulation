// Default-design results listed in CLAUDE.md. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULTS, SIM_DEF, VEH_DEF } from '../src/lib/constants.js';
import { axleWidth, buildModel, mirrorState, rcOf, wheelTravel } from '../src/lib/geometry.js';
import { runSims, scenarioLoad } from '../src/lib/sims.js';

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
  near(wheelTravel(models.rear), 11.8, 0.05, 'rear travel (in)');
  near(rideRC('rear'), 5.2, 0.06, 'rear roll center (in)');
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

test('30 ft radius at 20 mph: 0.89 g and 3.0° roll', () => {
  const last = sims.corner.rows.at(-1);
  near(last.ay, 0.89, 0.005, 'lateral g');
  near(last.phi, 3.0, 0.05, 'body roll (deg)');
});

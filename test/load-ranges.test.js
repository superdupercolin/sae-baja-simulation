import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULTS, SIM_DEF, VEH_DEF } from '../src/lib/constants.js';
import { buildCar } from '../src/lib/compare.js';
import { readProfile } from '../src/lib/profiles.js';
import { defaults, defaultCurve } from '../src/engine/drivetrain.js';
import { scenarioLoad, scenarioLoadRanges } from '../src/lib/sims.js';

const profile = readProfile({ vehicle: VEH_DEF, designs: DEFAULTS, drive: { settings: defaults, curve: defaultCurve } });
const { sims, geo, models } = buildCar(profile, SIM_DEF);

test('load ranges cover every recorded load and retain signed compression, on both axles in all tests', () => {
  for (const axle of ['front', 'rear']) for (const kind of Object.keys(sims.scenarios)) {
    const result = scenarioLoadRanges(kind, sims, geo, models, SIM_DEF, axle);
    const observed = {};
    const add = (key, values) => {
      if (!observed[key]) observed[key] = values.map(() => []);
      values.forEach((v, i) => observed[key][i].push(v));
    };
    for (const t of sims.scenarios[kind].t) {
      const c = scenarioLoad(kind, t, sims, geo, models, SIM_DEF, axle);
      add('tire', [Math.hypot(...c.F), ...c.F]);
      for (const m of c.L?.members || []) add(m.key, [m.F, ...m.vec]);
    }
    assert.equal(result.samples, sims.scenarios[kind].t.length);
    for (const [key, columns] of Object.entries(observed)) {
      assert.deepEqual(result.ranges[key], columns.map(v => [Math.min(...v), Math.max(...v)]), `${axle} ${kind} ${key}`);
    }
    assert.ok(result.ranges.shock[0][0] < 0, 'shock minimum preserves compression sign');
  }
});

test('static ranges equal the corner weight; drop includes zero airborne load and the peak landing load', () => {
  for (const axle of ['front', 'rear']) {
    const weight = VEH_DEF.weight * (axle === 'front' ? VEH_DEF.fpct / 100 : 1 - VEH_DEF.fpct / 100) / 2;
    const stat = scenarioLoadRanges('static', sims, geo, models, SIM_DEF, axle);
    stat.ranges.tire[3].forEach(v => assert.ok(Math.abs(v - weight) < 1e-6));
    const drop = scenarioLoadRanges('drop', sims, geo, models, SIM_DEF, axle);
    assert.equal(drop.ranges.tire[3][0], 0);
    assert.equal(drop.ranges.tire[3][1], Math.max(...sims.drop.rec[axle === 'front' ? 'Tf' : 'Tr']));
  }
  assert.equal(scenarioLoadRanges('missing', sims, geo, models, SIM_DEF, 'front'), null);
});

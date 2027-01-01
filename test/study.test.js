// Design studies (lib/evaluate, /api/study): changes by setting path, evaluate / compare / sweep give the Compare
// page's own numbers, and the routes say what is wrong with a bad request.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import express from 'express';
import { apiRouter } from '../server/api.js';
import { openProfiles } from '../server/db.js';
import { SIM_DEF } from '../src/lib/constants.js';
import { COMPARE_GROUPS, profileMetrics, statusBy } from '../src/lib/compare.js';
import { applyChanges, compareCars, defaultProfile, describeModel, evaluateCar, movedPoints, optimizeCar, PARAMETERS, readObjective, readTests, scenarioHistory, scoreMetrics, sweepCar, testLimits, valueAt } from '../src/lib/evaluate.js';
import { checkBottom, checkWheelLift, DROP_WARN } from '../src/lib/checks.js';
import { engineBayRear } from './fixtures/engine-bay-rear.js';
import { trailingDesign } from './fixtures/trailing-arm.js';
import { OPT, optSettings } from '../src/lib/optimizer.js';

const OPT_TARGET_IDS = OPT.TARGETS.map((t) => t.id);

const base = defaultProfile();
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} is not within ${tol} of ${b}`);

test('changes: set, add, one coordinate of a point, shock presets; refused changes say why', () => {
  const p = applyChanges(base, [
    { path: 'vehicle.weight', by: 40 }, { path: 'vehicle.tires.rear.tireDia', value: 24 },
    { path: 'designs.front.pts.lbj.z', by: 0.5 }, { path: 'designs.rear.shockId', value: 'f3rc2' },
    { path: 'drive.settings.g2', value: 60 },
  ]);
  assert.equal(p.vehicle.weight, 640);
  assert.equal(p.vehicle.tires.rear.tireDia, 24);
  assert.deepEqual(p.designs.front.pts.lbj, [0, 24.6, 8.5]);
  assert.deepEqual(p.designs.rear.shock, { ext: 20.06, stroke: 5.65 }, 'a preset sets its size');
  assert.equal(p.drive.settings.g2, 60);
  assert.equal(applyChanges(base, [{ path: 'designs.front.shock.ext', value: 17 }]).designs.front.shockId, 'custom', 'a new size is custom');
  assert.equal(base.vehicle.weight, 600, 'the car changed is a copy');
  for (const [changes, why] of [
    [[{ path: 'vehicle.weight', value: 5000 }], /from 200 to 1200/],
    [[{ path: 'vehicle.nope', value: 1 }], /no setting "vehicle.nope"/],
    [[{ path: 'designs.front.tireDia', value: 24 }], /no setting/],
    [[{ path: 'vehicle.driveAxle', value: 'middle' }], /not a value this setting takes/],
    [[{ path: 'designs.front.pts.lbj', value: [1, 2] }], /\[number, number, number\]/],
    [[{ path: 'vehicle.weight', value: '600' }], /must be a number/],
    [[{ path: 'vehicle.driveAxle', by: 1 }], /"by" needs a number/],
    [[{ path: '__proto__.x', value: 1 }], /not a setting path/],
  ]) assert.throws(() => applyChanges(base, changes), why);
  // every listed setting exists on a profile
  for (const p of PARAMETERS.filter((x) => !x.trailing)) assert.notEqual(valueAt(base, p.path), undefined, p.path);
  // a trailing arm's points are there once the rear design is one
  const trailing = applyChanges(base, [{ path: 'designs.rear', value: structuredClone(trailingDesign) }]);
  for (const p of PARAMETERS.filter((x) => x.trailing)) assert.notEqual(valueAt(trailing, p.path), undefined, p.path);
  // a stage's own size changes only that stage; the shared one sets both stages
  const s2 = applyChanges(base, [{ path: 'drive.settings.face2', value: 60 }]);
  assert.deepEqual([s2.drive.settings.face1, s2.drive.settings.face2], [base.drive.settings.face1, 60]);
  const m = evaluateCar(s2, SIM_DEF, { metrics: ['bending-1', 'bending-2'] }).metrics.map((x) => x.value);
  const m0 = evaluateCar(base, SIM_DEF, { metrics: ['bending-1', 'bending-2'] }).metrics.map((x) => x.value);
  near(m[0], m0[0], 1e-9, 'stage 1 unchanged');
  near(m[1], m0[1] * 60 / base.drive.settings.face2, 1e-9, 'stage 2 margin grows with its face width');
  const both = applyChanges(base, [{ path: 'drive.settings.module', value: 5 }, { path: 'drive.settings.face', value: 50 }]).drive.settings;
  assert.deepEqual([both.module1, both.module2, both.face1, both.face2], [5, 5, 50, 50], 'module and face are both stages\'');
});

test('evaluate and compare give the Compare page\'s numbers; deltas and best follow the baseline', () => {
  const e = evaluateCar(base, SIM_DEF);
  const v = (id) => e.metrics.find((m) => m.id === id).value;
  near(v('travel-front'), 10.3, 0.05, 'front travel');
  near(v('dropg'), 5.0, 0.05, 'drop g');
  assert.equal(v('t150'), profileMetrics(base, SIM_DEF).t150);
  assert.equal(e.metrics.length, COMPARE_GROUPS.reduce((n, g) => n + g.rows.length, 0));
  assert.equal(e.metrics.find((m) => m.id === 'sag-front').state, 'good');

  const heavy = applyChanges(base, [{ path: 'vehicle.weight', value: 680 }]);
  const c = compareCars([{ name: 'Default', profile: base }, { name: 'Heavy', profile: heavy }], SIM_DEF, { metrics: ['weight', 'shockforce-front', 'sag-front'] });
  const [w, f, sag] = c.rows;
  assert.deepEqual(w.deltas, [null, 80]);
  assert.deepEqual(w.best, [0], 'lighter is better');
  assert.ok(f.deltas[1] > 0 && f.best.length === 0, 'more weight, more shock force; no better way');
  assert.equal(sag.states.length, 2);
  assert.deepEqual(compareCars([{ name: 'a', profile: base }, { name: 'b', profile: heavy }], SIM_DEF, { baseline: 1, metrics: ['weight'] }).rows[0].deltas, [-80, null]);
  assert.throws(() => compareCars([{ profile: base }], SIM_DEF, { metrics: ['nope'] }), /unknown metric "nope"/);
});

test('sweep: one setting through its values, the rest held; a value the car can\'t take is that point\'s error', () => {
  const s = sweepCar(base, SIM_DEF, { path: 'vehicle.weight', from: 500, to: 700, steps: 3, metrics: ['shockforce-front', 'weight'] });
  assert.deepEqual(s.points.map((p) => p.x), [500, 600, 700]);
  const f = s.points.map((p) => p.values['shockforce-front']);
  assert.ok(f[0] < f[1] && f[1] < f[2], 'shock force rises with weight');
  near(f[1], 228.7, 0.05, 'the default point is the default car');
  const by = sweepCar(base, SIM_DEF, { path: 'vehicle.weight', values: [-500, 0], by: true, metrics: ['weight'] });
  assert.match(by.points[0].error, /from 200 to 1200/);
  assert.equal(by.points[1].values.weight, 600);
  assert.throws(() => sweepCar(base, SIM_DEF, { path: 'vehicle.weight', from: 1, to: 2, steps: 99 }), /at most 25/);
  assert.throws(() => sweepCar(base, SIM_DEF, { path: 'vehicle.nope', values: [1] }), /no setting/);
  // a test input: a higher drop lands harder on the gears
  const drop = sweepCar(base, SIM_DEF, { path: 'tests.H', values: [1, 2, 3, 9], metrics: ['landing', 'dropg'] });
  const landing = drop.points.slice(0, 3).map((p) => p.values.landing);
  assert.ok(landing[0] > landing[1] && landing[1] > landing[2], 'the higher the drop, the less landing margin');
  assert.equal(drop.points[1].values.dropg, evaluateCar(base, SIM_DEF, { metrics: ['dropg'] }).metrics[0].value, 'the 2 ft point is the default test');
  assert.match(drop.points[3].error, /H must be a number from 0.1 to 8/);
  assert.throws(() => sweepCar(base, SIM_DEF, { path: 'tests.nope', values: [1] }), /unknown test input "nope"/);
});

test('gears: their checks count in a car\'s status, and bigger gears show their size and mass', () => {
  const ids = ['gearcheck', 'landingcheck', 'gearsize', 'gearspan', 'gearmass'];
  const ok = Object.fromEntries(evaluateCar(base, SIM_DEF, { metrics: ids }).metrics.map((m) => [m.id, m]));
  assert.deepEqual([ok.gearcheck.state, ok.landingcheck.state], ['good', 'good'], 'the default gearbox passes both gear checks');
  // the gearbox the app shipped with before: 18:54 twice, module 3, 30 mm faces, a 180 MPa steel
  const old = applyChanges(base, [{ path: 'drive.settings.p1', value: 18 }, { path: 'drive.settings.g1', value: 54 }, { path: 'drive.settings.p2', value: 18 },
    { path: 'drive.settings.g2', value: 54 }, { path: 'drive.settings.module', value: 3 }, { path: 'drive.settings.face', value: 30 }, { path: 'drive.settings.allowable', value: 180 }]);
  const e = evaluateCar(old, SIM_DEF, { metrics: ids });
  const v = Object.fromEntries(e.metrics.map((m) => [m.id, m]));
  assert.equal(v.gearcheck.state, 'crit', 'the old gears are under their bending allowable (0.51×)');
  assert.equal(v.landingcheck.state, 'warn');
  assert.equal(e.status, 'crit', 'a failed gear check fails the car');
  assert.equal(v.gearsize.value, (54 + 2) * 3, 'the 54-tooth gear on module 3');
  assert.equal(v.gearspan.value, 2 * (18 + 54) * 3 / 2);
  const big = evaluateCar(applyChanges(old, [{ path: 'drive.settings.module', value: 5 }, { path: 'drive.settings.face', value: 60 }]), SIM_DEF, { metrics: ['gearcheck', 'landingcheck', 'gearsize', 'gearmass'] });
  const b = Object.fromEntries(big.metrics.map((m) => [m.id, m]));
  assert.deepEqual([b.gearcheck.state, b.landingcheck.state], ['good', 'good']);
  assert.equal(b.gearsize.value, 280);
  assert.ok(b.gearmass.value > 3 * v.gearmass.value, 'mass grows with the gears\' size');
});

test('the guidance holds: sag target alone changes nothing, the wheel center height moves the hardpoints, progression firms the stroke', () => {
  const at = (changes, ids) => Object.fromEntries(evaluateCar(applyChanges(base, changes), SIM_DEF, { metrics: ids }).metrics.map((m) => [m.id, m.value]));
  const ids = ['clearance-front', 'rc-front', 'sag-front', 'droplimit-front', 'dropg', 'roll', 'travel-front'];
  const b = at([], ids);
  assert.deepEqual(at([{ path: 'designs.front.sagTarget', value: 20 }], ids), b, 'sag target alone');
  const wc = at([{ path: 'designs.front.wc.z', by: 1 }], ids);
  near(wc['clearance-front'], b['clearance-front'] - 1, 0.01, 'a 1 in higher wheel center lowers the arms 1 in');
  assert.ok(wc['rc-front'] < b['rc-front']);
  const prog = at([{ path: 'designs.front.prog', value: 2.2 }], ids);
  assert.ok(prog['droplimit-front'] < b['droplimit-front'] && prog.dropg > b.dropg && prog.roll < b.roll, 'firmer end of stroke');
  const tire = at([{ path: 'vehicle.tires.front.tireDia', value: 25 }], ids);
  near(tire['clearance-front'], b['clearance-front'] + 1, 0.05, 'a 1 in bigger radius lifts the design');
  near(tire['travel-front'], b['travel-front'], 0.05, 'and keeps the travel');
  const grip = (mu) => at([{ path: 'vehicle.mu', value: mu }], ['landing']).landing;
  assert.ok(grip(1) < grip(0.6), 'more grip, less landing margin');
});

test('fitTieRod: re-solves bump steer after a geometry change, in order, and the moved points say where it went', () => {
  const up = [{ path: 'designs.rear.pts.lcaF.z', by: 1 }, { path: 'designs.rear.pts.lcaR.z', by: 1 }, { path: 'designs.rear.pts.lbj.z', by: 1 }];
  const steer = (p) => evaluateCar(p, SIM_DEF, { metrics: ['steer-rear', 'clearance-rear'] }).metrics.map((m) => m.value);
  const [raised, clear] = steer(applyChanges(base, up));
  const fixed = applyChanges(base, [...up, { op: 'fitTieRod', axle: 'rear' }]);
  const [after, clearAfter] = steer(fixed);
  assert.ok(raised > 0.5 && after < 0.2, `raised ${raised}°, fitted ${after}°`);
  near(clearAfter, clear, 0.01, 'only the toe link moved (the contact patch shifts a little with toe)');
  const moved = movedPoints(base, fixed);
  assert.deepEqual(moved.rear.map((m) => m.key), ['lcaF', 'lcaR', 'lbj', 'tri']);
  assert.equal(moved.front, undefined);
  // in order: fitting first and then raising the arm leaves the bump steer the raise makes
  assert.ok(steer(applyChanges(base, [{ op: 'fitTieRod', axle: 'rear' }, ...up]))[0] > 0.5);
  // a design that sits higher on its tire: the toe link lands at the same place on the car
  const a = applyChanges(base, [{ op: 'fitTieRod', axle: 'front' }]);
  const b = applyChanges(applyChanges(base, [{ path: 'designs.front.pts.lbj.z', by: 0 }]), [{ op: 'fitTieRod', axle: 'front' }]);
  assert.deepEqual(a.designs.front.pts.tri, b.designs.front.pts.tri);
  assert.throws(() => applyChanges(base, [{ op: 'nope', axle: 'rear' }]), /unknown op "nope"/);
  assert.throws(() => applyChanges(base, [{ op: 'fitTieRod' }]), /needs axle/);
  // a sweep that re-solves at every point
  const s = sweepCar(base, SIM_DEF, { path: 'designs.rear.pts.lbj.z', by: true, values: [0, 1], after: [{ op: 'fitTieRod', axle: 'rear' }], metrics: ['steer-rear'] });
  assert.ok(s.points.every((p) => p.values['steer-rear'] < 0.2), JSON.stringify(s.points));
});

test('optimize: the Optimize tab\'s search on a profile, its targets before and after, and request settings checked', () => {
  // the old engine-bay rear's shock sits too close to the upper arm; the shock mounts preset moves it clear
  const crowded = applyChanges(base, engineBayRear);
  const r = optimizeCar(crowded, 'rear', { preset: 'shock' });
  const t = Object.fromEntries(r.targets.map((x) => [x.id, x]));
  assert.ok(t.shockClear.met && t.shockClear.before < 1.25 && t.shockClear.after >= 1.25, JSON.stringify(t.shockClear));
  assert.deepEqual(r.broken, []);
  assert.ok(r.moved.every((m) => ['shkL', 'shkU'].includes(m.key)), 'only the shock mounts move');
  const e = evaluateCar(r.profile, SIM_DEF, { metrics: ['sag-rear', 'limit-rear'] }).metrics;
  near(e[0].value, 30, 0.5, 'sag held by refitting the upper eye');
  assert.deepEqual(optimizeCar(crowded, 'rear', { preset: 'shock' }).moved, r.moved, 'the same run gives the same result');
  assert.deepEqual(r.profile.designs.front.pts, base.designs.front.pts, 'the other axle is untouched');
  // settings: explicit variables, a target change, and readable refusals
  const v = optimizeCar(base, 'front', { variables: [{ id: 'uz', range: 1 }], targets: [{ id: 'rch', goal: 7, priority: 'high' }] });
  assert.ok(v.moved.every((m) => ['ucaF', 'ucaR', 'tri'].includes(m.key)), JSON.stringify(v.moved));
  assert.ok(v.targets.find((x) => x.id === 'rch').after > 6.6, 'the roll center rises toward 7 in');
  assert.throws(() => optSettings('front', { variables: [{ id: 'nope' }] }), /unknown variable "nope"/);
  assert.throws(() => optSettings('front', { targets: [{ id: 'rch', kind: 'sideways' }] }), /kind must be one of/);
  assert.throws(() => optSettings('front', { preset: 'nope' }), /unknown preset/);
  assert.match(optimizeCar(base, 'front', { variables: [{ id: 'uz' }], targets: OPT_TARGET_IDS.map((id) => ({ id, on: false })) }).error, /Turn on at least one target/);
});

test('objectives: the optimizer\'s cost formula over the comparison\'s metrics; hard terms and failed checks are broken limits', () => {
  const ob = readObjective({ terms: [{ metric: 'weight', kind: 'max', goal: 600, tol: 10, priority: 'high', hard: true }, { metric: 'dropg', kind: 'goal', goal: 5, tol: 0.5 }], checks: 'pass' });
  // a soft gear steel fails the bending check, so checks: pass has a failed check to count
  const at = (w) => evaluateCar(applyChanges(base, [{ path: 'drive.settings.allowable', value: 100 }, { path: 'vehicle.weight', value: w }]), SIM_DEF, { metrics: [], objective: ob }).objective;
  const light = at(590), heavy = at(620);
  near(light.terms[0].cost, 0, 1e-12, 'under a max costs nothing');
  near(heavy.terms[0].cost, 16 * (20 / 10) ** 2, 1e-9, 'high priority × (miss ÷ tol)²');
  assert.ok(heavy.broken.includes('weight') && !light.broken.includes('weight'));
  assert.ok(light.broken.includes('gearcheck'), 'checks: pass counts a failed check');
  assert.throws(() => readObjective({ terms: [{ metric: 'drive', kind: 'goal', goal: 1, tol: 1 }] }), /not a number/);
  assert.throws(() => readObjective({ terms: [{ metric: 'weight', kind: 'max', tol: 0 }] }), /tol must be above 0/);
  assert.throws(() => readObjective([]), /a list of/);
});

test('what the tool-only agents asked for: variables as changes, geometry detail, status by part, clearer optimizer results', () => {
  // an optimizer variable as a change: both lower pivots together, the shock eyes following, sag held
  const up = applyChanges(base, [{ op: 'variable', axle: 'rear', id: 'lz', by: 0.7 }]);
  const mv = movedPoints(base, up).rear;
  assert.deepEqual(mv.slice(0, 2).map((m) => [m.key, m.d[2]]), [['lcaF', 0.7], ['lcaR', 0.7]]);
  assert.ok(mv.some((m) => m.key === 'shkU'), 'the upper eye refit');
  near(evaluateCar(up, SIM_DEF, { metrics: ['sag-rear'] }).metrics[0].value, 30, 0.5, 'sag held');
  assert.throws(() => applyChanges(base, [{ op: 'variable', axle: 'rear', id: 'nope', by: 1 }]), /unknown id "nope"/);
  // and as a sweep, re-solving bump steer at each point
  const s = sweepCar(base, SIM_DEF, { variable: { axle: 'rear', id: 'lz' }, values: [0, 1], after: [{ op: 'fitTieRod', axle: 'rear' }], metrics: ['clearance-rear', 'steer-rear'] });
  assert.ok(s.points[1].values['clearance-rear'] > s.points[0].values['clearance-rear'] + 0.5 && s.points[1].values['steer-rear'] < 0.25);
  // geometry detail rows are the optimizer's own measurements
  const crowded = applyChanges(base, engineBayRear);
  near(evaluateCar(crowded, SIM_DEF, { metrics: ['geo-shockClear-rear'] }).metrics[0].value, 0.107, 0.001, 'the engine-bay rear\'s shock is 0.107 in from the upper arm');
  const ev = evaluateCar(base, SIM_DEF, { metrics: ['geo-shockClear-rear', 'geo-camB-front'] });
  near(ev.metrics[0].value, 3.314, 0.001, 'the default rear shock is clear of the upper arm');
  assert.match(describeModel().metrics.find((m) => m.id === 'geo-shockClear-rear').about, /at least 1\.25 in/);
  // status by part: the default car passes every check
  assert.deepEqual(ev.statusBy, { front: 'good', rear: 'good', drivetrain: 'good' });
  // the optimizer says a hard limit was already broken, why follower points moved, and where they went
  const r = optimizeCar(crowded, 'rear', {});
  assert.deepEqual(r.startBroken, ['shockClear']);
  assert.match(r.warning, /already broke shockClear/);
  const shk = r.moved.find((m) => m.key === 'shkU');
  assert.equal(shk.why, 'refit to hold sag');
  assert.deepEqual(shk.to, r.profile.designs.rear.pts.shkU);
});

test('rates: wheel rate and ride frequency are the sims\' own, and a stiffer rear moves roll and balance the right way', async () => {
  const { runSims } = await import('../src/lib/sims.js');
  const { buildCar } = await import('../src/lib/compare.js');
  const car = buildCar(base, SIM_DEF);
  const at = (p) => Object.fromEntries(evaluateCar(p, SIM_DEF, { metrics: ['rate-rear', 'freq-rear', 'rollgrad', 'lltd', 'roll'] }).metrics.map((m) => [m.id, m.value]));
  const b = at(base);
  assert.equal(b['rate-rear'], car.sims.ax.rear.kw);
  assert.equal(b['freq-rear'], runSims(car.geo, car.models, base.vehicle, SIM_DEF).ax.rear.freq);
  const s = at(applyChanges(base, [{ path: 'designs.rear.pts.shkU.z', by: 0.3 }]));
  assert.ok(s['rate-rear'] > b['rate-rear'] && s['freq-rear'] > b['freq-rear'], 'less sag, a stiffer air spring');
  assert.ok(s.rollgrad < b.rollgrad && s.roll < b.roll, 'less roll');
  assert.ok(s.lltd < b.lltd, 'more of the load transfer at the rear');
});

test('clearance says which point sets it, and histories keep every peak', () => {
  const at = (p) => Object.fromEntries(evaluateCar(p, SIM_DEF, { metrics: ['clearance-rear', 'clearancept-rear', 'dropg'] }).metrics.map((m) => [m.id, m.value]));
  const b = at(base);
  assert.equal(b['clearancept-rear'], 'Lower arm, both pivots');
  // one pivot lower than the other: it alone sets the clearance, and the clearance follows it
  const low = at(applyChanges(base, [{ path: 'designs.rear.pts.lcaR.z', by: -0.3 }]));
  assert.equal(low['clearancept-rear'], 'Lower arm, rear pivot');
  near(low['clearance-rear'], b['clearance-rear'] - 0.3, 0.1, 'the clearance follows the pivot that sets it (the arm\'s motion shifts a little too)');
  assert.match(describeModel().metrics.find((m) => m.id === 'clearance-rear').about, /at least 1\.75 in/);
  // the drop history's peak is the drop metric itself, however it is thinned
  const h = scenarioHistory(base, SIM_DEF, 'drop', 20);
  assert.equal(h.peaks.chassisLoad.value, +b.dropg.toFixed(4));
  assert.equal(Math.max(...h.chassisLoad), h.peaks.chassisLoad.value, 'the peak sample is kept');
  assert.ok(h.t.length < 50 && h.t.every((t, i) => !i || t > h.t[i - 1]), 'thinned, in time order');
  assert.deepEqual(Object.keys(h.tireLoad), ['fl', 'fr', 'rl', 'rr']);
  assert.throws(() => scenarioHistory(base, SIM_DEF, 'jump'), /history must be one of/);
});

test('every test\'s limits: the most stroke used and the least tire load over all of them, checked, and numbers an objective can aim at', () => {
  // the drop's own stroke used is the every-test extreme when the drop is the hardest test (the default car)
  const m = profileMetrics(base, SIM_DEF);
  for (const ax of ['front', 'rear']) {
    near(m.axle[ax].env.stroke.value, m.axle[ax].drop[0], 1e-9, `${ax}: stroke used in the drop, two ways`);
    assert.equal(m.axle[ax].env.stroke.test, 'drop');
    assert.equal(m.axle[ax].bottom[1], 'good');
    assert.ok(m.axle[ax].env.tire.test !== 'drop' && m.axle[ax].env.tire.value > 0, `${ax}: no wheel lifts, the drop left out`);
  }
  assert.deepEqual(statusBy(m), { front: 'good', rear: 'good', drivetrain: 'good' });
  // with a small drop another test uses more stroke, and the every-test value says which
  const small = profileMetrics(base, { ...SIM_DEF, H: 0.5, roadHeight: 6, roadDuration: 0.3 });
  assert.notEqual(small.axle.front.env.stroke.test, 'drop');
  assert.ok(small.axle.front.env.stroke.value > small.axle.front.drop[0]);
  // a bigger road bump lifts the wheels: a warning on both axles; the turn's own check is unchanged
  const bump = profileMetrics(base, { ...SIM_DEF, roadHeight: 4 });
  for (const ax of ['front', 'rear']) {
    assert.deepEqual([bump.axle[ax].wheelLift[0], bump.axle[ax].wheelLift[1], bump.axle[ax].env.tire.test], [0, 'warn', 'heave']);
    assert.equal(bump.axle[ax].lift[1], 'good');
  }
  assert.equal(statusBy(bump).front, 'warn');
  // thresholds: lib/checks' own
  assert.equal(checkBottom({ stroke: { value: DROP_WARN - 1 } }, 5)[1], 'good');
  assert.equal(checkBottom({ stroke: { value: DROP_WARN + 1 } }, 5)[1], 'warn');
  assert.equal(checkBottom({ stroke: { value: 100.05 } }, 5)[1], 'warn', 'within 0.005 in of full stroke is not bottoming out');
  assert.equal(checkBottom({ stroke: { value: 101 } }, 5)[1], 'crit');
  assert.deepEqual(checkWheelLift(null), [null, null]);
  // not run (an objective that needs no response tests): no value, and it counts for nothing
  const quick = profileMetrics(base, SIM_DEF, { need: ['geo-camB-front'] });
  assert.equal(quick.axle.front.env, null);
  assert.deepEqual(quick.axle.front.bottom, [null, null]);
  assert.deepEqual(statusBy(quick), statusBy(m));
  // checks with a number are objective terms; the rest are still refused
  const ob = readObjective([{ metric: 'width-front', kind: 'max', goal: 61, tol: 0.25 }, { metric: 'bottomout-rear', kind: 'max', goal: 90, tol: 2 }]);
  const sc = scoreMetrics(m, ob);
  near(sc.terms[0].value, m.axle.front.width[0], 1e-12, 'width as a number');
  assert.equal(sc.terms[0].met, false);
  assert.equal(sc.terms[1].met, true);
  assert.throws(() => readObjective([{ metric: 'limit-front', kind: 'max', goal: 1, tol: 1 }]), /is not a number/);
  assert.throws(() => readObjective([{ metric: 'strokemaxtest-front', kind: 'max', goal: 1, tol: 1 }]), /is not a number/);
  const d = Object.fromEntries(describeModel().metrics.map((x) => [x.id, x.numeric]));
  assert.deepEqual([d['width-front'], d['bottomout-rear'], d['limit-front'], d['strokemaxtest-front'], d['track-front'], d['geo-anti-rear']], [true, true, false, false, true, true]);
  // the table of every test, and one test's curves with their stroke used, agree with the metrics
  const L = testLimits(base, SIM_DEF);
  assert.deepEqual(Object.keys(L.tests).sort(), ['accel', 'brake', 'corner', 'drop', 'heave', 'hill', 'roll', 'static']);
  assert.equal(L.worst.front.stroke.value, +m.axle.front.env.stroke.value.toFixed(4));
  assert.equal(L.worst.rear.tire.state, 'good');
  assert.deepEqual(L.thresholds.strokeUsed, { warn: DROP_WARN, fail: 100 });
  near(L.thresholds.fullBump.front, m.axle.front.bump, 1e-4, 'full bump travel');
  const h = scenarioHistory(base, SIM_DEF, 'drop');
  assert.equal(Math.max(...h.strokeUsed.fl), L.tests.drop.front.stroke.max.value, 'the peak stroke sample is kept');
  assert.deepEqual(h.limits.front.stroke.max, L.tests.drop.front.stroke.max);
});

test('the model description: every metric says what it is and where it is calculated; tests are checked', () => {
  const d = describeModel();
  for (const m of d.metrics) { assert.ok(m.about && m.source, m.id); }
  assert.ok(d.guidance.length >= 8);
  assert.ok(d.optimizer.cost.includes('priority') && d.optimizer.targets.rear.find((t) => t.id === 'clearance').default.goal === 1.75);
  const drop = d.assumptions.find((g) => g.id === 'drop'), gears = d.assumptions.find((g) => g.id === 'gears');
  assert.match(drop.summary, /pitch-plane half-car/, 'the drop model is described');
  assert.ok(drop.equations.some((e) => e.latex.includes('\\sqrt{2\\,g\\,H}')), 'with its equations');
  assert.ok(gears.assumes.some((t) => /landing shock is an upper bound/.test(t)), 'the drivetrain too');
  assert.ok(d.assumptions.flatMap((g) => [...g.assumes, ...g.notModeled, ...g.sources]).every((t) => !/[<>]|\]\(/.test(t)), 'plain text, sources as label (url)');
  assert.ok(d.parameters.some((p) => p.path === 'designs.rear.pts.shkU'));
  assert.equal(readTests({ H: 3 }).H, 3);
  assert.throws(() => readTests({ H: 30 }), /from 0.1 to 8/);
  assert.throws(() => readTests({ nope: 1 }), /unknown test input/);
  assert.equal(readTests({ brake: 1, grade: 45 }).grade, 45, 'all vehicle scenarios accept their test inputs');
});

test('the model and studies expose both axle settings and the three differential metrics', () => {
  const { parameters, metrics } = describeModel();
  const axle = 'drive.settings.axle', lock = 'drive.settings.axleLocked';
  assert.deepEqual(parameters.find(p => p.path === axle).values, ['solid', 'locking']);
  assert.deepEqual(parameters.find(p => p.path === lock).values, [false, true]);
  const ids = ['scrub', 'axlemass', 'diffcheck'];
  for (const id of ids) assert.ok(metrics.some(m => m.id === id));
  const open = applyChanges(base, [{ path: axle, value: 'locking' }]);
  const locked = applyChanges(open, [{ path: lock, value: true }]);
  const values = car => evaluateCar(car, SIM_DEF, { metrics: ids }).metrics.map(m => m.value);
  const [scrub, mass, check] = values(base);
  assert.deepEqual([mass, check], [0, null]);
  assert.deepEqual(values(open), [0, 2.1, values(locked)[2]]);
  assert.equal(values(locked)[0], scrub);
  const sweep = sweepCar(open, SIM_DEF, { path: lock, values: [false, true], metrics: ['scrub'] });
  assert.deepEqual(sweep.points.map(p => p.values.scrub), [0, scrub]);
  const heavy = evaluateCar(locked, { ...SIM_DEF, H: 8 }, { metrics: ids });
  assert.equal(heavy.metrics[2].state, 'warn');
  assert.ok(heavy.checks.warn.includes('diffcheck'));
});

test('/api/study routes: saved cars by id, changes, 400s that say why, 404 for an unknown id', async () => {
  const store = openProfiles(':memory:');
  const saved = store.create('Endurance', applyChanges(base, [{ path: 'vehicle.weight', value: 650 }]));
  const app = express();
  app.use('/api', apiRouter(store));
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const url = `http://127.0.0.1:${server.address().port}/api/study`;
  const post = async (p, body) => { const r = await fetch(url + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
  try {
    const model = await (await fetch(`${url}/model`)).json();
    assert.ok(model.metrics.length > 40 && model.parameters.length > 50);

    for (const [key, value, allowed] of [['axle', 'open', /solid, locking/], ['axleLocked', 1, /false, true/]]) {
      const bad = await post('/evaluate', { changes: [{ path: `drive.settings.${key}`, value }] });
      assert.equal(bad.status, 400);
      assert.match(bad.body.error, allowed);
      const car = structuredClone(base);
      car.drive.settings[key] = value;
      assert.match((await post('/evaluate', { car })).body.error, allowed);
    }
    const e = await post('/evaluate', { car: saved.id, changes: [{ path: 'vehicle.weight', by: 10 }], metrics: ['weight'], withProfile: true });
    assert.equal(e.status, 200);
    assert.equal(e.body.name, 'Endurance (changed)');
    assert.equal(e.body.metrics[0].value, 660);
    assert.equal(e.body.profile.vehicle.weight, 660);
    assert.equal(e.body.moved, undefined, 'a vehicle change moves no hardpoints');
    const hist = await post('/evaluate', { metrics: ['dropg'], history: 'drop' });
    assert.equal(hist.body.history.peaks.chassisLoad.value, +hist.body.metrics[0].value.toFixed(4));
    assert.match((await post('/evaluate', { history: 'jump' })).body.error, /history must be one of/);
    const lim = await post('/evaluate', { metrics: ['bottomout-front'], limits: true });
    assert.equal(lim.body.limits.worst.front.stroke.value, +lim.body.metrics[0].value.toFixed(4));
    assert.match((await post('/evaluate', { limits: 'yes' })).body.error, /limits is true or false/);
    const fit = await post('/evaluate', { changes: [{ path: 'designs.rear.pts.lbj.z', by: 1 }, { op: 'fitTieRod', axle: 'rear' }], metrics: ['steer-rear'] });
    assert.deepEqual(fit.body.moved.rear.map((m) => m.key), ['lbj', 'tri']);

    const c = await post('/compare', { cars: ['default', { car: saved.id, name: 'Saved' }], metrics: ['weight'], tests: { H: 3 } });
    assert.deepEqual(c.body.cars.map((x) => x.name), ['Default car', 'Saved']);
    assert.deepEqual(c.body.rows[0].deltas, [null, 50]);

    // the user's own Optimize tab settings, once the page has shared them
    assert.equal((await post('/optimize', { axle: 'rear', settings: 'mine' })).status, 404);
    const mine = { rear: { t: { clearance: { on: true, kind: 'min', goal: 2.2, tol: 0.25, pri: 'medium', hard: true } } } };
    await fetch(url.replace('/study', '/current'), { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ profile: base, opt: mine }) });
    const m = await post('/optimize', { axle: 'rear', preset: 'shock' });
    assert.equal(m.body.settingsFrom, 'the user\'s Optimize tab');
    assert.equal(m.body.targets.find((x) => x.id === 'clearance').goal, 2.2);
    assert.equal((await post('/optimize', { axle: 'rear', preset: 'shock', settings: 'defaults' })).body.targets.find((x) => x.id === 'clearance').goal, 1.75);
    const o = await post('/optimize', { axle: 'rear', preset: 'shock', settings: 'defaults' });
    assert.equal(o.status, 200);
    assert.ok(o.body.targets.find((x) => x.id === 'shockClear').met && o.body.metrics.some((m) => m.id === 'sag-rear'), 'run in a worker');
    assert.match((await post('/optimize', { axle: 'middle' })).body.error, /front or rear/);
    assert.match((await post('/optimize', { axle: 'rear', variables: [{ id: 'nope' }] })).body.error, /Optimize: unknown variable/);
    // objectives: saved and scored by name, inline, and refused when unknown
    const put = (name, body) => fetch(url.replace('/study', `/objectives/${name}`), { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    assert.equal((await put('Light', { objective: { terms: [{ metric: 'weight', kind: 'max', goal: 600, tol: 10, hard: true }] } })).status, 200);
    assert.equal((await put('Bad', { objective: { terms: [{ metric: 'weight', kind: 'sideways', tol: 1 }] } })).status, 400);
    const heavy = await post('/evaluate', { changes: [{ path: 'vehicle.weight', value: 640 }], metrics: [], objective: 'light' });
    assert.deepEqual(heavy.body.objective.broken, ['weight'], 'names ignore case');
    assert.ok(heavy.body.objective.score > 15);
    assert.equal((await post('/evaluate', { objective: 'nope' })).status, 404);
    const sw = await post('/sweep', { path: 'vehicle.weight', values: [580, 620], metrics: ['weight'], objective: { terms: [{ metric: 'weight', kind: 'max', goal: 600, tol: 10, hard: true }] } });
    assert.deepEqual(sw.body.points.map((p) => p.broken.length), [0, 1]);
    const s = await post('/sweep', { car: 'default', path: 'vehicle.cgh', values: [16, 24], metrics: ['rollarm'] });
    assert.ok(s.body.points[1].values.rollarm > s.body.points[0].values.rollarm, 'a higher CG, a longer roll moment arm');

    assert.equal((await post('/evaluate', { car: 'nope' })).status, 404);
    const refused = await post('/evaluate', { changes: [{ path: 'vehicle.weight', value: 5000 }] });
    assert.equal(refused.status, 400);
    assert.match(refused.body.error, /Change refused: vehicle.weight must be from 200 to 1200/);
    assert.match((await post('/evaluate', { tests: { V: 0 } })).body.error, /V must be/);
    assert.match((await post('/compare', { cars: [] })).body.error, /Give cars/);
    assert.match((await post('/evaluate', { car: { vehicle: {} } })).body.error, /not a valid profile/);
  } finally { await new Promise((r) => server.close(r)); store.close(); }
});

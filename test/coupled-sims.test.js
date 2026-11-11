import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULTS, SIM_DEF, VEH_DEF } from '../src/lib/constants.js';
import { buildCar, driveOf } from '../src/lib/compare.js';
import { readProfile } from '../src/lib/profiles.js';
import { acceleration, defaults, defaultCurve, gearbox, operatingPoint, roadLoad } from '../src/engine/drivetrain.js';
import { scenarioLoad } from '../src/lib/sims.js';

const profile = readProfile({ vehicle: VEH_DEF, designs: DEFAULTS, drive: { settings: defaults, curve: defaultCurve } });
const car = buildCar(profile, SIM_DEF);
const { c, curve } = driveOf(profile);
const near = (a, b, tolerance, label) => assert.ok(Math.abs(a - b) < tolerance, `${label}: ${a} vs ${b}`);

test('coupled runs record suspension and drivetrain at the same instants and use actual tire loads for grip', () => {
  for (const kind of ['accel', 'hill']) {
    const run = car.sims.runs[kind], response = car.sims.scenarios[kind];
    assert.deepEqual(response.t, run.rows.map(r => r.time));
    run.rows.forEach((r, i) => {
      const load = (response.tireLoad.rl[i] + response.tireLoad.rr[i]) * 4.4482216152605;
      near(r.grip, c.mu * load, 1e-7, 'grip from suspension tires');
      assert.ok(r.force <= r.grip + 1e-7);
      assert.ok(Object.values(r).filter(v => typeof v === 'number').every(Number.isFinite));
    });
    assert.ok(Math.max(...response.pitch) > .01, 'drive force pitches the sprung body');
  }
});

test('coupled integration converges when the time step is halved', () => {
  const fine = acceleration(c, curve, { duration: 10, dt: .0005, suspension: car.sims.suspension });
  fine.splits.forEach((s, i) => near(s.time, car.sims.runs.accel.splits[i].time, .001, 'split time'));
  near(fine.final.mph, car.sims.runs.accel.final.mph, .002, 'final speed');
});

test('suspension tuning feeds back into grip-limited acceleration', () => {
  const p = structuredClone(profile);
  p.vehicle.mu = .3;
  const a = buildCar(p, SIM_DEF);
  p.designs.rear.zetaC = .05; p.designs.rear.zetaR = .05;
  const b = buildCar(p, SIM_DEF);
  assert.ok(a.sims.runs.accel.rows.some((r, i) => Math.abs(r.grip - b.sims.runs.accel.rows[i].grip) > 5));
  assert.ok(a.sims.runs.accel.rows.some((r, i) => Math.abs(r.accel - b.sims.runs.accel.rows[i].accel) > .001));
});

test('driven-axle selection uses the correct dynamic loads and longitudinal force balances', () => {
  for (const axle of ['front', 'rear', 'all']) {
    const p = structuredClone(profile); p.vehicle.driveAxle = axle; p.vehicle.mu = .25;
    const { c, curve } = driveOf(p);
    const built = buildCar(p, SIM_DEF), run = built.sims.runs.accel;
    const wheels = axle === 'all' ? ['fl', 'fr', 'rl', 'rr'] : axle === 'front' ? ['fl', 'fr'] : ['rl', 'rr'];
    const r = run.rows[100], response = built.sims.scenarios.accel;
    const load = wheels.reduce((sum, k) => sum + response.tireLoad[k][100], 0) * 4.4482216152605;
    near(r.grip, c.mu * load, 1e-7, 'driven normal load');
    const freeMass = axle === 'all' ? 0 : 2 * c.wheelInertia / (c.diameter * .0254 / 2) ** 2;
    near(r.force - roadLoad(c, r.mph * .44704), (c.mass + freeMass) * r.accel * 9.80665, 1e-7, 'longitudinal momentum');
    const force = ['front', 'rear'].reduce((sum, ax) => sum + 2 * scenarioLoad('accel', r.time, built.sims, built.geo, built.models, SIM_DEF, ax).F[0], 0);
    near(force * 4.4482216152605, r.force, 1e-6, 'link-load drive force');
  }
});

test('zero grip stalls without invalid samples and an invalid drivetrain preserves suspension tests', () => {
  const p = structuredClone(profile); p.vehicle.mu = 0;
  const stopped = buildCar(p, SIM_DEF);
  assert.equal(stopped.sims.runs.accel.reason, 'stalled');
  assert.equal(stopped.sims.runs.accel.final.mph, 0);
  p.drive.settings.cvt = false;
  const invalid = buildCar(p, SIM_DEF);
  assert.ok(invalid.sims.runs.accel.error);
  assert.ok(invalid.sims.scenarios.drop.t.length > 1);
  assert.ok(invalid.sims.landing.torque === 0);
});

test('hill initial normal load matches the weight component perpendicular to the grade', () => {
  const sample = car.sims.runs.hill.suspension[0];
  const total = sample.tire.reduce((a, b) => a + b, 0) * 4.4482216152605;
  near(total, c.mass * 9.80665 * Math.cos(Math.atan(.3)), .05, 'normal force on grade');
});

test('study histories include synchronized powertrain channels and accept hill test inputs', async () => {
  const { readTests, scenarioHistory } = await import('../src/lib/evaluate.js');
  const history = scenarioHistory(profile, readTests({ grade: 40, length: 100 }), 'hill');
  assert.ok(!history.error);
  assert.equal(history.powertrain.mph.length, history.t.length);
  assert.ok(history.powertrain.feet.at(-1) >= 100);
  const invalid = structuredClone(profile); invalid.drive.settings.cvt = false;
  assert.match(scenarioHistory(invalid, SIM_DEF, 'accel').error, /CVT/);
});

test('every test has powertrain plots on its own clock: held speeds, the corner\'s friction circle, braking to a stop, the landing shock', () => {
  const p = car.sims.powertrain, s = car.sims.scenarios, LBF = 4.4482216152605;
  for (const kind of ['static', 'heave', 'roll', 'corner', 'brake', 'drop', 'accel', 'hill']) {
    assert.ok(p[kind]?.rows?.length, kind);
    assert.deepEqual(p[kind].rows.map(r => r.time), s[kind].t, `${kind} on the scenario's clock`);
  }
  assert.equal(p.accel, car.sims.runs.accel, 'the full-throttle runs are their own');
  const rear = (r, i) => (r.tireLoad.rl[i] + r.tireLoad.rr[i]) * LBF;
  // at rest: no speed, no force, the grip of the driven tires at ride height, no engine speed
  p.static.rows.forEach((r, i) => { assert.equal(r.mph, 0); assert.equal(r.force, 0); assert.equal(r.rpm, null); near(r.grip, c.mu * rear(s.static, i), 1e-7, 'static grip'); });
  // held speed: road load, the shift law's engine speed and ratio, grip from the bump's tire loads
  const held = operatingPoint(c, curve, gearbox(c, curve), SIM_DEF.roadSpeed);
  p.heave.rows.forEach((r, i) => {
    near(r.force, roadLoad(c, SIM_DEF.roadSpeed * .44704), 1e-9, 'road load');
    assert.equal(r.rpm, held.rpm); assert.equal(r.cvt, held.cvt);
    near(r.grip, c.mu * rear(s.heave, i), 1e-7, 'bump grip');
  });
  near(p.heave.final.feet, SIM_DEF.roadSpeed * 5280 / 3600 * p.heave.final.time, 1e-6, 'distance at a held speed');
  assert.ok(Math.min(...p.heave.rows.map(r => r.grip)) < .6 * p.static.rows[0].grip, 'the bump unloads the driven tires');
  // corner: grip shrinks with lateral g by the friction circle, to nothing past μ
  car.sims.corner.rows.forEach((row, i) => near(p.corner.rows[i].grip, rear(s.corner, i) * Math.sqrt(Math.max(0, c.mu ** 2 - row.ay ** 2)), 1e-7, 'friction circle'));
  near(p.corner.rows[0].grip, p.static.rows[0].grip, 1e-3, 'at rest the corner has all its grip');
  if (car.sims.corner.rows.at(-1).ay > c.mu) assert.ok(p.corner.spin, 'past μ the tires can\'t hold speed');
  // brake: the speed falls at the braking g until the car stops; force is braking at all four tires
  const b = p.brake, stopAt = b.stop.time;
  assert.equal(b.rows[0].mph, SIM_DEF.brakeSpeed);
  assert.ok(b.rows.filter(r => r.time >= stopAt).every(r => r.mph === 0 && r.force === 0));
  near(b.stop.feet, b.rows.at(-1).feet, 1e-9, 'no distance after the stop');
  // v0² = 2 a d once the braking is held: the distance agrees with constant deceleration from the speed at full braking
  const full = b.rows.find(r => r.time >= .3 + SIM_DEF.brakeRise), v = full.mph * .44704, a = SIM_DEF.brake * 9.80665;
  near(b.stop.feet - full.feet, v * v / (2 * a) / .3048, .5, 'stopping distance at full braking');
  // drop: the landing shock is μ × the driven tires' load, and its peak is the gearbox landing check's
  assert.ok(p.drop.rows.every(r => r.mph === null && r.rpm === null && r.grip === null));
  near(Math.max(...p.drop.rows.map(r => r.force)), c.mu * car.sims.landing.load, 1e-6, 'landing peak');
});

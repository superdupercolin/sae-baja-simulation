// Drivetrain simulations: the runs the page shows, each design's event numbers, the landing check against the
// suspension's drop sim, and the dock's playback. The run physics is checked in acceleration.test.js.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { acceleration, backdriven, defaults as design, defaultCurve, gearbox, steepestGrade } from '../src/engine/drivetrain.js';
import { DEFAULTS, SIM_DEF, VEH_DEF } from '../src/lib/constants.js';
import { axleMetrics, powertrainTraces, advance, beltRadii, CVT_EVEN, sheaveRadii, DRIVE_SCENARIOS, DRIVE_SIM_DEF, DRIVE_SIM_INPUTS, DRIVE_SIM_LIMITS, driveEvents, HILL_TIME, landingCheck, landingLoad, readDriveSimInputs, rowAt, runDriveSims } from '../src/lib/driveSims.js';
import { buildModel } from '../src/lib/geometry.js';
import { runSims } from '../src/lib/sims.js';
import { vehicleDriveInputs } from '../src/lib/vehicle.js';

const c = { ...design, ...vehicleDriveInputs(VEH_DEF) };
const geo = structuredClone(DEFAULTS);
const drop = runSims(geo, { front: buildModel(geo.front), rear: buildModel(geo.rear) }, VEH_DEF, SIM_DEF).drop;
const LBF = 4.4482216152605;

test('locked matches solid in every trace and open limits each driven axle separately', () => {
  const models = { front: buildModel(geo.front), rear: buildModel(geo.rear) };
  const run = settings => runSims(geo, models, VEH_DEF, SIM_DEF, { c: settings, curve: defaultCurve, inputs: DRIVE_SIM_DEF });
  const solid = run(c), open = run({ ...c, axle: 'locking' }), locked = run({ ...c, axle: 'locking', axleLocked: true });
  assert.deepEqual(locked.powertrain, solid.powertrain);
  assert.deepEqual(open.landing, solid.landing);
  for (const kind of ['static', 'heave', 'roll', 'corner']) {
    const rows = open.powertrain[kind].rows;
    const { rl, rr } = solid.scenarios[kind].tireLoad;
    rows.forEach((row, i) => {
      const limit = solid.powertrain[kind].rows[i].grip;
      assert.ok(row.grip <= limit + 1e-9);
      if (rl[i] === rr[i]) assert.ok(Math.abs(row.grip - limit) < 1e-9);
    });
    if (kind === 'roll' || kind === 'corner') {
      assert.ok(rows.some((row, i) => row.grip < solid.powertrain[kind].rows[i].grip - 1e-9));
      const spin = rows.find(row => row.grip < row.force);
      assert.equal(open.powertrain[kind].spin?.time, spin?.time);
    }
  }
});

test('all-wheel drive counts the differential on each axle', () => {
  const track = { front: 48, rear: 50 }, locking = { ...c, axle: 'locking' };
  assert.equal(axleMetrics(locking, 'rear', track, 30, null).axleMass, 2.1);
  assert.equal(axleMetrics(locking, 'all', track, 30, null).axleMass, 4.2);
  assert.equal(axleMetrics(c, 'all', track, 30, null).axleMass, 0);
});

test('open all-wheel drive uses the weaker side of each pair, including a lifted tire', () => {
  const settings = { ...c, axle: 'locking', mu: 1 };
  const tireLoad = { fl: [10, 100], fr: [100, 100], rl: [200, 150], rr: [0, 150] };
  const samples = { t: [0, 1], tireLoad };
  const corner = { rows: [{ v: 0, ay: 0.6 }, { v: 10, ay: 0.6 }] };
  const traces = powertrainTraces(settings, defaultCurve, gearbox(settings, defaultCurve),
    { roll: samples, corner: samples }, SIM_DEF, { driveAxle: 'all', corner });
  assert.deepEqual(traces.roll.rows[0].limitingWheels, ['fl', 'rr']);
  assert.equal(traces.roll.spin.time, 0);
  for (const [i, load] of [20, 500].entries()) {
    assert.ok(Math.abs(traces.roll.rows[i].grip - load * LBF) < 1e-9);
    assert.ok(Math.abs(traces.corner.rows[i].grip - load * LBF * 0.8) < 1e-9);
  }
});

test('test inputs: every input has a default inside its limits, and a bad save falls back to it', () => {
  const keys = DRIVE_SIM_INPUTS.flatMap((g) => g.inputs.map((i) => i[0]));
  assert.deepEqual(keys.sort(), Object.keys(DRIVE_SIM_DEF).sort());
  for (const k of keys) assert.ok(DRIVE_SIM_DEF[k] >= DRIVE_SIM_LIMITS[k][0] && DRIVE_SIM_DEF[k] <= DRIVE_SIM_LIMITS[k][1]);
  assert.deepEqual(DRIVE_SIM_INPUTS.map((g) => g.id), DRIVE_SCENARIOS.map((s) => s.value));
  assert.deepEqual(readDriveSimInputs(null), DRIVE_SIM_DEF);
  assert.deepEqual(readDriveSimInputs({ grade: 45, duration: 1e6, length: 'x', other: 1 }), { ...DRIVE_SIM_DEF, grade: 45 });
});

test('the runs: acceleration is timed at 100 and 150 ft, the hill climb ends at the top', () => {
  const sims = runDriveSims(c, defaultCurve, DRIVE_SIM_DEF);
  assert.deepEqual(sims.accel.splits.map((s) => s.feet), [100, 150]);
  assert.ok(Math.abs(sims.accel.final.time - DRIVE_SIM_DEF.duration) < 1e-6);
  assert.equal(sims.hill.reason, 'distance');
  assert.ok(sims.hill.final.time < HILL_TIME);
  assert.ok(Math.abs(sims.hill.splits[0].time - sims.hill.final.time) < 0.02, 'the top is the end of the run');
  assert.ok(sims.hill.splits[0].time > sims.accel.splits[1].time, 'the same 150 ft takes longer uphill');
  // every row is finite, so every chart and the playback cursor have something to draw
  for (const run of [sims.accel, sims.hill]) {
    for (const p of run.rows) for (const k of ['time', 'mph', 'feet', 'force', 'grip', 'rpm']) assert.ok(Number.isFinite(p[k]), k);
    assert.ok(run.rows.every((p) => p.force <= p.grip + 1e-9), 'tire force never exceeds grip');
  }
  // too steep from rest: the run says so instead of drawing a flat line
  const stuck = runDriveSims(c, defaultCurve, { ...DRIVE_SIM_DEF, grade: 90 }).hill;
  assert.equal(stuck.reason, 'stalled');
  assert.equal(stuck.final.time, 0);
  assert.ok(runDriveSims({ ...c, cvt: false }, defaultCurve, DRIVE_SIM_DEF).accel.error);
});

test('event numbers of a design agree with the acceleration run and the steepest grade', () => {
  const e = driveEvents(c, defaultCurve), run = acceleration(c, defaultCurve);
  assert.equal(e.t100, run.splits[0].time);
  assert.equal(e.t150, run.splits[1].time);
  assert.deepEqual(e.steepest, steepestGrade(c, defaultCurve));
  // a single reduction with the same first-stage teeth has a third of the launch force
  const single = driveEvents({ ...c, stages: 1 }, defaultCurve);
  assert.ok(single.t100 > e.t100 && single.steepest.grade < e.steepest.grade);
  assert.deepEqual(driveEvents({ ...c, cvt: false }, defaultCurve), { t100: null, t150: null, steepest: null });
});

test('landing load is the drop sim\'s peak tire load on the driven tires', () => {
  assert.ok(Math.abs(landingLoad(drop, 'rear') - 2 * drop.rear.tireMax * LBF) < 1e-6);
  assert.ok(Math.abs(landingLoad(drop, 'front') - 2 * drop.front.tireMax * LBF) < 1e-6);
  const all = landingLoad(drop, 'all');
  assert.ok(all >= Math.max(landingLoad(drop, 'rear'), landingLoad(drop, 'front')));
  assert.ok(all <= landingLoad(drop, 'rear') + landingLoad(drop, 'front') + 1e-6);
  assert.equal(landingLoad(undefined, 'rear'), null);
});

test('landing check: grip × load × radius on the output shaft, back through every stage', () => {
  const box = gearbox(c, defaultCurve), check = landingCheck(c, box, drop, 'rear');
  const torque = c.mu * landingLoad(drop, 'rear') * c.diameter * 0.0254 / 2;
  assert.ok(Math.abs(check.torque - torque) < 1e-9);
  assert.ok(Math.abs(check.ratio - torque / box.torque) < 1e-12);
  assert.deepEqual(check.stages, backdriven(c, box, torque));
  assert.equal(check.stages.length, c.stages);
  // the upstream stage carries the torque divided by the last stage's ratio
  const last = box.gears.at(-1);
  assert.ok(Math.abs(check.stages[0].ft * box.gears[0].dg / (check.stages[1].ft * last.dg) - last.p / last.g) < 1e-12);
  // the default 2 ft drop puts several times the engine's torque on the output shaft
  assert.ok(check.ratio > 2 && check.ratio < 10, `landing / engine torque: ${check.ratio}`);
  assert.equal(landingCheck(c, box, undefined, 'rear'), null);
});

test('playback clock and readout', () => {
  assert.deepEqual(advance({ t: 1, playing: true, speed: 2 }, 0.5, 10), { t: 2, playing: true, speed: 2 });
  assert.deepEqual(advance({ t: 9.8, playing: true, speed: 2 }, 0.5, 10), { t: 10, playing: false, speed: 2 });
  const run = { rows: [{ time: 0, mph: 0, feet: 0 }, { time: 1, mph: 10, feet: 8 }, { time: 2, mph: 14, feet: 30 }] };
  assert.deepEqual(rowAt(run, 1.5), { time: 1.5, mph: 12, feet: 19 });
  assert.equal(rowAt(run, -1), run.rows[0]);
  assert.equal(rowAt(run, 5), run.rows[2]);
  assert.equal(rowAt({ error: 'x' }, 1), null);
});

test('CVT drawing: one belt length at every ratio, and pulleys that hold it without touching', () => {
  // an open belt between two circles one center distance apart: two straight runs and the two wraps
  const length = ({ primary: a, secondary: b }) => {
    const lean = Math.asin(b - a);
    return 2 * Math.sqrt(1 - (b - a) ** 2) + a * (Math.PI - 2 * lean) + b * (Math.PI + 2 * lean);
  };
  const even = beltRadii(1);
  assert.ok(Math.abs(even.primary - CVT_EVEN) < 1e-12 && Math.abs(even.secondary - CVT_EVEN) < 1e-12 && even.lean === 0);
  for (const ratio of [0.4, 0.9, 1.5, 3, 5]) {
    const belt = beltRadii(ratio);
    assert.ok(Math.abs(belt.secondary / belt.primary - ratio) < 1e-12, `ratio ${ratio}`);
    assert.ok(Math.abs(length(belt) - length(even)) < 1e-12, `belt length at ${ratio}`);
    assert.ok(Math.abs(Math.sin(belt.lean) - (belt.secondary - belt.primary)) < 1e-12);
  }
  // shifting out moves the belt out on the engine's pulley and in on the gearbox's
  assert.ok(beltRadii(0.9).primary > beltRadii(3).primary && beltRadii(0.9).secondary < beltRadii(3).secondary);
  // the pulleys are drawn bigger than the belt ever gets, and stay apart at the widest range Settings allows
  const sheave = sheaveRadii(c.low, c.high);
  for (const p of runDriveSims(c, defaultCurve, DRIVE_SIM_DEF).accel.rows) {
    const belt = beltRadii(p.cvt);
    assert.ok(belt.primary < sheave.primary && belt.secondary < sheave.secondary);
  }
  const widest = sheaveRadii(5, 0.4);
  assert.ok(widest.primary + widest.secondary < 1);
});

// The dock's store, without starting animation timers.
const frames = [];
globalThis.requestAnimationFrame = (f) => { frames.push(f); return frames.length; };
const { useDriveSims } = await import('../src/state/driveSims.js');
const S = () => useDriveSims.getState();

test('shared playback: either model uses one clock, clamped to the selected scenario', async () => {
  const { useStore } = await import('../src/state/store.js');
  const state = () => useStore.getState();
  state().setMotion('accel');
  state().pbSeek(99);
  assert.equal(state().pb.t, state().sims.scenarios.accel.t.at(-1));
  state().playMotion();
  assert.equal(state().pb.t, 0);
  assert.equal(state().pb.playing, true);
  state().setMotion('drop');
  assert.equal(state().pb.playing, false);
  assert.equal(state().pb.kind, 'drop');
  state().pbSeek(-99);
  assert.equal(state().pb.t, state().sims.scenarios.drop.t[0]);
});

test('dock: test inputs save and reset', () => {
  S().setInput('grade', 45);
  assert.equal(S().inputs.grade, 45);
  S().resetInputs();
  assert.deepEqual(S().inputs, DRIVE_SIM_DEF);
});

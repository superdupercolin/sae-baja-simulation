// The drivetrain page's simulations: the scenarios its dock plays, their test inputs, the runs, the event numbers of
// one design and the landing shock check. Pure; the equations are engine/drivetrain's.
import { checkDiff } from './checks.js';
import { acceleration, axleGrip, axleMass, axleScrub, backdriven, cornerGrip, gripTorque, openAxle, operatingPoint, roadLoad, steepestGrade } from '../engine/drivetrain.js';
import { brakeLevel } from '../engine/response.js';

// One selection for the four response plots and playback (as lib/scenarios is for the suspension page).
export const DRIVE_SCENARIOS = [
  { value: 'accel', label: 'Acceleration', title: 'Full throttle from rest on level ground' },
  { value: 'hill', label: 'Hill climb', title: 'Full throttle up a constant grade' },
];
export const DRIVE_SCENARIO_HINT = {
  accel: 'Full throttle from rest on level ground, timed at 100 ft and 150 ft.',
  hill: 'Full throttle up a constant grade from the entry speed, until the top of the hill or until the car stops.',
};

// Test inputs, in groups for the Settings drawer: [key, label, unit, step].
export const DRIVE_SIM_DEF = { duration: 10, grade: 30, length: 150, entry: 0 };
export const DRIVE_SIM_LIMITS = { duration: [5, 120], grade: [0, 100], length: [20, 1000], entry: [0, 40] };
export const DRIVE_SIM_INPUTS = [
  { id: 'accel', title: 'Acceleration', inputs: [['duration', 'Run duration', 's', 5]] },
  { id: 'hill', title: 'Hill climb', inputs: [['grade', 'Grade', '%', 5], ['length', 'Hill length', 'ft', 10], ['entry', 'Entry speed', 'mph', 1]] },
];
export const DRIVE_SIMS_KEY = 'baja-drivetrain-sims-v1';
// Test inputs from a save: each saved value inside its limits, the default otherwise.
export const readDriveSimInputs = (saved) => Object.fromEntries(Object.entries(DRIVE_SIM_DEF).map(([k, def]) => {
  const v = saved && typeof saved === 'object' ? saved[k] : undefined, [lo, hi] = DRIVE_SIM_LIMITS[k];
  return [k, Number.isFinite(v) && v >= lo && v <= hi ? v : def];
}));

// Longest hill climb (s): the run ends at the top, when the car stops, or here.
export const HILL_TIME = 60;
const EVENT_FEET = [100, 150];

// Both runs for the charts and playback (each a run of engine/drivetrain `acceleration`, or { error }).
export function runDriveSims(c, curve, inputs, suspension) {
  return {
    accel: acceleration(c, curve, { suspension, duration: inputs.duration, splits: EVENT_FEET }),
    hill: acceleration(c, curve, { suspension, duration: HILL_TIME, grade: inputs.grade, entry: inputs.entry, until: inputs.length, splits: [inputs.length] }),
  };
}

// The numbers an event scores for one design: seconds to 100 ft and 150 ft from rest (null when not reached in
// 60 s) and the steepest grade it pulls away on (engine/drivetrain steepestGrade, or null).
export function driveEvents(c, curve, suspension) {
  const run = acceleration(c, curve, { suspension, duration: 60, until: EVENT_FEET[1], splits: EVENT_FEET });
  const [t100, t150] = run.error ? [null, null] : run.splits.map((s) => s.time);
  return { t100, t150, steepest: steepestGrade(c, curve) };
}

const LBF = 4.4482216152605; // N per lb
const MPH = 0.44704, FT = 0.3048, GRAV = 9.80665; // m/s per mph, m per ft, m/s²

// What the powertrain plots show in each test (the Speed and powertrain section's info tip).
export const POWERTRAIN_HINT = {
  ...DRIVE_SCENARIO_HINT,
  static: 'The car at rest: no speed and no drive force, and the grip the driven tires have at ride height. The clutch is open, so there is no engine speed to show (idle isn\'t modeled).',
  heave: 'The car holds the test speed over the bump: the drive force is the road load at that speed, and the driven tires\' grip follows their load as they cross the bump. Where grip drops under the drive force the tires would spin. Engine speed and CVT ratio are the shift law\'s at that speed.',
  roll: 'The car holds the test speed while the left and right wheels cross opposite inputs: the drive force is the road load at that speed, and the driven tires\' grip follows their load. Engine speed and CVT ratio are the shift law\'s at that speed.',
  corner: 'The speed sweep of the cornering test: the drive force is the road load at each speed, and the grip left for drive is what the friction circle leaves the driven tires once they carry their share of the lateral g. Engine speed and CVT ratio are the shift law\'s at each speed.',
  brake: 'The car brakes from the initial speed at the test\'s deceleration until it stops. Tire force is the braking force of all four tires against their grip. The throttle is closed, so engine speed (engine braking and the CVT\'s backshift) isn\'t modeled.',
  drop: 'A vertical drop: no forward speed or engine speed is modeled. Tire force is the landing shock: the driven tires slipping under their landing load (friction × load), the force the gearbox landing check takes back through the gears.',
};

// In all-wheel drive report the larger of the two path differences, and the mass of a unit on each axle.
export function axleMetrics(c, driveAxle, track, radius, landing) {
  const width = driveAxle === 'all' ? Math.max(track.front, track.rear) : track[driveAxle ?? 'rear'];
  return {
    scrub: axleScrub(c, width, radius),
    axleMass: axleMass(c, driveAxle === 'all' ? 2 : 1),
    diffCheck: checkDiff(c, landing?.torque),
  };
}

// The powertrain through the tests that don't drive the car at full throttle (static, bump, roll, corner, brake,
// drop), on each test's own clock (the suspension scenario's t, so playback and the response plots line up), with
// the rows of an acceleration run: { rows: [{ time, mph, feet, force, grip (N), rpm, cvt, phase }], final, splits,
// short (the drivetrain can't hold a test speed: { mph }), stop (braking: { time, feet }), spin (a held speed needs
// more than the driven tires' grip: { time, mph }) }. A channel the test
// doesn't model is null. force: drive force at the driven tires (road load at a held speed), braking force of all four
// tires in Brake, the landing shock in Drop. grip: what the same tires can take (μ × load; in the corner, the
// friction circle's share left after the lateral g). Engine speed and ratio follow the CVT's shift law at the speed.
// On an open differential limitingWheels names the weaker tire of each unequal pair, also on the spin mark.
// scenarios: lib/scenarioResults (tire loads in lb per wheel); p: the test inputs; corner: engine/simcore corner.
const WHEEL_KEYS = ['fl', 'fr', 'rl', 'rr'];
const DRIVEN = { front: [0, 1], rear: [2, 3], all: [0, 1, 2, 3] };
export function powertrainTraces(c, curve, box, scenarios, p, { corner, driveAxle }) {
  const driven = DRIVEN[driveAxle] || DRIVEN.rear;
  const load = (r, i, wheels = driven) => wheels.reduce((sum, w) => sum + r.tireLoad[WHEEL_KEYS[w]][i], 0) * LBF;
  // Keep the summed load for a solid or locked axle: the friction circle is linear in load.
  const gripAt = (r, i, ay = 0) => {
    if (!openAxle(c)) return { grip: cornerGrip(c.mu, load(r, i), ay) };
    const limitingWheels = [];
    let grip = 0;
    for (let j = 0; j < driven.length; j += 2) {
      const leftKey = WHEEL_KEYS[driven[j]], rightKey = WHEEL_KEYS[driven[j + 1]];
      const left = cornerGrip(c.mu, r.tireLoad[leftKey][i] * LBF, ay);
      const right = cornerGrip(c.mu, r.tireLoad[rightKey][i] * LBF, ay);
      grip += axleGrip(c, left, right);
      if (left !== right) limitingWheels.push(left < right ? leftKey : rightKey);
    }
    return { grip, limitingWheels };
  };
  // held at a speed (mph): the engine and CVT where the shift law puts them, and whether the drivetrain can hold it
  const cruise = (mph) => {
    const op = operatingPoint(c, curve, box, mph), need = roadLoad(c, mph * MPH);
    return { force: need, rpm: op.rpm, cvt: op.cvt, phase: op.phase, held: op.valid && op.force >= need };
  };
  const trace = (r, at) => {
    const rows = r.t.map((time, i) => ({ time, ...at(i, time) }));
    let feet = 0;
    rows.forEach((row, i) => {
      if (row.mph === null) { row.feet = null; return; }
      if (i) feet += (rows[i - 1].mph + row.mph) / 2 * MPH / FT * (row.time - rows[i - 1].time);
      row.feet = feet;
    });
    return { rows, final: rows.at(-1), splits: [], short: null, stop: null, spin: null };
  };
  const still = { rpm: null, cvt: null, phase: null };
  const out = {};
  const s = scenarios;
  if (s.static) out.static = trace(s.static, (i) => ({ mph: 0, force: 0, ...gripAt(s.static, i), ...still }));
  for (const kind of ['heave', 'roll']) {
    if (!s[kind]) continue;
    const held = cruise(p.roadSpeed), { held: ok, ...at } = held;
    out[kind] = trace(s[kind], (i) => ({ mph: p.roadSpeed, ...gripAt(s[kind], i), ...at }));
    if (!ok) out[kind].short = { mph: p.roadSpeed };
  }
  if (s.corner && corner?.rows?.length === s.corner.t.length) {
    out.corner = trace(s.corner, (i) => {
      const row = corner.rows[i], { held, ...at } = cruise(row.v);
      return { mph: row.v, ...gripAt(s.corner, i, row.ay), ...at };
    });
    const top = corner.rows.at(-1).v;
    if (!cruise(top).held) out.corner.short = { mph: top };
  }
  if (s.brake) {
    // speed falls at the test's deceleration (engine/response brakeLevel), trapezoids between samples, until it stops
    const t = s.brake.t, mph = [p.brakeSpeed];
    for (let i = 1; i < t.length; i++) mph.push(Math.max(0, mph[i - 1] - (brakeLevel(p, t[i - 1]) + brakeLevel(p, t[i])) / 2 * GRAV / MPH * (t[i] - t[i - 1])));
    out.brake = trace(s.brake, (i, time) => ({ mph: mph[i], force: mph[i] > 0 ? brakeLevel(p, time) * c.mass * GRAV : 0,
      grip: c.mu * load(s.brake, i, DRIVEN.all), ...still }));
    const k = mph.findIndex((v) => v === 0);
    if (k > 0) out.brake.stop = { time: t[k], feet: out.brake.rows[k].feet };
  }
  // where a held speed first asks more of the driven tires than their grip: they would spin
  for (const kind of ['heave', 'roll', 'corner']) {
    const row = out[kind]?.rows.find((r) => r.grip < r.force);
    if (row) out[kind].spin = { time: row.time, mph: row.mph, ...(row.limitingWheels?.length && { limitingWheels: row.limitingWheels }) };
  }
  if (s.drop) out.drop = trace(s.drop, (i) => ({ mph: null, force: c.mu * load(s.drop, i), grip: null, ...still }));
  return out;
}
// Peak vertical load (N) on the driven tires together during the suspension's drop sim (engine/simcore drop: tire
// loads in lb per tire). All-wheel drive takes the worst moment of both axles together. null without a drop result.
export function landingLoad(drop, driveAxle) {
  if (!drop?.rec) return null;
  const { Tf, Tr } = drop.rec;
  const perSide = driveAxle === 'front' ? Tf : driveAxle === 'all' ? Tf.map((f, i) => f + Tr[i]) : Tr;
  return 2 * perSide.reduce((m, f) => Math.max(m, f), 0) * LBF;
}

// Landing shock: the car lands with the driven wheels turning at a different speed from the ground, so the tires
// slip under the peak landing load and drive the gearbox backwards.
// { load (N), torque (N·m on the output shaft), ratio (that torque over the engine's most), stages: [{ ft, sigma,
// safety }] } or null without a drop result.
export function landingCheck(c, box, drop, driveAxle) {
  const load = landingLoad(drop, driveAxle);
  if (load === null) return null;
  const torque = gripTorque(c, load);
  return { load, torque, ratio: torque / box.torque, stages: backdriven(c, box, torque) };
}

// Pitch radii of the CVT belt on its two pulleys at a ratio, in center distances: an open belt of constant length,
// { primary (on the engine), secondary (on the gearbox input), lean }. secondary / primary is the ratio; lean (rad)
// is the angle of the belt's straight runs to the line of centers, positive when the secondary is the larger.
// The proportions are schematic, not a real CVT's: at 1:1 both radii are CVT_EVEN of the center distance, so the
// two never add up to more than twice that and the pulleys can't touch.
export const CVT_EVEN = 0.3;
const beltLength = (r, ratio) => {
  const lean = Math.asin(r * (ratio - 1));
  return 2 * Math.cos(lean) + Math.PI * r * (1 + ratio) + 2 * lean * r * (ratio - 1);
};
export function beltRadii(ratio) {
  // the belt gets longer with the primary radius at a fixed ratio, so bisect for the 1:1 length
  const length = beltLength(CVT_EVEN, 1);
  let lo = 0, hi = 2 * CVT_EVEN / (1 + ratio);
  for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (beltLength(mid, ratio) < length) lo = mid; else hi = mid; }
  const primary = (lo + hi) / 2;
  return { primary, secondary: primary * ratio, lean: Math.asin(primary * (ratio - 1)) };
}
// Outer radii (center distances) of the two pulleys drawn for a ratio range: the largest the belt gets on each (the primary in the
// highest ratio, the secondary in the lowest) plus a rim.
const CVT_RIM = 0.045;
export const sheaveRadii = (low, high) => ({ primary: beltRadii(high).primary + CVT_RIM, secondary: beltRadii(low).secondary + CVT_RIM });
// Playback: one step of the clock. pb: { t, playing, speed }; stops at the end of the run.
export function advance(pb, dt, end) {
  const t = pb.t + dt * pb.speed;
  return t >= end ? { ...pb, t: end, playing: false } : { ...pb, t };
}
// The run's row at a time (s), speed and distance linearly between samples: for the playback readout.
export function rowAt(run, t) {
  const rows = run?.rows;
  if (!rows?.length) return null;
  if (t <= rows[0].time) return rows[0];
  if (t >= rows.at(-1).time) return rows.at(-1);
  let lo = 0, hi = rows.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (rows[mid].time <= t) lo = mid; else hi = mid; }
  const a = rows[lo], b = rows[hi], k = (t - a.time) / (b.time - a.time);
  return { ...a, time: t, mph: a.mph + (b.mph - a.mph) * k, feet: a.feet + (b.feet - a.feet) * k };
}

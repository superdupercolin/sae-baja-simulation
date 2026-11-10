// The drivetrain page's simulations: the scenarios its dock plays, their test inputs, the runs, the event numbers of
// one design and the landing shock check. Pure; the equations are engine/drivetrain's.
import { acceleration, backdriven, gripTorque, steepestGrade } from '../engine/drivetrain.js';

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

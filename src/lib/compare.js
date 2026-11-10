// Comparing profiles: each profile's whole car run through the same models, sims and checks the pages use, under
// one set of test inputs (the suspension sims' and the drivetrain's), and the rows of the comparison table. Pure.
import { AXES, NAME, SHOCKS } from './constants.js';
import { checkDrop, checkLift, checkLimit, checkSag, checkSteer, checkWidth, worst } from './checks.js';
import { performance } from '../engine/drivetrain.js';
import { readDriveSettings } from './driveSettings.js';
import { driveEvents, landingCheck } from './driveSims.js';
import { buildModel, bumpClearance, fitTires, groundDesign, halfTrackSpan, rcOf, rideState, rollAxis, travelSplit, wheelTravel } from './geometry.js';
import { runSims, scenarioLoad } from './sims.js';
import { vehicleDriveInputs } from './vehicle.js';

// Everything the table shows for one profile (lib/profiles format), or { error } if a design doesn't assemble.
// sim: the suspension sims' test inputs (store `sim`). Numbers are null where a result doesn't exist.
export function profileMetrics(profile, sim) {
  const veh = profile.vehicle, geo = {}, models = {};
  for (const ax of AXES) {
    const g = fitTires(JSON.parse(JSON.stringify(profile.designs[ax])), veh.tires[ax]);
    groundDesign(g);
    try { models[ax] = buildModel(g, 0); } catch (e) { return { error: `The ${ax} design does not assemble: ${e.message}` }; }
    geo[ax] = g;
  }
  const sims = runSims(geo, models, veh, sim);
  const ok = !sims.error;
  const axle = Object.fromEntries(AXES.map((ax) => {
    const g = geo[ax], M = models[ax], split = travelSplit(M);
    const shock = ok ? scenarioLoad('static', 0, sims, geo, models, sim, ax)?.L?.members.find((m) => m.key === 'shock') : null;
    return [ax, {
      travel: wheelTravel(M), bump: split.bump, droop: split.droop,
      rc: rcOf(rideState(M))[1],
      clearance: bumpClearance(g, M.sw0.pts.at(-1)),
      halfTrack: halfTrackSpan(M),
      shockForce: shock ? -shock.F : null, // lb, compression positive
      width: checkWidth(g, M), sag: checkSag(g, M), limit: checkLimit(g, M), steer: checkSteer(g, M),
      drop: ok ? checkDrop(sims, ax) : [null, 'warn'], lift: ok ? checkLift(sims, ax) : [null, 'warn'],
      shockName: g.shockId in SHOCKS && g.shockId !== 'custom' ? SHOCKS[g.shockId].label.split(',')[0] : 'Custom',
      shockSize: `${g.shock.ext} × ${g.shock.stroke}`,
    }];
  }));
  const ra = rollAxis(rideState(models.front), rideState(models.rear), veh);
  const corner = ok && sims.corner.rows.length ? sims.corner.rows.at(-1) : null;

  const c = { ...readDriveSettings(profile.drive.settings), ...vehicleDriveInputs(veh) };
  const perf = performance(c, profile.drive.curve);
  const events = driveEvents(c, profile.drive.curve);
  const landing = ok ? landingCheck(c, perf.box, sims.drop, veh.driveAxle) : null;

  return {
    veh, axle,
    rollArm: ra ? ra.arm : null,
    dropG: ok ? sims.drop.nz.max : null,
    cornerG: corner ? corner.ay : null,
    cornerRoll: corner ? corner.phi : null,
    liftG: ok ? (() => { const g = AXES.map((ax) => sims.corner.lift[ax]).filter((x) => x !== null); return g.length ? Math.min(...g) : null; })() : null,
    simError: ok ? null : sims.error,
    reduction: perf.box.ratio,
    top: perf.top,
    launch: c.cvt && perf.launch.valid ? perf.launch.force : null,
    t100: events.t100, t150: events.t150, steepest: events.steepest,
    landingMargin: landing ? Math.min(...landing.stages.map((s) => s.safety)) : null,
    bending: Math.min(...perf.box.gears.map((g) => g.safety)),
  };
}

// The comparison table's rows, in groups. A row: { id, label, unit, dec, better, get(m) -> number | text | null,
// check?(m) -> [value, state] }. better: 'higher' | 'lower' | null (no best: a choice, not a score). Per-axle rows
// come in front / rear pairs.
const perAxle = (id, label, unit, dec, better, get) => AXES.map((ax) => ({ id: `${id}-${ax}`, label: `${label}, ${NAME[ax].toLowerCase()}`, unit, dec, better, get: (m) => get(m.axle[ax], m) }));
const checkRow = (id, label, rule, show) => AXES.map((ax) => ({ id: `${id}-${ax}`, label: `${label}, ${NAME[ax].toLowerCase()}`, check: (m) => m.axle[ax][rule], show }));

export const COMPARE_GROUPS = [
  { title: 'Car', rows: [
    { id: 'weight', label: 'Weight with driver', unit: 'lb', dec: 0, better: 'lower', get: (m) => m.veh.weight },
    { id: 'fpct', label: 'Front weight', unit: '%', dec: 1, better: null, get: (m) => m.veh.fpct },
    { id: 'cgh', label: 'CG height', unit: 'in', dec: 1, better: 'lower', get: (m) => m.veh.cgh },
    { id: 'wb', label: 'Wheelbase', unit: 'in', dec: 1, better: null, get: (m) => m.veh.wb },
    ...AXES.map((ax) => ({ id: `tire-${ax}`, label: `Tire, ${NAME[ax].toLowerCase()}`, get: (m) => `${m.veh.tires[ax].tireDia} × ${m.veh.tires[ax].tireW} in` })),
    ...AXES.map((ax) => ({ id: `shock-${ax}`, label: `Shock, ${NAME[ax].toLowerCase()}`, get: (m) => `${m.axle[ax].shockSize} in` })),
    { id: 'drive', label: 'Driven axles', get: (m) => ({ rear: 'Rear', front: 'Front', all: 'All-wheel' })[m.veh.driveAxle] },
  ] },
  { title: 'Suspension', rows: [
    ...perAxle('travel', 'Wheel travel', 'in', 1, 'higher', (a) => a.travel),
    ...perAxle('bump', 'Bump travel', 'in', 1, 'higher', (a) => a.bump),
    ...perAxle('rc', 'Roll center at ride height', 'in', 1, null, (a) => a.rc),
    ...perAxle('clearance', 'Ground clearance at full bump', 'in', 1, 'higher', (a) => a.clearance),
    ...perAxle('halftrack', 'Half-track change', 'in', 2, 'lower', (a) => a.halfTrack),
    ...perAxle('shockforce', 'Static shock force', 'lb', 0, null, (a) => a.shockForce),
    { id: 'rollarm', label: 'Roll moment arm', unit: 'in', dec: 1, better: 'lower', get: (m) => m.rollArm },
  ] },
  { title: 'Simulations', rows: [
    { id: 'dropg', label: 'Drop, peak chassis load', unit: 'g', dec: 2, better: 'lower', get: (m) => m.dropG },
    ...perAxle('dropstroke', 'Drop, stroke used', '%', 0, 'lower', (a) => a.drop[0]),
    { id: 'roll', label: 'Corner, body roll at end speed', unit: '°', dec: 1, better: 'lower', get: (m) => m.cornerRoll },
    { id: 'lift', label: 'Corner, inside wheel lifts at', unit: 'g', dec: 2, better: 'higher', get: (m) => m.liftG, none: 'No lift' },
  ] },
  { title: 'Drivetrain', rows: [
    { id: 'reduction', label: 'Gear reduction', unit: ':1', dec: 2, better: null, get: (m) => m.reduction },
    { id: 'top', label: 'Top speed', unit: 'mph', dec: 1, better: 'higher', get: (m) => m.top },
    { id: 'launch', label: 'Launch tire force', unit: 'N', dec: 0, better: 'higher', get: (m) => m.launch },
    { id: 't100', label: 'Time to 100 ft', unit: 's', dec: 2, better: 'lower', get: (m) => m.t100 },
    { id: 't150', label: 'Time to 150 ft', unit: 's', dec: 2, better: 'lower', get: (m) => m.t150 },
    { id: 'steepest', label: 'Steepest grade from rest', unit: '%', dec: 0, better: 'higher', get: (m) => m.steepest?.grade ?? null },
    { id: 'bending', label: 'Gear bending margin', unit: '×', dec: 2, better: 'higher', get: (m) => m.bending },
    { id: 'landing', label: 'Landing shock margin', unit: '×', dec: 2, better: 'higher', get: (m) => m.landingMargin },
  ] },
  { title: 'Checks', rows: [
    ...checkRow('width', 'Width', 'width', (v, f) => `${f(v, 1)} in`),
    ...checkRow('sag', 'Sag', 'sag', (v, f) => `${f(v, 0)}%`),
    ...checkRow('limit', 'Travel limited by', 'limit', (v) => v),
    ...checkRow('steer', 'Bump steer', 'steer', (v, f) => `${f(v, 2)}°`),
    ...checkRow('droplimit', 'Drop bottom-out', 'drop', (v, f) => (v === null ? '–' : `${f(Math.min(v, 999), 0)}%`)),
    ...checkRow('liftcheck', 'Cornering', 'lift', (v) => (v === null ? '–' : v ? 'Wheel lifts' : 'No lift')),
  ] },
];

// The worst check state of one profile, for its column header.
export const overallState = (m) => worst(...AXES.flatMap((ax) => ['width', 'sag', 'limit', 'steer', 'drop', 'lift'].map((k) => m.axle[ax][k][1])));

// The best columns of a row, compared as shown (rounded to `dec` places), so ties are all marked and a difference
// too small to show marks nothing. Empty when the row has no better direction, fewer than two numbers, or every
// column ties. values: numbers or null.
export function bestColumns(values, better, dec = 0) {
  if (!better) return new Set();
  const p = 10 ** dec;
  const nums = values.map((v, i) => [Number.isFinite(v) ? Math.round(v * p) / p : null, i]).filter(([v]) => v !== null);
  if (nums.length < 2) return new Set();
  const top = better === 'higher' ? Math.max(...nums.map(([v]) => v)) : Math.min(...nums.map(([v]) => v));
  const best = nums.filter(([v]) => v === top).map(([, i]) => i);
  return best.length === nums.length ? new Set() : new Set(best);
}

// A short key for a profile under test inputs: equal inputs give equal keys (FNV-1a over the JSON).
export function signature(profile, sim) {
  const s = JSON.stringify([profile, sim]);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return `${(h >>> 0).toString(36)}-${s.length}`;
}

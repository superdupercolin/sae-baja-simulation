// Design studies for people and agents: change a car by named settings, evaluate it, compare cars, sweep one setting.
// Every number comes from lib/compare profileMetrics (the pages' own models, sims, checks and drivetrain runs), and
// rows are lib/compare COMPARE_GROUPS, so a study and the Compare panel can't disagree. Pure; the server's /api/study
// routes (server/study.js) and the MCP tools call these.
//
// A change: { path, value } sets a setting, { path, by } adds to a number. Paths name a setting of the profile
// (lib/profiles format): vehicle.weight, vehicle.tires.rear.tireDia, designs.front.pts.lbj (a point [x, y, z]) or
// designs.front.pts.lbj.z (one coordinate: x, y or z), designs.rear.shock.stroke, drive.settings.g2. PARAMETERS lists
// them with units and limits.
import { AXES, DEFAULTS, HARDPOINTS, NAME, SHOCKS, SIM_DEF, SIM_LIMITS, TIRE_LIMITS, TUNING_LIMITS, VEH_DEF, VEH_LIMITS } from './constants.js';
import { bestColumns, buildCar, checkList, COMPARE_GROUPS, overallState, profileMetrics, signature, statusBy } from './compare.js';
import { AXLE_OPTIONS } from './driveSettings.js';
import { DRIVE_SIM_DEF, DRIVE_SIM_INPUTS, DRIVE_SIM_LIMITS } from './driveSims.js';
import { SCENARIO_INPUTS, SCENARIOS } from './scenarios.js';
import { referenceText } from './assumptions.js';
import { GLOSSARY_SOURCES, glossaryText } from './glossary.js';
import { designOnly, pointMoves } from './designs.js';
import { describeOptimizer, OPT, optContext, optimizeDesign, optSettings } from './optimizer.js';
import { bestInnerTieRod, buildModel, fitTires, groundDesign, travelSplit } from './geometry.js';
import { readProfile } from './profiles.js';
import { addTube, placeNode, removeTube, splitTube } from './frame.js';
import { architectureOf, pointKeys, TRAILING_POINTS } from './suspensionArchitecture.js';
import { DROP_WARN, GUIDES, GUIDE_AXLE, guideLevels, levelText } from './checks.js';
import { scenarioLimits, strokeAt } from './sims.js';

const AXIS = { x: 0, y: 1, z: 2 };
export const MAX_SWEEP = 25;

// ---- Settings an agent may change ----
const VEH = [
  ['weight', 'Weight with driver', 'lb'], ['fpct', 'Front weight', '%'], ['cgh', 'CG height', 'in'], ['wb', 'Wheelbase', 'in'],
  ['wuF', 'Unsprung weight per front corner', 'lb'], ['wuR', 'Unsprung weight per rear corner', 'lb'], ['kt', 'Tire vertical rate', 'lb/in'],
  ['mu', 'Tire friction', ''], ['crr', 'Rolling resistance coefficient', ''], ['cdA', 'Drag area', 'm²'],
];
const TIRE = { tireDia: ['Tire diameter', 'in'], tireW: ['Tire width', 'in'], rimDia: ['Rim diameter', 'in'], rollFactor: ['Rolling diameter factor', ''] };
const DESIGN = [
  ['staticCamber', 'Static camber (negative = top in)', '°'], ['staticToe', 'Static toe (positive = toe-in)', '°'],
  ['sagTarget', 'Sag target of the Design tab\'s Fit shock tool, which moves the upper shock eye to give it; changing it alone changes nothing (sag comes from the geometry)', '%'], ['shock.ext', 'Shock extended length', 'in'], ['shock.stroke', 'Shock stroke', 'in'],
  ['prog', 'Air spring progression: full-stroke force over a linear spring\'s (1 = linear)', ''],
  ['zetaC', 'Compression damping ratio: fraction of critical damping of the sprung corner on its wheel rate, below the 10 in/s knee', ''],
  ['zetaR', 'Rebound damping ratio, the same way', ''],
];
const DRIVE = [
  ['stages', 'Gearbox stages (1 or 2)', '', [1, 2]], ['p1', 'Stage 1 pinion teeth', '', [8, 240]], ['g1', 'Stage 1 gear teeth', '', [8, 240]],
  ['p2', 'Stage 2 pinion teeth', '', [8, 240]], ['g2', 'Stage 2 gear teeth', '', [8, 240]],
  ['module', 'Gear module, both stages: sets module1 and module2 (standard 1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10)', 'mm', [0.5, 12]],
  ['face', 'Face width, both stages: sets face1 and face2 (commonly 8 to 12 × the module)', 'mm', [3, 200]],
  ['module1', 'Stage 1 module', 'mm', [0.5, 12]], ['module2', 'Stage 2 module', 'mm', [0.5, 12]],
  ['face1', 'Stage 1 face width', 'mm', [3, 200]], ['face2', 'Stage 2 face width', 'mm', [3, 200]],
  ['allowable', 'Allowable bending stress of the gear material (the default 380 is a carburized, case-hardened alloy gear steel, AGMA grade 1; a through-hardened or plain steel is about 180 to 250)', 'MPa', [50, 2000]],
  ['service', 'Service factor on engine torque for the bending check (not used for the landing shock)', '', [1, 4]],
  ['mesh', 'Efficiency of each gear mesh', '', [0.8, 1]], ['cvt', 'CVT fitted (true or false)', '', undefined],
  ['axle', 'Driven axle type (solid or locking)', '', undefined, AXLE_OPTIONS.axle],
  ['axleLocked', 'Lock the differential (false for open, true for locked, only with a locking axle)', '', undefined, AXLE_OPTIONS.axleLocked],
  ['low', 'CVT lowest ratio', ':1', [1, 6]], ['high', 'CVT highest ratio', ':1', [0.2, 2]], ['efficiency', 'CVT efficiency', '', [0.4, 1]],
  ['engagement', 'Clutch engagement', 'rpm', [800, 5000]], ['shift', 'CVT target shift speed', 'rpm', [1000, 6000]], ['governor', 'Governed engine speed', 'rpm', [1500, 8000]],
  ['engineInertia', 'Engine and primary clutch rotating inertia', 'kg·m²', [0, 1]], ['wheelInertia', 'One wheel and tire\'s rotating inertia (gears add none)', 'kg·m²', [0, 5]],
];

// [{ path, label, unit, limits?, values? }]: what a change may name. Hardpoints are inches in the car's axes (X forward, Y left /
// outboard, Z up, origin on the ground at the axle centerline), left corner only (the right is mirrored).
export const PARAMETERS = [
  ...VEH.map(([k, label, unit]) => ({ path: `vehicle.${k}`, label, unit, limits: VEH_LIMITS[k] })),
  { path: 'vehicle.driveAxle', label: 'Driven axles: rear, front or all', unit: '' },
  ...AXES.flatMap((ax) => Object.entries(TIRE).map(([k, [label, unit]]) => ({ path: `vehicle.tires.${ax}.${k}`, label: `${label}, ${NAME[ax].toLowerCase()}`, unit, limits: TIRE_LIMITS[k] }))),
  ...AXES.flatMap((ax) => [
    ...HARDPOINTS(ax).filter(([k]) => k !== 'wc').map(([k, label]) => ({ path: `designs.${ax}.pts.${k}`, label: `${NAME[ax]} ${label.toLowerCase()} [x, y, z]; or .x, .y, .z`, unit: 'in' })),
    // a trailing arm's own points (rear only), for a car whose rear design is one; the whole rear design swaps layouts
    ...(ax === 'rear' ? [{ path: 'designs.rear', label: 'Rear design, whole: an A-arm design, or a trailing arm with two lateral links { arch: "trailing-links", pts: { pivot, link1I, link1O, link2I, link2O, shkL, shkU }, wc, shock: { ext, stroke }, staticCamber, staticToe, prog?, zetaC?, zetaR? } (the left corner; the front stays an A-arm)', unit: '' }] : []),
    ...(ax === 'rear' ? TRAILING_POINTS.filter(([k]) => !k.startsWith('shk')).map(([k, label]) => ({ path: `designs.rear.pts.${k}`, label: `Rear (trailing arm) ${label.toLowerCase()} [x, y, z]; or .x, .y, .z`, unit: 'in', trailing: true })) : []),
    { path: `designs.${ax}.wc`, label: `${NAME[ax]} wheel center [x, y, z]: its height above the ground is the tire's radius, so raising z lowers every hardpoint by as much (on the car: the spindle's height on the upright)`, unit: 'in' },
    { path: `designs.${ax}.shockId`, label: `${NAME[ax]} shock: ${Object.entries(SHOCKS).filter(([k]) => k !== 'custom').map(([k, s]) => `${k} (${s.label})`).join(', ')}, or custom`, unit: '' },
    { path: `designs.${ax}.shockOn`, label: `${NAME[ax]} arm the shock's lower eye is on: lower or upper`, unit: '' },
    ...DESIGN.map(([k, label, unit]) => ({ path: `designs.${ax}.${k}`, label: `${NAME[ax]} ${label.toLowerCase()}`, unit, limits: TUNING_LIMITS[k] })),
  ]),
  ...DRIVE.map(([k, label, unit, limits, values]) => ({ path: `drive.settings.${k}`, label, unit, ...(limits && { limits }), ...(values && { values }) })),
];

// Every scenario's test conditions; event comparisons still use fixed 100/150 ft runs.
export const TESTS = [
  ...SCENARIO_INPUTS.flatMap(g => g.inputs.map(([key, label, unit]) => ({ key, label, unit, default: SIM_DEF[key], limits: SIM_LIMITS[key] }))),
  ...DRIVE_SIM_INPUTS.flatMap(g => g.inputs.map(([key, label, unit]) => ({ key, label, unit, default: DRIVE_SIM_DEF[key], limits: DRIVE_SIM_LIMITS[key] }))),
];

// Test inputs from a request: the base (the defaults, or test inputs already read, e.g. the user's from the page),
// then each given value inside its limits. Throws on a bad one. Only the inputs a result depends on (TESTS) may be given.
export const TEST_KEYS = TESTS.map((t) => t.key);
export function readTests(t = {}, base = null) {
  if (t === null || typeof t !== 'object') throw new Error('tests must be an object.');
  const out = { ...SIM_DEF, ...DRIVE_SIM_DEF, ...(base || {}) };
  for (const [k, v] of Object.entries(t)) {
    const lim = SIM_LIMITS[k] || DRIVE_SIM_LIMITS[k];
    if (!TEST_KEYS.includes(k)) throw new Error(`unknown test input "${k}" (known: ${TEST_KEYS.join(', ')}).`);
    if (!Number.isFinite(v) || v < lim[0] || v > lim[1]) throw new Error(`test input ${k} must be a number from ${lim[0]} to ${lim[1]}.`);
    out[k] = v;
  }
  return out;
}

// The car the pages start with.
export const defaultProfile = () => readProfile({ vehicle: VEH_DEF, designs: DEFAULTS });

// ---- Changes ----
const segs = (path) => {
  const s = typeof path === 'string' && /^[A-Za-z0-9_.]+$/.test(path) ? path.split('.') : null;
  if (!s || s.some((k) => k === '__proto__' || k === 'prototype' || k === 'constructor')) throw new Error(`"${path}" is not a setting path.`);
  return s;
};
// The container and key a path names, following x / y / z into a point. undefined when it doesn't exist.
function locate(obj, path) {
  const s = segs(path);
  let o = obj;
  for (let i = 0; i < s.length - 1; i++) { o = o?.[s[i]]; if (o === null || typeof o !== 'object') return undefined; }
  const last = s.at(-1);
  const key = Array.isArray(o) && last in AXIS ? AXIS[last] : last;
  return Object.prototype.hasOwnProperty.call(o, key) ? { o, key } : undefined;
}
export const valueAt = (obj, path) => { const at = locate(obj, path); return at ? at.o[at.key] : undefined; };
const same = (a, b) => (Array.isArray(a) ? Array.isArray(b) && a.length === b.length && a.every((x, i) => same(x, b[i])) : typeof a === 'number' ? Math.abs(a - b) < 1e-9 : a === b);
const LISTS = 'describe_model (GET /api/study/model) lists them';
const noSetting = (path) => `there is no setting "${path}"; ${LISTS}.`;
const parameter = (path) => PARAMETERS.find((p) => p.path === path);

// Operations a change can name instead of a path: { op, axle }.
//   fitTieRod: the inner tie rod (front) or toe link (rear) end moved for the least toe swing over the travel, as the
//   Design tab's bump steer button does (lib/geometry bestInnerTieRod), on the car as changed so far.
// The grounded design an op works on, and how far above the profile's own coordinates it sits.
export function grounded(p, ax) {
  const g = fitTires(structuredClone(p.designs[ax]), p.vehicle.tires[ax]);
  groundDesign(g);
  const k = pointKeys(g)[0];
  return { g, dz: g.pts[k][2] - p.designs[ax].pts[k][2] };
}
// Puts a grounded design back in a profile's coordinates (all points and the wheel center down by dz).
export function ungrounded(g, dz) {
  const d = designOnly(g), down = (q) => [q[0], q[1], +(q[2] - dz).toFixed(4)];
  Object.keys(d.pts).forEach((k) => { d.pts[k] = down(d.pts[k]); });
  d.wc = down(d.wc);
  return d;
}
//   variable: one of the optimizer's variables moved by `by` (its unit: in or °), as the optimizer moves it (engine/
//   optcore applyVars): a pair of arm pivots together (uz, lz, uy, ly), a pivot axis tilt, a ball joint, caster, the
//   shock eyes, or the track (upright and wheel out). The shock's upper eye is refit to hold sag, and its lower eye
//   rides along its arm. { op: 'variable', axle, id, by }.
// The optimizer's variables and the tie rod fit move A-arm points: a trailing arm's are moved by path.
const aArmOnly = (p, ax, what) => {
  if (architectureOf(p.designs[ax]) !== 'aarm') throw new Error(`${what}: the ${ax} suspension is a trailing arm; move its points by path (designs.${ax}.pts.link1I.z and so on).`);
};
export const OPS = {
  variable: (p, ax, c) => {
    aArmOnly(p, ax, 'variable');
    const v = OPT.VARS.find((x) => x.id === c.id);
    if (!v) throw new Error(`variable: unknown id "${c.id}" (known: ${OPT.VARS.map((x) => x.id).join(', ')}).`);
    if (!Number.isFinite(c.by)) throw new Error('variable: by must be a number (in, or ° for angles).');
    if (!c.by) return;
    const { g, dz } = grounded(p, ax);
    const out = OPT.applyVars(g, [{ ...v, range: Math.abs(c.by) }], [Math.sign(c.by)]);
    if (!out) throw new Error(`variable ${c.id} by ${c.by}: the shock can't reach its lower eye there.`);
    try { buildModel(out, 0); } catch (e) { throw new Error(`variable ${c.id} by ${c.by}: the ${ax} design does not assemble: ${e.message}`, { cause: e }); }
    p.designs[ax] = ungrounded(out, dz);
  },
  fitTieRod: (p, ax) => {
    aArmOnly(p, ax, 'fitTieRod');
    const g = fitTires(structuredClone(p.designs[ax]), p.vehicle.tires[ax]);
    groundDesign(g);
    let M;
    try { M = buildModel(g, 0); } catch (e) { throw new Error(`fitTieRod: the ${ax} design does not assemble: ${e.message}`, { cause: e }); }
    const tri = bestInnerTieRod(g, M, 0);
    // the search works on the grounded design; the profile's design may sit higher or lower by a constant
    const dz = g.pts.lbj[2] - p.designs[ax].pts.lbj[2];
    p.designs[ax].pts.tri = [tri[0], tri[1], +(tri[2] - dz).toFixed(2)];
  },
};

// The frame's layout, through lib/frame's edits (the Settings Frame tab's own): no axle. both (default true) makes the
// edit on the other side as well, at the twin node or tube.
//   frameSplit { member, node }: the tube split in two at a node (a pivot on the roll hoop: split the hoop's tube at
//     the pivot's pickup node); frameAdd { i, j, type? (primary | secondary) }: a tube between two nodes;
//   frameRemove { member }: a tube taken out (a free node left joined to nothing goes too); frameNode { at: [x, y, z],
//     id? }: a free node added (or, with the id of one, moved) in car coordinates.
// Node and tube ids are the profile's (get_profile: frame.nodes, frame.members); pickup nodes follow the hardpoints.
const both = (c) => {
  if (c.both !== undefined && typeof c.both !== 'boolean') throw new Error(`${c.op}: both is true or false.`);
  return c.both ?? true;
};
export const FRAME_OPS = {
  frameSplit: (p, c) => { p.frame = splitTube(p.frame, c.member, c.node, { both: both(c) }); },
  frameAdd: (p, c) => { p.frame = addTube(p.frame, c.i, c.j, { type: c.type ?? 'secondary', ...(c.group ? { group: c.group } : {}), both: both(c) }); },
  frameRemove: (p, c) => { p.frame = removeTube(p.frame, c.member, { both: both(c) }); },
  frameNode: (p, c) => { p.frame = placeNode(p.frame, c.at, { ...(c.id !== undefined ? { id: c.id } : {}), both: both(c) }); },
};

// A copy of a profile with the changes made, in order, read back the way a saved profile is. Throws, naming the
// change, when a path doesn't exist, a value has the wrong type, or the profile reader wouldn't keep it (out of range).
export function applyChanges(profile, changes = []) {
  if (!Array.isArray(changes)) throw new Error('changes must be a list of { path, value }, { path, by } or { op, axle }.');
  const p = structuredClone(profile);
  for (const c of changes) {
    if (c && FRAME_OPS[c.op]) {
      try { FRAME_OPS[c.op](p, c); } catch (e) { throw new Error(`${c.op}: ${e.message}`, { cause: e }); }
      continue;
    }
    if (c && c.op !== undefined) {
      if (!OPS[c.op]) throw new Error(`unknown op "${c.op}" (known: ${[...Object.keys(OPS), ...Object.keys(FRAME_OPS)].join(', ')}).`);
      if (!AXES.includes(c.axle)) throw new Error(`${c.op} needs axle: front or rear.`);
      OPS[c.op](p, c.axle, c);
      continue;
    }
    // a stage's own module or face width is optional: it starts from the shared one
    const stage = c && typeof c.path === 'string' && /^drive\.settings\.(module|face)([12])$/.exec(c.path);
    if (stage && p.drive.settings[`${stage[1]}${stage[2]}`] === undefined) p.drive.settings[`${stage[1]}${stage[2]}`] = p.drive.settings[stage[1]];
    const at = c && locate(p, c.path);
    if (!at) throw new Error(noSetting(c && c.path));
    const now = at.o[at.key];
    let v;
    if (c.by !== undefined) {
      if (typeof now !== 'number' || !Number.isFinite(c.by)) throw new Error(`${c.path}: "by" needs a number setting and a number.`);
      v = now + c.by;
    } else v = c.value;
    const { limits: lim, values } = parameter(c.path) || {};
    if (values && !values.includes(v)) throw new Error(`${c.path} must be one of ${values.join(', ')}.`);
    if (Array.isArray(now) ? !Array.isArray(v) || v.length !== now.length || !v.every(Number.isFinite) : typeof v !== typeof now || (typeof v === 'number' && !Number.isFinite(v))) {
      throw new Error(`${c.path} must be ${Array.isArray(now) ? `[${now.map(() => 'number').join(', ')}]` : `a ${typeof now}`}.`);
    }
    if (lim && (v < lim[0] || v > lim[1])) throw new Error(`${c.path} must be from ${lim[0]} to ${lim[1]} (asked for ${+v.toFixed(4)}).`);
    at.o[at.key] = Array.isArray(v) ? [...v] : v;
    // the shared module or face width is both stages': it replaces each stage's own
    const shared = /^drive\.settings\.(module|face)$/.exec(c.path);
    if (shared) for (const i of [1, 2]) p.drive.settings[`${shared[1]}${i}`] = v;
    // a shock is a preset or custom: picking a preset sets its size; changing the size makes it custom
    const shock = /^designs\.(front|rear)\.shock(Id|\.ext|\.stroke)$/.exec(c.path);
    if (shock) {
      const g = p.designs[shock[1]];
      if (shock[2] === 'Id') {
        if (!(v in SHOCKS)) throw new Error(`${c.path} must be one of ${Object.keys(SHOCKS).join(', ')}.`);
        if (v !== 'custom') g.shock = { ext: SHOCKS[v].ext, stroke: SHOCKS[v].stroke };
      } else g.shockId = Object.keys(SHOCKS).find((k) => SHOCKS[k].ext === g.shock.ext && SHOCKS[k].stroke === g.shock.stroke) || 'custom';
    }
  }
  const out = readProfile(p);
  for (const c of changes) {
    // a whole design is read the way a saved one is (readProfile above says what is wrong with it)
    if (c.op !== undefined || /^designs\.(front|rear)$/.test(c.path)) continue;
    if (!same(valueAt(out, c.path), valueAt(p, c.path))) throw new Error(`${c.path} = ${JSON.stringify(valueAt(p, c.path))} is not a value this setting takes.`);
  }
  return out;
}

// The hardpoints the changes moved: { front: [{ key, d: [dx, dy, dz] }], rear: [...] } (axles with none left out); an
// axle whose layout changed (A-arm to trailing arm) is [{ key: 'layout', from, to }].
export function movedPoints(from, to) {
  const r3 = (v) => +v.toFixed(3);
  // a change of layout (A-arm to trailing arm) moves no point: it says so instead (lib/designs pointMoves refuses it)
  const moves = (a, b) => (architectureOf(a) !== architectureOf(b) ? [{ key: 'layout', from: architectureOf(a), to: architectureOf(b) }]
    : pointMoves(a, b).map((m) => ({ key: m.key, d: m.d.map(r3) })));
  return Object.fromEntries(AXES.map((ax) => [ax, moves(from.designs[ax], to.designs[ax])]).filter(([, m]) => m.length));
}

// ---- Time histories ----
// One scenario's response over time for a car under the test inputs (lib/sims runSims scenarios, the Simulations charts'
// own data), thinned to about `samples` points: { scenario, t, chassisLoad (g), wheelTravel / tireLoad (lb) / camber
// (°) / strokeUsed (% of the shock's stroke) per wheel { fl, fr, rl, rr }, peaks (time and value of the highest of
// each), limits (this test's extremes per axle, lib/sims scenarioLimits, and the thresholds they are judged against:
// LIMIT_THRESHOLDS with each axle's full bump travel) }, or { error }. Every series' highest and lowest samples are kept.
export const HISTORY_KINDS = SCENARIOS.map((s) => s.value);
export function scenarioHistory(profile, tests, kind, samples = 60) {
  if (!HISTORY_KINDS.includes(kind)) throw new Error(`history must be one of ${HISTORY_KINDS.join(', ')}.`);
  const car = buildCar(profile, tests);
  if (car.error) return { error: car.error };
  if (car.sims.error) return { error: car.sims.error };
  const r = car.sims.scenarios[kind];
  if (!r) return { error: car.sims.runs?.[kind]?.error || 'Scenario response unavailable.' };
  const n = r.t.length, step = Math.max(1, Math.ceil(n / samples));
  // the test's powertrain (lib/sims powertrain), each channel it models
  const run = car.sims.powertrain?.[kind];
  const powertrain = run?.rows && Object.fromEntries(['mph', 'feet', 'rpm', 'cvt', 'force', 'grip', 'accel']
    .filter(k => run.rows.every(row => Number.isFinite(row[k]))).map(k => [k, run.rows.map(row => row[k])]));
  // evenly spaced samples, plus every series' highest and lowest sample, so thinning never hides a peak
  const strokeUsed = Object.fromEntries(Object.entries(r.wheelTravel).map(([w, v]) => [w, v.map((x) => strokeAt(car.sims.ax[w[0] === 'f' ? 'front' : 'rear'], x))]));
  const series = [...Object.values(powertrain || {}), r.chassisLoad, ...['wheelTravel', 'tireLoad', 'camber'].flatMap((k) => Object.values(r[k])), ...Object.values(strokeUsed)];
  const ext = (arr, sign) => arr.reduce((b, v, i) => (sign * v > sign * arr[b] ? i : b), 0);
  const idx = [...new Set([...Array.from({ length: Math.ceil(n / step) }, (_, i) => i * step), n - 1, ...series.flatMap((s) => [ext(s, 1), ext(s, -1)])])].sort((a, b) => a - b);
  const pick = (arr) => idx.map((i) => +arr[i].toFixed(4));
  const wheels = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, pick(v)]));
  const peak = (arr) => { const i = ext(arr, 1); return { t: +r.t[i].toFixed(4), value: +arr[i].toFixed(4) }; };
  return {
    ...(powertrain ? { powertrain: wheels(powertrain) } : {}),
    scenario: kind, t: pick(r.t), chassisLoad: pick(r.chassisLoad), wheelTravel: wheels(r.wheelTravel), tireLoad: wheels(r.tireLoad), camber: wheels(r.camber),
    strokeUsed: wheels(strokeUsed),
    peaks: { chassisLoad: peak(r.chassisLoad), wheelTravel: Object.fromEntries(Object.entries(r.wheelTravel).map(([k, v]) => [k, peak(v)])), tireLoad: Object.fromEntries(Object.entries(r.tireLoad).map(([k, v]) => [k, peak(v)])) },
    limits: { ...roundDeep(scenarioLimits({ ...car.sims, scenarios: { [kind]: r } })[kind]), thresholds: thresholds((ax) => travelSplit(car.models[ax]).bump) },
  };
}

// What a test's extremes are judged against (lib/checks): stroke used warns over DROP_WARN % and fails past 100 %
// (the shock bottoms out); a tire at 0 lb has left the ground; fullBump: each axle's wheel travel from ride height to
// full bump (in), where the wheel-travel charts draw their dashed line.
export const LIMIT_THRESHOLDS = { strokeUsed: { warn: DROP_WARN, fail: 100 }, tireLoad: { lift: 0 } };
const thresholds = (bump) => ({ ...LIMIT_THRESHOLDS, fullBump: Object.fromEntries(AXES.map((ax) => [ax, +bump(ax).toFixed(4)])) });
const roundDeep = (o) => (typeof o === 'number' ? +o.toFixed(4) : Array.isArray(o) ? o.map(roundDeep) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, roundDeep(v)])) : o);

// Every test's extremes for a car (evaluate's `limits`): { thresholds, tests: { [kind]: { chassisG, front, rear } }
// (lib/sims scenarioLimits: each axle's stroke used, wheel travel, tire load and camber, min and max with the time
// and wheel), worst: { front, rear } (the most stroke used in any test, the least tire load in any but the drop, each
// with its test and the check it gives) }, or { error }.
export function testLimits(profile, tests) {
  const m = profileMetrics(profile, tests, { need: ['strokemax-front'] });
  if (m.error) return { error: m.error };
  if (m.simError) return { error: m.simError };
  const worst = Object.fromEntries(AXES.map((ax) => [ax, roundDeep({
    stroke: { ...m.axle[ax].env.stroke, state: m.axle[ax].bottom[1] }, tire: { ...m.axle[ax].env.tire, state: m.axle[ax].wheelLift[1] },
  })]));
  return { thresholds: thresholds((ax) => m.axle[ax].bump), worst, tests: roundDeep(m.limits) };
}

// ---- Objectives ----
// A whole-car objective: what the team wants from a car, scored with the optimizer's own formula (engine/optcore
// softCost: priority × (miss ÷ tolerance)², "min" / "max" only past their limit, "minimize" against 0), over the
// comparison's metrics. [{ metric (a numeric metric id), kind (goal | min | max | minimize), goal (not for
// minimize), tol, priority (low | medium | high, default medium), hard (a limit to report as broken) }].
// checks: 'pass' also counts every failed design check as a broken limit.
export function readObjective(o) {
  const terms = Array.isArray(o) ? o : o && Array.isArray(o.terms) ? o.terms : null;
  if (!terms || !terms.length) throw new Error('an objective is a list of { metric, kind, goal, tol, priority?, hard? }.');
  const out = terms.map((t, i) => {
    const r = ROWS.find((x) => x.id === (t && t.metric));
    const at = `objective term ${i + 1}`;
    if (!r) throw new Error(`${at}: unknown metric "${t && t.metric}"; ${LISTS}.`);
    if (r.check ? !r.num : !r.better && r.dec === undefined) throw new Error(`${at}: ${r.id} is not a number; use its check in checks: "pass", or a numeric metric.`);
    if (!OPT.KINDS.includes(t.kind)) throw new Error(`${at}: kind must be one of ${OPT.KINDS.join(', ')}.`);
    if (!(t.tol > 0)) throw new Error(`${at}: tol must be above 0 (the miss that costs 1 at low priority).`);
    if (t.kind !== 'minimize' && !Number.isFinite(t.goal)) throw new Error(`${at}: goal must be a number.`);
    if (t.priority !== undefined && !(t.priority in OPT.PRI)) throw new Error(`${at}: priority must be low, medium or high.`);
    return { metric: r.id, label: r.label, unit: r.unit || '', kind: t.kind, goal: t.kind === 'minimize' ? 0 : t.goal, tol: t.tol, priority: t.priority || 'medium', hard: Boolean(t.hard) };
  });
  return { terms: out, checks: o && o.checks === 'pass' ? 'pass' : null };
}
// A car's score against an objective (lower is better): { score, broken: [metric ids, or check ids], terms:
// [{ metric, value, cost, met }] }. A metric with no value (e.g. no wheel lift) costs nothing and is reported so.
export function scoreMetrics(m, objective) {
  const ob = objective.terms ? objective : readObjective(objective);
  const terms = ob.terms.map((t) => {
    const v = cell(ROWS.find((x) => x.id === t.metric), m).value;
    if (typeof v !== 'number' || !Number.isFinite(v)) return { metric: t.metric, value: null, cost: 0, met: null };
    const opt = { kind: t.kind, goal: t.goal, tol: t.tol, pri: t.priority };
    return { metric: t.metric, value: v, cost: OPT.softCost(opt, v), met: OPT.met(opt, v) };
  });
  const broken = [
    ...ob.terms.filter((t, i) => t.hard && terms[i].met === false).map((t) => t.metric),
    ...(ob.checks === 'pass' ? ROWS.filter((r) => r.check && r.check(m)[1] === 'crit').map((r) => r.id) : []),
  ];
  return { score: terms.reduce((s, t) => s + t.cost, 0), broken, terms };
}

// ---- Optimizer ----
// One axle of a profile through the hardpoint optimizer (lib/optimizer, the Optimize tab's own search) with request
// settings (optSettings, over saved: the user's Optimize tab settings, or null for the defaults). The search runs on the design as the pages put it on the car (on its tires, grounded); the
// result is moved back to the profile's coordinates. Returns { profile (with the result in place, unchanged if
// nothing better was found), evals, targets: [{ id, label, unit, kind, goal, tol, hard, before, after, met }],
// broken, binding, moved, atLimit } or { error }. server/study adds the changed car's checks.
export function optimizeCar(profile, ax, request = {}, tests = SIM_DEF, saved = null) {
  if (!AXES.includes(ax)) throw new Error('axle must be front or rear.');
  if (architectureOf(profile.designs[ax]) !== 'aarm') throw new Error(`the ${ax} suspension is a trailing arm: the Optimize tab's search moves A-arm points. Use optimize_car with its points as path variables (designs.${ax}.pts.link2I.z, range 1).`);
  const o = optSettings(ax, request, saved);
  const { g: base, dz } = grounded(profile, ax);
  const run = optimizeDesign(base, o, optContext(ax, profile.vehicle, { ...SIM_DEF, ...tests }));
  if (run.error) return { error: run.error };
  const r = (v) => (typeof v === 'number' ? +v.toFixed(4) : v);
  const targets = run.targets.map((t) => ({ id: t.id, label: t.label, unit: t.unit, kind: t.kind, goal: t.goal, tol: t.tol, hard: t.hard,
    before: r(run.before && run.before[t.id]), after: r(run.metrics[t.id]), met: run.assess.met.includes(t.id) }));
  const out = structuredClone(profile);
  if (run.moves.length) out.designs[ax] = ungrounded(run.g, dz);
  // hard limits the design broke before the run: the search pushes hard to meet them, and wrecks the rest if the
  // chosen variables can't
  const startBroken = run.targets.filter((t) => t.hard && run.before && !OPT.met(t, run.before[t.id])).map((t) => t.id);
  const varPts = new Set(run.vars.flatMap((v) => v.pts || []));
  const why = (key) => (varPts.has(key) ? undefined : key === 'tri' ? 'placed for bump steer (stage 2)' : key === 'shkU' ? 'refit to hold sag' : key === 'shkL' ? 'rides along its arm' : 'moved with a variable');
  const result = readProfile(out);
  return {
    profile: result, evals: run.evals, targets, broken: run.assess.broken, binding: run.assess.binding,
    ...(startBroken.length ? { startBroken, warning: `The design already broke ${startBroken.join(', ')} before the run. The search pushes hard to meet a hard limit; if the variables you allowed can't change it, the rest of the result suffers. Allow variables that can, or set those targets hard: false.` } : {}),
    moved: run.moves.map((m) => ({ key: m.key, d: m.d.map((v) => +v.toFixed(3)), to: result.designs[ax].pts[m.key] ?? result.designs[ax].wc,
      ...(m.lim ? { atRangeLimit: true } : {}), ...(why(m.key) ? { why: why(m.key) } : {}) })),
    atLimit: run.atLim.map((v) => v.id),
  };
}

// What loading `to` in place of `from` would change: { moved (movedPoints), settings: [{ path, from, to }] (every other
// setting that differs: vehicle, tires, shock, alignment, tuning, drivetrain), curve (the engine curve differs) }.
export function carDiff(from, to) {
  const settings = [];
  const walk = (a, b, path) => {
    if (Array.isArray(a) || Array.isArray(b) || (a && typeof a === 'object') || (b && typeof b === 'object')) {
      if (/^designs\.(front|rear)\.(pts|wc)$/.test(path) || path === 'drive.curve') return;
      for (const k of new Set([...Object.keys(a || {}), ...Object.keys(b || {})])) walk(a?.[k], b?.[k], path ? `${path}.${k}` : k);
      return;
    }
    if (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) > 1e-9 : a !== b) settings.push({ path, from: a ?? null, to: b ?? null });
  };
  walk(from, to, '');
  return { moved: movedPoints(from, to), settings, curve: JSON.stringify(from.drive.curve) !== JSON.stringify(to.drive.curve) };
}

// ---- Results ----
const rows = () => COMPARE_GROUPS.flatMap((g) => g.rows.map((r) => ({ ...r, group: g.title })));
const ROWS = rows();
// One row's result for a car: { value, state? } (value a number, text or null; checks carry 'good' | 'warn' | 'crit').
function cell(r, m) {
  if (r.check) { const [v, state] = r.check(m); return { value: v, state }; }
  const v = r.get(m);
  return { value: v === undefined ? null : v };
}
const pick = (ids) => {
  if (ids === undefined) return ROWS;
  if (!Array.isArray(ids)) throw new Error('metrics must be a list of metric ids.');
  return ids.map((id) => {
    const r = ROWS.find((x) => x.id === id);
    if (!r) throw new Error(`unknown metric "${id}"; ${LISTS}.`);
    return r;
  });
};

// profileMetrics, remembered by signature (the server keeps one cache for every request).
export function metricsCache(size = 300) {
  const seen = new Map();
  return (profile, tests) => {
    const sig = signature(profile, tests);
    if (seen.has(sig)) { const m = seen.get(sig); seen.delete(sig); seen.set(sig, m); return m; }
    const m = profileMetrics(profile, tests);
    seen.set(sig, m);
    if (seen.size > size) seen.delete(seen.keys().next().value);
    return m;
  };
}
const direct = (profile, tests) => profileMetrics(profile, tests);

// One car: { status, error?, metrics: [{ id, group, label, unit, value, state? }] }. status is the worst check.
export function evaluateCar(profile, tests, { metrics, objective, run = direct } = {}) {
  const m = run(profile, tests);
  if (m.error) return { status: 'crit', error: m.error, metrics: [] };
  return {
    status: overallState(m), statusBy: statusBy(m), checks: checkList(m),
    ...(objective ? { objective: scoreMetrics(m, objective) } : {}),
    ...(m.simError ? { simError: m.simError } : {}),
    metrics: pick(metrics).map((r) => ({ id: r.id, group: r.group, label: r.label, unit: r.unit || '', ...cell(r, m) })),
  };
}

// Cars side by side: [{ name, profile }] -> { cars: [{ name, status, error? }], baseline, rows: [{ id, group, label,
// unit, better, values, deltas (from the baseline; null where either isn't a number), best (car indexes), states? }] }.
export function compareCars(cars, tests, { baseline = 0, metrics, objective, run = direct } = {}) {
  if (!Array.isArray(cars) || !cars.length) throw new Error('give at least one car.');
  if (!Number.isInteger(baseline) || baseline < 0 || baseline >= cars.length) throw new Error('baseline must be the index of one of the cars.');
  const ms = cars.map((c) => run(c.profile, tests));
  const out = pick(metrics).map((r) => {
    const cells = ms.map((m) => (m.error ? { value: null } : cell(r, m)));
    const values = cells.map((c) => c.value);
    const b = values[baseline];
    return {
      id: r.id, group: r.group, label: r.label, unit: r.unit || '', better: r.check ? null : r.better ?? null,
      values,
      deltas: values.map((v, i) => (i !== baseline && typeof v === 'number' && typeof b === 'number' ? v - b : null)),
      best: r.check ? [] : [...bestColumns(values.map((v) => (typeof v === 'number' ? v : null)), r.better, r.dec)],
      ...(r.check ? { states: cells.map((c) => c.state ?? null) } : {}),
    };
  });
  const scores = objective ? ms.map((m) => (m.error ? null : scoreMetrics(m, objective))) : null;
  return {
    cars: cars.map((c, i) => ({ name: c.name, status: ms[i].error ? 'crit' : overallState(ms[i]), ...(ms[i].error ? { error: ms[i].error } : { statusBy: statusBy(ms[i]), checks: checkList(ms[i]) }),
      ...(scores && scores[i] ? { score: scores[i].score, broken: scores[i].broken } : {}) })),
    baseline, rows: out,
    // the lowest score among the cars that break no limit of the objective
    ...(scores ? { best: (() => { const ok = scores.map((s, i) => [s, i]).filter(([s]) => s && !s.broken.length); return ok.length ? ok.reduce((a, b) => (b[0].score < a[0].score ? b : a))[1] : null; })() } : {}),
  };
}

// The values a sweep visits: `values`, or `steps` evenly from `from` to `to`.
export function sweepValues({ values, from, to, steps }, choices) {
  const v = values ?? (Number.isFinite(from) && Number.isFinite(to) && Number.isInteger(steps) && steps >= 2
    ? Array.from({ length: steps }, (_, i) => from + (to - from) * i / (steps - 1)) : null);
  // Each categorical value is checked by applyChanges so errors name the choices at that point.
  const numeric = (x) => Number.isFinite(x) || (Array.isArray(x) && x.every(Number.isFinite));
  if (!Array.isArray(v) || !v.length || (!choices && !v.every(numeric))) {
    throw new Error('give values: [...] or from, to and steps (2 or more).');
  }
  if (v.length > MAX_SWEEP) throw new Error(`a sweep visits at most ${MAX_SWEEP} values.`);
  return v;
}

// One setting or test input moved through values, everything else held: { path, mode ('value' | 'by'), points:
// [{ x, status, error?, values: { metricId: value } }], metrics: [{ id, label, unit, better }] }. path is a setting
// of the car, or tests.<key> for a test input (tests.H: the drop height). by: the values are added to the car's own
// setting (or the test's) instead of replacing it. after: changes made at each point after the swept one (e.g.
// { op: 'fitTieRod', axle } to re-solve bump steer). A value that can't be taken gives that point an error, not the sweep.
export function sweepCar(profile, tests, { path, variable, by = false, after = [], metrics, objective, run = direct, ...range }) {
  const rs = pick(metrics), xs = sweepValues(range, parameter(path)?.values);
  const test = typeof path === 'string' && path.startsWith('tests.') ? path.slice(6) : null;
  // an optimizer variable instead of a path: { axle, id }, moved by each value from where the car has it
  if (variable) {
    if (!variable || !AXES.includes(variable.axle) || !OPT.VARS.some((v) => v.id === variable.id)) throw new Error(`variable must be { axle: front | rear, id } with id one of ${OPT.VARS.map((v) => v.id).join(', ')}.`);
    path = `variable ${variable.axle}.${variable.id}`;
  } else if (test !== null ? !TEST_KEYS.includes(test) : valueAt(profile, path) === undefined) {
    throw new Error(test !== null ? `unknown test input "${test}" (known: ${TEST_KEYS.join(', ')}).` : noSetting(path));
  }
  const points = xs.map((x) => {
    let p = profile, t = tests;
    try {
      if (test !== null) {
        const v = by ? tests[test] + x : x, [lo, hi] = SIM_LIMITS[test];
        if (!Number.isFinite(v) || v < lo || v > hi) throw new Error(`test input ${test} must be a number from ${lo} to ${hi} (asked for ${+Number(v).toFixed(4)}).`);
        t = { ...tests, [test]: v };
      } else if (variable) p = applyChanges(profile, [{ op: 'variable', axle: variable.axle, id: variable.id, by: x }, ...after]);
      else p = applyChanges(profile, [by ? { path, by: x } : { path, value: x }, ...after]);
    } catch (e) { return { x, status: 'crit', error: e.message, values: {} }; }
    const m = run(p, t);
    if (m.error) return { x, status: 'crit', error: m.error, values: {} };
    const sc = objective ? scoreMetrics(m, objective) : null;
    const failing = checkList(m).crit;
    return { x, status: overallState(m), statusBy: statusBy(m), ...(failing.length ? { failing } : {}), ...(sc ? { score: sc.score, broken: sc.broken } : {}), values: Object.fromEntries(rs.map((r) => [r.id, cell(r, m).value])) };
  });
  return { path, mode: by || variable ? 'by' : 'value', points, metrics: rs.map((r) => ({ id: r.id, label: r.label, unit: r.unit || '', better: r.check ? null : r.better ?? null })) };
}

// the rules of thumb's Checks row ids, for GUIDANCE
const GUIDE_CRIT = Object.keys(GUIDES).flatMap((id) => guideLevels(id).filter((l) => l.state === 'crit').map((l) => `${GUIDES[id].label.toLowerCase()} ${levelText(id, l)}${GUIDES[id].axles ? ` (${GUIDES[id].axles.join(', ')})` : ''}`)).join('; ');
const GUIDE_IDS = [...GUIDE_AXLE.map((id) => `${id.toLowerCase()}check-<axle>${GUIDES[id].axles ? ` (${GUIDES[id].axles.join(', ')} only)` : ''}`), 'rollgradcheck'].join(', ');

// How the settings behave, learned the hard way: for anyone (or any agent) changing a car through these studies.
// Each is a fact of the models here, not general advice.
export const GUIDANCE = [
  'Every car carries its frame (frame.nodes, frame.members in get_profile; pickup nodes sit at the suspension\'s hardpoints and follow them). The Frame rows (frameweight, framestiff, framemargin, framewhere, framefree) and the framecheck and rulescheck checks need the frame solver: evaluate_car and compare_cars work them out when metrics is left out or names one of them (a few seconds a new car; the status and statusBy.frame then count the frame), else they are empty and the status leaves the frame out. Sweeps and the optimizers don\'t judge the frame. If the solver isn\'t running, they say so and only the tube weight, tube count and rules are given.',
  'Moving a suspension pivot moves its frame node, and every tube ending there, with it: a pivot moved onto another tube isn\'t joined to it until that tube is split at the pivot\'s node (frameSplit), and a tube left running alongside the new one (the old bracket) should be removed (frameRemove). Read framewhere and framefree after a layout change: a tube far shorter than the rest, or a pickup off the frame, shows there.',
  'The car "current" is the one on the user\'s screen (the browser sends it as it changes and when the page gets focus, so with several open it is the page in use); "default" is the app\'s starting car. The server keeps the last car sent, with the user\'s Optimize settings and test inputs, so with the app closed "current" is the car as they left it (its name says Last car on screen). Only if no page has ever sent one is there no current car: ask the user to open the app, or use a saved profile.',
  'Test inputs (drop height, corner speed and radius, road bump, brake, run duration, hill) start from the user\'s own, as their page last sent them, so results match what they see; tests changes those, and testBase: "defaults" starts from the app\'s defaults instead (testsFrom in each result says which). With no page open they are the defaults. They apply to every car in a request, saved and default ones too.',
  'Sag comes from the geometry: the shock\'s length at ride height, set by its mounts. designs.<axle>.sagTarget is only the target of the Design tab\'s Fit shock tool and changes nothing on its own.',
  'The tire sets the wheel center\'s height above the ground: a design is put on the ground on its tire. So designs.<axle>.wc z is the wheel center relative to the hardpoints, and raising it lowers every hardpoint by the same amount (less ground clearance, a lower roll center). A bigger tire (vehicle.tires.<axle>.tireDia) raises the whole design by the change in radius and leaves the wheel travel as it was.',
  'Two checks judge handling on dirt (rules of thumb, not rule requirements): toeslope-<axle>, the steepest toe change per inch within 2 in of ride height (passes under 0.1°/in, fails from 0.25°/in; the rear also warns when it toes out going into bump), and rollcamber-<axle>, the outside tire\'s camber to the ground in the corner test (passes from −3° to +1.5°). Toe near ride height is very sensitive to the tie rod or toe link\'s inner end: 0.1 in of height moves it about 0.1°/in, so end geometry changes with fitTieRod. Camber in the corner moves with camber gain (the arms\' length ratio and the upper arm\'s angle) and static camber.',
  `More rules of thumb for a Baja car on dirt are checks too, and count in status (lib/checks GUIDES; each Checks row's about text says why and where it warns or fails): ${GUIDE_IDS}. Those that can fail: ${GUIDE_CRIT}; the optimizers treat a failure as a broken limit. The rest only warn. None is a Baja SAE rule, and a team may tune them. When you recommend a car that warns on one, tell the user which and why.`,
  'Every result says which checks fail (checks.crit), which warn (checks.warn) and which it could not make (checks.unchecked, each with why). A car is only cleared when unchecked is empty: no optimizer or sweep solves the frame, and a request whose metrics leave out every test skips bottomout and wheellift. Run what unchecked names (usually evaluate_car with metrics left out) before calling a design good.',
  'Moving an arm\'s pivots or ball joint changes bump steer unless the tie rod (front) or toe link (rear) moves with it. Its inner point\'s height alone trims the slope of the toe curve but not its curvature; end the changes with { op: "fitTieRod", axle } to search its inner point in Y and Z for the least toe swing (as the Design tab does), or pass it as a sweep\'s after. Always read steer-<axle> after a geometry change.',
  'Air spring progression (designs.<axle>.prog) firms the end of the stroke: less drop bottom-out, a little more peak drop g and a little less body roll. Damping ratios (zetaC, zetaR) change the drop\'s response.',
  'Gear bending margins grow in proportion to face width and roughly with module squared (Lewis). Bigger gears cost outside diameter, shaft span and mass (gearsize, gearspan, gearmass); that mass is not added to vehicle.weight, so add it yourself if it matters.',
  'More tire friction (vehicle.mu) lowers the landing shock margin: the grip caps the tire force that back-drives the gears on landing. A higher drop (tests.H) lowers it too.',
  'A car\'s status is its worst check: the suspension checks of both axles and the two gear checks. Each check\'s threshold is in its metric\'s about text. bottomout-<axle> (stroke used in any test: warns over 90 %, fails when the shock bottoms out) and wheellift-<axle> (least tire load in any test but the drop: warns at 0 lb) cover every test, not only the drop and the corner; strokemaxtest / tiremintest say which test and when.',
  'Checks with a number (width, sag, steer, droplimit, bottomout, wheellift, gearcheck, landingcheck: numeric in describe_model) can be objective terms, e.g. { metric: "width-front", kind: "max", goal: 62, tol: 0.25, hard: true } to narrow the car, or { metric: "bottomout-rear", kind: "max", goal: 90, tol: 2, hard: true } to keep the rear off its bump stop in every test. optimize_car holds bottomout only when the objective names a metric that runs every test (strokemax, tiremin, bottomout, wheellift; ~0.2 s a car instead of ~30 ms); its result\'s status and broken limits are always judged over every test.',
  'To see how close a car runs to its limits through the tests, evaluate_car with limits: true gives every test\'s extremes per axle (stroke used, wheel travel, tire load, camber; min and max with time and wheel; peak chassis g) and the thresholds; history adds one test\'s curves with strokeUsed per wheel. Point the user at it with show_on_screen focus sim-wheel-travel or sim-tire-load and that scenario.',
  'vehicle.cgh is an input: raising the car (a lower wheel center, a bigger tire) doesn\'t move it, and neither do heavier parts. Raise or add it yourself when a change would move it (about the ride height change × the sprung share for the CG).',
  'Not modelled: anti-roll bars, a tire grip limit in the suspension sims (the 30 ft / 20 mph corner is assumed reachable), damping in steady cornering (quasi-static), compliance, and a tie rod or arm hitting anything. Gears add no rotating inertia or mass to the car, so gear size never changes the drivetrain runs.',
  'Roll comes from the wheel rates (rate-<axle>), the roll centers and the roll moment arm: rollgrad is the result per g, lltd the front share of load transfer (balance). The air springs are set for the design\'s sag at ride height, so more weight raises the pressure and leaves roll unchanged. A stiffer spring means less sag: lengthen the shock at ride height (raise designs.<axle>.pts.shkU.z) or add progression; both cost bump travel and clearance at full bump.',
  'Geometry detail metrics (geo-*) give the optimizer\'s own measurements for any car: camber at bump and droop, camber gain, roll center movement and sideways shift in roll, motion ratio, shock clearance to the upper arm, arm gap, ball joint room inside the rim, stroke the linkage leaves unused, kingpin, caster and its change through travel, scrub, mechanical trail, anti-dive (front) and anti-squat (rear). track-<axle> is the track at ride height. Each about text gives the Optimize tab\'s default for that axle. Packaging limits (shock clearance, arm gap, ground clearance) are not design checks, so status doesn\'t show them: read them.',
  'Gear margins: bending uses peak engine torque through the CVT\'s lowest ratio and the service factor; the landing shock is the drop sim\'s peak load on both driven tires × friction × rolling radius, driven back through each stage with no service factor. Lewis bending with form factor 0.484 − 2.87 / teeth, the weaker of pinion and gear. bending-1 / -2 and landing-1 / -2 show which stage sets the margin; module1 / face1 and module2 / face2 size one stage alone.',
  'The optimizer (optimize_axle, POST /api/study/optimize) is the Optimize tab\'s own search from its defaults: preset basic moves only arm heights and width. Read its broken limits and variables at their range limits: a hard limit it can\'t meet makes it push everything (the default rear design breaks shock clearance, which only the shock preset can fix). Pick variables that can reach the goal, then compare the result with the car before.',
  'optimize_car (POST /api/study/optimize-car) searches the whole car in the background against an objective, over at most 10 variables: optimizer variables on either axle and number settings with a range. It searches best with few: seed each axle\'s geometry with optimize_axle, then let optimize_car trade what couples them (progression, track, pivot heights front against rear, gearing). Each car costs ~30 ms, or ~0.2 s when the objective needs event times or link loads, so those runs try fewer cars. Failing design checks count as broken hard limits unless checks is "ignore". It is a local search: a result with variables atRangeLimit wants a wider range, and a different start may find another answer.',
  'Link loads (load-<member>-<axle>) are each member\'s peak force over every recorded moment of every test, a magnitude, with loadtest-<axle> naming the largest and its test. Use them as max terms (hard for a part\'s rating) to keep a geometry change from loading a part past what it was built for.',
  'Hardpoints have no limits of their own: a move is refused only if the linkage can\'t assemble or the shock can\'t reach. Judge packaging with the geometry detail metrics and the frame you have.',
  'For several drop heights (or turn radii) on one car, sweep_setting a test input (path tests.H) in one call; for one scenario\'s time history (drop, corner, heave, roll, brake, static, accel, hill), evaluate_car with history.',
  'Hardpoints are the left corner (Y outboard is +); the right corner is its mirror, so a change applies to both sides.',
  'The rear can be a trailing arm with two lateral links instead of an A-arm, for a layout trade-off: { path: "designs.rear", value: { arch: "trailing-links", pts: { pivot, link1I, link1O, link2I, link2O, shkL, shkU }, wc, shock: { ext, stroke }, staticCamber, staticToe } } (the arm and carrier are one rigid body on a spherical front joint, the links have a ball joint at each end, the shock sits on the arm; outboard brakes, a chassis-mounted differential and plunging CV shafts). Every metric, test and check runs on it; the A-arm-only ones (kingpin, caster, scrub, trail, arm gap, ball joint room, the A-arm members\' loads) are null, and it has its own: arch-rear, geo-pivotTilt-rear (the front joint\'s tilt off a bolt across the car: a rod end\'s misalignment rating must cover it) and load-pivot / load-link1 / load-link2-rear. Move its points by path (designs.rear.pts.link2I.z), also as optimize_car path variables; the optimizer variables, fitTieRod and optimize_axle are the A-arm\'s. Its toe swing (steer-rear) comes from the links: tune their inner ends. It can be saved, shown beside the user\'s car (propose_car, show_on_screen show) and loaded (load_car): the pages draw it, simulate it, solve its frame and take its points typed or dragged; the Optimize tab\'s search is the A-arm\'s.',
  'To show the user a design, save it with propose_car (MCP) and give them its links: it opens beside their own car, dashed and dotted on the pages. They compare any saved car with theirs by picking it in Compare (the navbar) or in the Profiles menu (one at a time: it fills the Compare table and draws on every chart). Name the exact changes (path and value) too, so they can make them.',
];

// What a study can name and what each number means, for GET /api/study/model.
export function describeModel() {
  return {
    units: 'Inches, pounds, degrees unless a unit says otherwise. Drivetrain forces in N, gear sizes in mm.',
    axes: 'X forward, Y left (outboard for the left corner), Z up; origin on the ground at the axle centerline. Only the left corner is solved; the right is mirrored.',
    signs: 'Camber negative = top in; toe positive = toe-in; wheel travel positive = bump; shock force positive = compression.',
    changes: 'A change is { path, value } or { path, by } (added to a number), made in order. A point is [x, y, z]; .x, .y or .z names one coordinate. Changes are checked against the limits and read back the way a saved profile is. { op: "fitTieRod", axle } moves the inner tie rod (front) or toe link (rear) end for the least bump steer on the car as changed so far: put it after geometry changes. Results list the hardpoints the changes moved. A sweep can also move a test input (path tests.H, tests.R and so on), and its after changes are made at every point (e.g. fitTieRod). The frame\'s layout changes by op, on both sides unless both: false: { op: "frameSplit", member, node } splits a tube at a node, { op: "frameAdd", i, j, type? } adds a tube, { op: "frameRemove", member } removes one, { op: "frameNode", at: [x, y, z], id? } adds (or moves) a free node; tube sizes by path, e.g. frame.types.primary.wall.',
    cars: 'A car is "current" (on the user\'s screen), "default", "template:<id>" (the app\'s starting cars, one per layout: lib/templates), the id of a saved profile, or a profile object { vehicle, designs, drive, frame, seat? } (seat: { seatX, seatZ, recline }, where the hips are in inches ahead of the rear axle and above the ground, and degrees from vertical; only for a car whose cockpit isn\'t where the default seat is, and the roll cage rules measure from it, so keep it when you copy a car). Its frame is saved with it (the default frame if it has none).',
    parameters: PARAMETERS,
    tests: TESTS,
    metrics: ROWS.map((r) => ({ id: r.id, group: r.group, label: r.label, unit: r.unit || '', better: r.check ? null : r.better ?? null, check: Boolean(r.check),
      numeric: r.check ? Boolean(r.num) : Boolean(r.better || r.dec !== undefined), about: r.about, source: r.source })),
    checkStates: { good: 'pass', warn: 'warning', crit: 'fail' },
    guidance: GUIDANCE,
    optimizer: describeOptimizer(),
    objectives: 'An objective scores a whole car: { terms: [{ metric (a numeric metric id), kind (goal | min | max | minimize), goal, tol, priority (low | medium | high), hard }], checks?: "pass" }. Each term costs priority (1, 4, 16) × (miss ÷ tol)², with the optimizer\'s meaning of each kind; lower totals are better. A hard term, and with checks "pass" any failed design check, is reported as a broken limit. The team\'s saved objectives: list_objectives (GET /api/objectives).',
    assumptions: referenceText(),
    glossary: { terms: glossaryText(), sources: GLOSSARY_SOURCES },
    assumptionsNote: 'The Models topics of the app\'s Resources page, one entry per model (conventions, vehicle, linkage, roll center, spring and damper, road response, drop, cornering, link loads, design checks, optimizer, engine and CVT, acceleration, gears): a summary, its equations (LaTeX, with what the symbols are and the function that holds each), what it assumes, what it does not model, and its sources.',
  };
}

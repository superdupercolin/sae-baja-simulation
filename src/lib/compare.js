// Comparing profiles: each profile's whole car run through the same models, sims and checks the pages use, under
// one set of test inputs (the suspension sims' and the drivetrain's), and the rows of the comparison table. Pure.
import { AXES, HARDPOINTS, NAME, SHOCKS } from './constants.js';
import { BENDING_MIN, FRAME_WARN, GUIDES, unitAfter, GUIDE_AXLE, axleGuides, guideOn, guideText, judgeGuide, REAR_TOE_OUT, ROLL_CAMBER_OK, ROLL_CAMBER_WARN, TOE_SLOPE_FAIL, TOE_SLOPE_OK, checkRollCamber, checkToeSlope, rearToesOut, checkBending, checkBottom, checkDrop, checkLanding, checkLift, checkLimit, checkSag, checkSteer, checkWheelLift, checkWidth, DROP_WARN, STEER_FAIL, STEER_OK, WIDTH_MAX, worst } from './checks.js';
import { gearMass, performance } from '../engine/drivetrain.js';
import { readDriveSettings } from './driveSettings.js';
import { axleMetrics, driveEvents, landingCheck, readDriveSimInputs } from './driveSims.js';
import { TOE_SPAN, buildModel, bumpClearance, bumpClearancePoint, fitTires, groundDesign, halfTrackSpan, rcOf, rideState, rollAxis, trailingMetrics, travelSplit, wheelTravel } from './geometry.js';
import { axleEnvelope, runSims, scenarioLimits, scenarioLoad, scenarioLoadRanges } from './sims.js';
import { SCENARIOS } from './scenarios.js';
import { vehicleDriveInputs } from './vehicle.js';
import { initOpt, OPT, optContext } from './optimizer.js';
import { freeLabel } from './frameCar.js';
import { RULEBOOK } from './frameRules.js';
import { ARCHITECTURES, architectureOf, assertDesignAxle, TRAILING_POINTS } from './suspensionArchitecture.js';

// The point that sets the clearance, by name; an arm's two pivots at one height are named together.
const clearanceLabel = (ax, g, key) => {
  if (architectureOf(g) === 'trailing-links') return TRAILING_POINTS.find(([k]) => k === key)[1] + (/O$|shkL/.test(key) ? ' (at full bump)' : '');
  const pair = { lcaF: 'lcaR', lcaR: 'lcaF', ucaF: 'ucaR', ucaR: 'ucaF' }[key];
  if (pair && Math.abs(g.pts[key][2] - g.pts[pair][2]) < 1e-6) return key[0] === 'l' ? 'Lower arm, both pivots' : 'Upper arm, both pivots';
  return HARDPOINTS(ax).find(([k]) => k === key)[1] + (key === 'lbj' || key === 'ubj' ? ' (at full bump)' : '');
};
const SIM_DEF_BRAKE = { brake: 0.8 }; // the optimizer context's braking g when the test inputs don't give one

// One profile's car put together the way the pages put the current one together: each design on the profile's
// tires and grounded, its model, and the sims under the test inputs. { veh, geo, models, sims } or { error } if a
// design doesn't assemble (sims may itself be { error }). Shared by the comparison and the charts' compared car.
// runs: false leaves out the full-throttle runs and powertrain plots; responses: the response tests to run (runSims).
export function buildCar(profile, sim, driveInputs, { runs = true, responses } = {}) {
  const veh = profile.vehicle, geo = {}, models = {};
  for (const ax of AXES) {
    try { assertDesignAxle(profile.designs[ax], ax); } catch (e) { return { error: e.message }; }
    const g = fitTires(JSON.parse(JSON.stringify(profile.designs[ax])), veh.tires[ax]);
    groundDesign(g);
    try { models[ax] = buildModel(g, 0); } catch (e) { return { error: `The ${ax} design does not assemble: ${e.message}` }; }
    geo[ax] = g;
  }
  return { veh, geo, models, drive: driveOf(profile), sims: runSims(geo, models, veh, sim, runs ? { ...driveOf(profile), inputs: driveInputs || readDriveSimInputs(sim) } : undefined, { responses }) };
}

// The drivetrain of a profile as the drivetrain page takes it: settings with the vehicle's inputs, and the curve.
export const driveOf = (profile) => ({ c: { ...readDriveSettings(profile.drive.settings), ...vehicleDriveInputs(profile.vehicle) }, curve: profile.drive.curve });

// The link-load members (engine/loads), named for any design: the "shock arm" carries the shock, the "other arm"
// is the two-force pair of legs.
export const LOAD_MEMBERS = [
  ['shock', 'Shock'], ['legF', 'Other arm, front leg'], ['legR', 'Other arm, rear leg'], ['twoBJ', 'Other arm, ball joint'],
  ['rigBJ', 'Shock arm, ball joint'], ['pivF', 'Shock arm, front pivot'], ['pivR', 'Shock arm, rear pivot'], ['tie', 'Tie rod or toe link'],
];
// A linked trailing arm's members (engine/trailingArm solveLoads; lib/sims memberName), and every member of either layout
export const TRAILING_MEMBERS = [['pivot', 'Trailing arm, chassis joint'], ['link1', 'Lateral link 1'], ['link2', 'Lateral link 2']];
const ALL_MEMBERS = [...LOAD_MEMBERS, ...TRAILING_MEMBERS];
// Each member's peak load over every recorded sample of every test, per axle: { [key]: { peak (lb, the largest
// magnitude), test (the scenario it happens in) } } (lib/sims scenarioLoadRanges, Simulation's link load table).
function peakLoads(sims, geo, models, sim, ax) {
  const out = Object.fromEntries(ALL_MEMBERS.map(([k]) => [k, { peak: null, test: null }]));
  for (const { value: kind } of SCENARIOS) {
    const r = scenarioLoadRanges(kind, sims, geo, models, sim, ax);
    if (!r) continue;
    for (const [k] of ALL_MEMBERS) {
      const range = r.ranges[k]?.[0];
      if (!range) continue;
      const peak = Math.max(Math.abs(range[0]), Math.abs(range[1]));
      if (out[k].peak === null || peak > out[k].peak) out[k] = { peak, test: kind };
    }
  }
  return out;
}

// What a set of metric ids needs computed beyond the geometry, drop, corner and gear checks (always run: they are
// cheap and every check needs them): the static response (static shock force), every test (link loads, and the
// worst of every test: stroke used, tire load and their checks) and the event runs (100 / 150 ft, steepest grade).
// null = everything.
export const LIMIT_IDS = /^(strokemax|tiremin|bottomout|wheellift)/;
function needs(ids) {
  if (!ids) return { responses: undefined, runs: true, events: true, loads: true, limits: true };
  const has = (re) => ids.some((id) => re.test(id));
  const loads = has(/^load/), limits = has(LIMIT_IDS);
  return { loads, limits, runs: loads || limits, events: has(/^(t100|t150|steepest)$/), responses: loads || limits ? undefined : has(/^shockforce-/) ? ['static'] : [] };
}

// Everything the table shows for one profile (lib/profiles format), or { error } if a design doesn't assemble.
// sim: the suspension sims' test inputs (store `sim`). Numbers are null where a result doesn't exist.
// need: the metric ids (COMPARE_GROUPS rows) wanted, or null for all: the rest may be left out (null) to save time,
// e.g. an optimizer whose objective needs no event times skips the full-throttle runs. What is computed is the same.
// keepCar: also return the car as built (buildCar), for the frame's numbers (lib/frameCar frameMetrics), which need the
// frame solver and so come later, as `frame` (the Frame rows and checks are empty until then).
export function profileMetrics(profile, sim, { need = null, keepCar = false } = {}) {
  const want = needs(need);
  const car = buildCar(profile, sim, undefined, { runs: want.runs, responses: want.responses });
  if (car.error) return { error: car.error };
  const { veh, geo, models, sims } = car;
  const ok = !sims.error;
  const limits = ok && want.limits ? scenarioLimits(sims) : null;
  const axle = Object.fromEntries(AXES.map((ax) => {
    const g = geo[ax], M = models[ax], split = travelSplit(M);
    const env = limits && axleEnvelope(limits, ax);
    const shock = ok && sims.scenarios.static ? scenarioLoad('static', 0, sims, geo, models, sim, ax)?.L?.members.find((m) => m.key === 'shock') : null;
    // the optimizer's own measurements of the design (camber through travel, packaging), for the Geometry detail rows
    // a trailing arm: the ones that apply to it (lib/geometry trailingMetrics)
    const geoM = (M.arch === 'trailing-links' ? trailingMetrics(g, M, { ax, wb: veh.wb, cgh: veh.cgh }) : OPT.metrics(g, optContext(ax, veh, { ...SIM_DEF_BRAKE, ...sim }))) || {};
    return [ax, {
      geo: geoM,
      arch: M.arch,
      travel: wheelTravel(M), bump: split.bump, droop: split.droop,
      // the air spring at ride height, from the sims' axle model (engine/simcore axleModel)
      rate: ok ? sims.ax[ax].kw : null, freq: ok ? sims.ax[ax].freq : null,
      rc: rcOf(rideState(M))[1], track: 2 * M.sw0.s0.cp[1],
      clearance: bumpClearance(g, M.sw0.pts.at(-1)),
      clearancePoint: clearanceLabel(ax, g, bumpClearancePoint(g, M.sw0.pts.at(-1))),
      halfTrack: halfTrackSpan(M),
      shockForce: shock ? -shock.F : null, // lb, compression positive
      loads: ok && want.loads ? peakLoads(sims, geo, models, sim, ax) : null,
      width: checkWidth(g, M), sag: checkSag(g, M), limit: checkLimit(g, M), steer: checkSteer(g, M), toeSlope: checkToeSlope(ax, M),
      rearToesOut: ax === 'rear' && rearToesOut(M), rollCamber: ok ? checkRollCamber(sims, ax) : [null, 'warn'],
      drop: ok ? checkDrop(sims, ax) : [null, 'warn'], lift: ok ? checkLift(sims, ax) : [null, 'warn'],
      // the worst of every test (lib/sims axleEnvelope) and its checks: null / [null, null] when the tests weren't run
      env, bottom: checkBottom(env, g.shock.stroke), wheelLift: checkWheelLift(env),
      // the rules of thumb for a dirt car (lib/checks GUIDES): { id: [value, state] }, [null, null] where one doesn't apply
      guide: axleGuides(ax, geoM, ok ? sims.ax[ax].freq : null, veh),
      shockName: g.shockId in SHOCKS && g.shockId !== 'custom' ? SHOCKS[g.shockId].label.split(',')[0] : 'Custom',
      shockSize: `${g.shock.ext} × ${g.shock.stroke}`,
    }];
  }));
  const ra = rollAxis(rideState(models.front), rideState(models.rear), veh);
  const corner = ok && sims.corner.rows.length ? sims.corner.rows.at(-1) : null;

  const { c, curve } = driveOf(profile);
  const perf = performance(c, curve);
  const events = want.events ? driveEvents(c, curve, sims.suspension) : { t100: null, t150: null, steepest: null };
  const landing = ok ? landingCheck(c, perf.box, sims.drop, veh.driveAxle) : null;
  const gears = perf.box.gears, bending = Math.min(...gears.map((g) => g.safety));
  const landingMargin = landing ? Math.min(...landing.stages.map((s) => s.safety)) : null;

  return {
    veh, axle, limits, ...(keepCar ? { car } : {}),
    rollArm: ra ? ra.arm : null,
    dropG: ok ? sims.drop.nz.max : null,
    cornerG: corner ? corner.ay : null,
    cornerRoll: corner ? corner.phi : null,
    rollGrad: ok && sims.corner.rows.length ? sims.corner.rollGrad : null,
    rollGradCheck: judgeGuide('rollGrad', ok && sims.corner.rows.length ? sims.corner.rollGrad : null, veh),
    lltdF: corner ? corner.lltdF : null,
    liftG: ok ? (() => { const g = AXES.map((ax) => sims.corner.lift[ax]).filter((x) => x !== null); return g.length ? Math.min(...g) : null; })() : null,
    simError: ok ? null : sims.error,
    reduction: perf.box.ratio,
    top: perf.top,
    launch: c.cvt && perf.launch.valid ? perf.launch.force : null,
    t100: events.t100, t150: events.t150, steepest: events.steepest,
    ...axleMetrics(c, veh.driveAxle, { front: axle.front.track, rear: axle.rear.track }, sim.R, landing),
    landingMargin, bending,
    stageBending: gears.map((g) => g.safety), stageLanding: landing ? landing.stages.map((s) => s.safety) : null,
    bendingCheck: checkBending(bending), landingCheck: checkLanding(landingMargin),
    // packaging and weight: the largest gear, the shafts' span (collinear shafts, as Size gears assumes) and the
    // gears in steel, the driven ones with their rim, web and hub (engine/drivetrain gearMass)
    gearDia: Math.max(...gears.flatMap((g) => [g.outerP, g.outerG])),
    gearSpan: gears.reduce((s, g) => s + g.center, 0),
    gearMass: gearMass(gears),
  };
}

// The comparison table's rows, in groups. A row: { id, label, unit, dec, better, get(m) -> number | text | null,
// check?(m) -> [value, state], about, source }. better: 'higher' | 'lower' | null (no best: a choice, not a score).
// about: what the number is, in a sentence (for people and for agents reading /api/model); source: where it is
// calculated. Per-axle rows come in front / rear pairs.
// about: text, or (axle) => text when it differs by axle
const perAxle = (id, label, unit, dec, better, get, about, source) => AXES.map((ax) => ({ id: `${id}-${ax}`, label: `${label}, ${NAME[ax].toLowerCase()}`, unit, dec, better, get: (m) => get(m.axle[ax], m), about: typeof about === 'function' ? about(ax) : about, source }));
// num: the check's value is a number (an objective may aim at it); dec its precision
const checkRow = (id, label, rule, unit, show, about, dec) => AXES.map((ax) => ({ id: `${id}-${ax}`, label: `${label}, ${NAME[ax].toLowerCase()}`, unit, check: (m) => m.axle[ax][rule], show, about, source: `lib/checks check${rule[0].toUpperCase()}${rule.slice(1)}`, ...(dec !== undefined ? { num: true, dec } : {}) }));
const INPUT = 'an input (the profile)';
// where an extreme of every test happens, e.g. "Drop, 0.21 s"
const envAt = (e) => (e ? `${SCENARIOS.find((x) => x.value === e.test)?.label ?? e.test}, ${e.t.toFixed(2)} s` : null);

// The optimizer's measurements (engine/optcore metrics) worth comparing, per axle; each about text gives that axle's
// Optimize tab default so a reader knows what the team aims for. better: null where it is a design choice.
const GEO = [
  ['camB', 'Camber at full bump', null, 'Camber at full bump, wheels straight (negative = top in).'],
  ['camD', 'Camber at full droop', null, 'Camber at full droop, wheels straight.'],
  ['camGain', 'Camber gain at ride height', null, 'Camber change per inch of travel over ±1 in from ride height.'],
  ['rcMove', 'Roll center movement, ±2 in heave', 'lower', 'How far the roll center moves over ±2 in of heave.'],
  ['mr', 'Motion ratio at ride height', null, 'Shock length change per inch of wheel travel at ride height.'],
  ['mrProg', 'Motion ratio progression', null, 'Motion ratio at full bump over ride height (above 1 = rising rate).'],
  ['shockClear', 'Shock clearance to the upper arm', 'higher', 'Shortest distance from the shock centerline to the upper arm\'s legs through travel, for a shock on the lower arm (none otherwise); tube and shock radius not included.'],
  ['armGap', 'Smallest gap between the arms', 'higher', 'Closest the two arms come through travel.'],
  ['shockEye', 'Shock upper eye height', null, 'Height of the shock\'s frame mount above the ground.'],
  ['kpi', 'Kingpin inclination', null, 'Kingpin axis lean in front view.'],
  ['caster', 'Caster', null, 'Kingpin axis lean in side view.'],
  ['scrub', 'Scrub radius', null, 'Kingpin axis to contact patch at the ground, in front view.'],
  ['trail', 'Mechanical trail', null, 'Kingpin axis to contact patch at the ground, in side view (+ = the contact patch behind the axis).'],
  ['anti', (ax) => (ax === 'front' ? 'Anti-dive' : 'Anti-squat'), null, (ax) => (ax === 'front'
    ? 'Share of the braking load transfer the front linkage carries instead of the springs, from the wheel center\'s side-view path.'
    : 'Share of the acceleration load transfer the rear linkage carries instead of the springs, from the wheel center\'s side-view path (inboard drive).')],
  ['casterChange', 'Caster change, droop to bump', 'lower', 'How far caster changes from full droop to full bump.'],
  ['rcLat', 'Roll center shift in 2° roll', 'lower', 'How far the roll center moves sideways when the body rolls 2°.'],
  ['bjRim', 'Ball joint room inside the rim', 'higher', 'Smallest gap from either ball joint to the inside of the rim.'],
  ['pivotTilt', 'Trailing arm joint tilt', 'lower', 'For a trailing arm: the most its front joint tilts off a bolt running across the car through the travel. A rod end turns freely about its bolt, so this is what its misalignment rating must cover. None for an A-arm.', '°'],
  ['unused', 'Shock stroke left unused', 'lower', 'Stroke left in the shock where the linkage ends the travel first (0 when the shock ends it).'],
];
const GEO_DEF = Object.fromEntries(AXES.map((ax) => [ax, Object.fromEntries(initOpt(ax, null).targets.map((t) => [t.id, t]))]));
const defText = (t) => (!t ? '' : t.kind === 'min' ? ` Optimize tab default: at least ${t.goal}${t.unit && t.unit !== '°' ? ` ${t.unit}` : t.unit}.`
  : t.kind === 'max' ? ` Optimize tab default: at most ${t.goal}${t.unit && t.unit !== '°' ? ` ${t.unit}` : t.unit}.`
    : t.kind === 'minimize' ? ` Optimize tab default: as small as possible (within ${t.tol}).` : ` Optimize tab default goal: ${t.goal} ± ${t.tol}.`);
const byAxle = (x, ax) => (typeof x === 'function' ? x(ax) : x);
const GEO_ROWS = GEO.flatMap(([key, label, better, about, unit]) => AXES.filter((ax) => key !== 'pivotTilt' || ax === 'rear').map((ax) => {
  const t = GEO_DEF[ax][key];
  return { id: `geo-${key}-${ax}`, label: `${byAxle(label, ax)}, ${NAME[ax].toLowerCase()}`, unit: unit ?? (t ? t.unit : ''), dec: t ? t.dec : 1, better,
    get: (m) => { const v = m.axle[ax].geo[key]; return Number.isFinite(v) ? v : null; }, about: byAxle(about, ax) + defText(t), source: 'engine/optcore metrics' };
}));

// A rule of thumb's Checks row (lib/checks GUIDES), per axle or (ax undefined) for the car
const guideRow = (id, ax) => {
  const G = GUIDES[id];
  return {
    id: `${id.toLowerCase()}check${ax ? `-${ax}` : ''}`, label: ax ? `${G.label}, ${NAME[ax].toLowerCase()}` : G.label, unit: G.unit, num: true, dec: G.dec,
    check: (m) => (ax ? m.axle[ax].guide[id] : m.rollGradCheck), show: (v, f) => (v === null ? '–' : `${f(v, G.dec)}${unitAfter(G.unit)}`),
    about: `${G.why} A rule of thumb for a dirt car, not a rule requirement: ${guideText(id)}.`, source: `lib/checks GUIDES.${id} (${G.of || 'engine/optcore metrics'})`,
  };
};

export const COMPARE_GROUPS = [
  { title: 'Car', rows: [
    { id: 'weight', label: 'Weight with driver', unit: 'lb', dec: 0, better: 'lower', get: (m) => m.veh.weight, about: 'The whole car with the driver.', source: INPUT },
    { id: 'fpct', label: 'Front weight', unit: '%', dec: 1, better: null, get: (m) => m.veh.fpct, about: 'Share of the weight on the front axle.', source: INPUT },
    { id: 'cgh', label: 'CG height', unit: 'in', dec: 1, better: 'lower', get: (m) => m.veh.cgh, about: 'Center of gravity height above the ground.', source: INPUT },
    { id: 'wb', label: 'Wheelbase', unit: 'in', dec: 1, better: null, get: (m) => m.veh.wb, about: 'Front axle to rear axle.', source: INPUT },
    ...AXES.map((ax) => ({ id: `tire-${ax}`, label: `Tire, ${NAME[ax].toLowerCase()}`, get: (m) => `${m.veh.tires[ax].tireDia} × ${m.veh.tires[ax].tireW} in`, about: 'Tire diameter × width.', source: INPUT })),
    ...AXES.map((ax) => ({ id: `shock-${ax}`, label: `Shock, ${NAME[ax].toLowerCase()}`, get: (m) => `${m.axle[ax].shockSize} in`, about: 'Shock extended length × stroke.', source: INPUT })),
    ...perAxle('arch', 'Suspension', '', undefined, null, (a) => ARCHITECTURES[a.arch].label, 'The suspension\'s layout: a double A-arm, or (rear) a trailing arm with two lateral links. Rows that only apply to one layout show no value for the other.', INPUT),
    { id: 'drive', label: 'Driven axles', get: (m) => ({ rear: 'Rear', front: 'Front', all: 'All-wheel' })[m.veh.driveAxle], about: 'Which tires the drivetrain drives.', source: INPUT },
  ] },
  { title: 'Suspension', rows: [
    ...perAxle('travel', 'Wheel travel', 'in', 1, 'higher', (a) => a.travel, 'Wheel travel from full droop to full bump, wheels straight; the shock or the linkage ends it.', 'lib/geometry wheelTravel'),
    ...perAxle('bump', 'Bump travel', 'in', 1, 'higher', (a) => a.bump, 'Wheel travel from ride height up to full bump.', 'lib/geometry travelSplit'),
    ...perAxle('rc', 'Roll center at ride height', 'in', 1, null, (a) => a.rc, 'Roll center height above the ground at ride height, from each arm\'s front-view line cut at the contact patch\'s station.', 'lib/geometry rollCenter'),
    ...perAxle('track', 'Track at ride height', 'in', 1, null, (a) => a.track, 'Contact patch to contact patch across the axle at ride height.', 'lib/geometry rideFacts'),
    ...perAxle('clearance', 'Ground clearance at full bump', 'in', 1, 'higher', (a) => a.clearance, (ax) => `Lowest arm point (the four frame pivots, or a ball joint at full bump) above the ground under the tire at full bump (the ground risen by the bump travel); clearancept-${ax} says which point.${defText(GEO_DEF[ax].clearance)}`, 'lib/geometry bumpClearance'),
    ...perAxle('clearancept', 'Ground clearance set by', '', undefined, null, (a) => a.clearancePoint, 'The point that sets the ground clearance at full bump: move it (or what carries it) up to gain clearance.', 'lib/geometry bumpClearancePoint'),
    ...perAxle('halftrack', 'Half-track change', 'in', 2, 'lower', (a) => a.halfTrack, 'How far the contact patch moves sideways over the whole travel (tire scrub).', 'lib/geometry halfTrackSpan'),
    ...perAxle('rate', 'Wheel rate at ride height', 'lb/in', 0, null, (a) => a.rate, 'Spring force change per inch of wheel travel at ride height, per corner: the air spring set for the design sag, through the motion ratio.', 'engine/simcore axleModel'),
    ...perAxle('freq', 'Ride frequency', 'Hz', 2, null, (a) => a.freq, 'Natural frequency of the sprung corner on its wheel rate (tire left out).', 'engine/simcore axleModel'),
    ...perAxle('shockforce', 'Static shock force', 'lb', 0, null, (a) => a.shockForce, 'Shock force with the car standing at ride height, compression positive.', 'engine/loads via lib/sims scenarioLoad'),
    { id: 'rollarm', label: 'Roll moment arm', unit: 'in', dec: 1, better: 'lower', get: (m) => m.rollArm, about: 'CG height above the roll axis at the CG\'s station: the lever that rolls the body in a turn.', source: 'lib/geometry rollAxis' },
  ] },
  { title: 'Geometry detail', rows: GEO_ROWS },
  { title: 'Simulations', rows: [
    { id: 'dropg', label: 'Drop, peak chassis load', unit: 'g', dec: 2, better: 'lower', get: (m) => m.dropG, about: 'Peak vertical chassis acceleration landing flat from the test drop height (pitch-plane half car, RK4).', source: 'engine/simcore drop' },
    ...perAxle('dropstroke', 'Drop, stroke used', '%', 0, 'lower', (a) => a.drop[0], 'Most shock stroke used in the drop; over 100% means the shock bottoms out.', 'lib/checks checkDrop'),
    { id: 'rollgrad', label: 'Corner, roll gradient', unit: '°/g', dec: 2, better: 'lower', get: (m) => m.rollGrad, about: 'Body roll per g of lateral acceleration, at 0.5 g in the test turn: the roll stiffness of the springs and roll centers together.', source: 'engine/simcore corner' },
    { id: 'lltd', label: 'Corner, front share of load transfer', unit: '%', dec: 0, better: null, get: (m) => m.lltdF, about: 'Share of the lateral load transfer carried by the front axle at the end speed: above the front weight share pushes the car toward understeer.', source: 'engine/simcore corner' },
    { id: 'roll', label: 'Corner, body roll at end speed', unit: '°', dec: 1, better: 'lower', get: (m) => m.cornerRoll, about: 'Body roll in the steady turn at the test speed and radius (quasi-static).', source: 'engine/simcore corner' },
    ...perAxle('strokemax', 'Most stroke used, every test', '%', 0, 'lower', (a) => a.env?.stroke.value ?? null, `The most shock stroke either wheel uses in any test (static, bump, roll, drop, corner, brake, acceleration, hill climb); over 100% the shock bottoms out. strokemaxtest says which test.`, 'lib/sims scenarioLimits'),
    ...perAxle('strokemaxtest', 'Most stroke used in', '', undefined, null, (a) => envAt(a.env?.stroke), 'The test, and the moment in it, where the most stroke is used.', 'lib/sims scenarioLimits'),
    ...perAxle('tiremin', 'Least tire load, not the drop', 'lb', 0, 'higher', (a) => a.env?.tire?.value ?? null, `The lightest either tire gets in any test but the drop (its wheels start in the air): 0 lb means the wheel leaves the ground. tiremintest says which test.`, 'lib/sims scenarioLimits'),
    ...perAxle('tiremintest', 'Least tire load in', '', undefined, null, (a) => envAt(a.env?.tire), 'The test, and the moment in it, where the tire load is least.', 'lib/sims scenarioLimits'),
    { id: 'lift', label: 'Corner, inside wheel lifts at', unit: 'g', dec: 2, better: 'higher', get: (m) => m.liftG, none: 'No lift', about: 'Lateral g at which the first inside wheel unloads to 0 lb, up to the test speed; none if neither lifts.', source: 'engine/simcore corner' },
  ] },
  { title: 'Drivetrain', rows: [
    { id: 'reduction', label: 'Gear reduction', unit: ':1', dec: 2, better: null, get: (m) => m.reduction, about: 'Gearbox reduction, all stages, CVT not included.', source: 'engine/drivetrain gearbox' },
    { id: 'top', label: 'Top speed', unit: 'mph', dec: 1, better: 'higher', get: (m) => m.top, about: 'Highest speed on level ground where the drive force still meets the road load.', source: 'engine/drivetrain performance' },
    { id: 'launch', label: 'Launch tire force', unit: 'N', dec: 0, better: 'higher', get: (m) => m.launch, about: 'Tire force pulling away from rest (CVT in its lowest ratio), up to the grip limit.', source: 'engine/drivetrain operatingPoint' },
    { id: 't100', label: 'Time to 100 ft', unit: 's', dec: 2, better: 'lower', get: (m) => m.t100, about: 'Full throttle from rest on level ground, with rotating inertia, load transfer and the grip limit.', source: 'engine/drivetrain acceleration' },
    { id: 't150', label: 'Time to 150 ft', unit: 's', dec: 2, better: 'lower', get: (m) => m.t150, about: 'As the 100 ft time, to 150 ft.', source: 'engine/drivetrain acceleration' },
    { id: 'steepest', label: 'Steepest grade from rest', unit: '%', dec: 0, better: 'higher', get: (m) => m.steepest?.grade ?? null, about: 'Steepest grade the car pulls away on from rest (engine or grip limited).', source: 'engine/drivetrain steepestGrade' },
    { id: 'scrub', label: 'Driven axle scrub in the turn', unit: '%', dec: 1, better: 'lower', get: (m) => m.scrub, about: 'Track divided by turn radius, as a percentage, for a solid or locked axle. Open is zero. All-wheel drive shows the larger value. Geometry only. The model adds no tire drag or yaw moment from scrub.', source: 'engine/drivetrain axleScrub' },
    { id: 'axlemass', label: "Differential's added mass", unit: 'kg', dec: 1, better: 'lower', get: (m) => m.axleMass, about: 'One CAD design with 16 and 10 tooth bevel gears inside a 48 tooth gear, its case, lock and servo, compared with the same gearbox with a solid shaft. Add this mass to the vehicle weight yourself. All-wheel drive counts a unit on each axle.', source: 'engine/drivetrain axleMass' },
    { id: 'bending', label: 'Gear bending margin', unit: '×', dec: 2, better: 'higher', get: (m) => m.bending, about: 'Smallest Lewis bending margin of any gear (allowable / factored stress) at peak engine torque in the lowest ratio.', source: 'engine/drivetrain gearbox' },
    { id: 'gearsize', label: 'Largest gear, outside diameter', unit: 'mm', dec: 0, better: 'lower', get: (m) => m.gearDia, about: 'The biggest outside diameter of any gear: packaging (Size gears defaults to a 250 mm limit).', source: 'engine/drivetrain gearbox' },
    { id: 'gearspan', label: 'Shaft span', unit: 'mm', dec: 0, better: 'lower', get: (m) => m.gearSpan, about: 'Input to output shaft, the sum of the stages\' center distances with the shafts in line (Size gears defaults to a 350 mm limit).', source: 'engine/drivetrain gearbox' },
    { id: 'gearmass', label: 'Gear mass', unit: 'kg', dec: 1, better: 'lower', get: (m) => m.gearMass, about: 'All the gears in steel: pinions solid, driven gears with a full-width rim and hub and a thin web with seven windows (one no wider than its web is solid). The body is sized from a stress study of the default gears, and its strength is not checked for other designs. Shafts, bearings and case not included.', source: 'engine/drivetrain gearMass' },
    ...[1, 2].map((n) => ({ id: `bending-${n}`, label: `Gear bending margin, stage ${n}`, unit: '×', dec: 2, better: 'higher', get: (m) => m.stageBending[n - 1] ?? null, about: `Stage ${n}'s bending margin at the engine's peak torque (the weaker of its pinion and gear); none with fewer stages.`, source: 'engine/drivetrain gearbox' })),
    ...[1, 2].map((n) => ({ id: `landing-${n}`, label: `Landing shock margin, stage ${n}`, unit: '×', dec: 2, better: 'higher', get: (m) => m.stageLanding?.[n - 1] ?? null, about: `Stage ${n}'s margin under the drop's landing shock.`, source: 'lib/driveSims landingCheck' })),
    { id: 'landing', label: 'Landing shock margin', unit: '×', dec: 2, better: 'higher', get: (m) => m.landingMargin, about: 'Smallest gear margin when the drop\'s peak tire load back-drives the gears at the grip limit.', source: 'lib/driveSims landingCheck' },
  ] },
  { title: 'Link loads', rows: [
    ...LOAD_MEMBERS.flatMap(([key, label]) => perAxle(`load-${key}`, `Peak load, ${label.toLowerCase()}`, 'lb', 0, 'lower', (a) => a.loads?.[key].peak ?? null,
      `The largest force in this member over every recorded moment of every test (static, bump, roll, drop, corner, brake, acceleration, hill climb), as a magnitude: ${key === 'shock' || key === 'tie' || key.startsWith('leg') ? 'tension or compression along the member' : 'the joint force'}. The shock arm carries the shock; the other arm is a pair of two-force legs.`,
      'engine/loads via lib/sims scenarioLoadRanges')),
    // a linked trailing arm's own members (lib/sims memberName), rear only: an A-arm car has none
    ...TRAILING_MEMBERS.map(([key, label]) => ({ id: `load-${key}-rear`, label: `Peak load, ${label.toLowerCase()}, rear`, unit: 'lb', dec: 0, better: 'lower',
      get: (m) => m.axle.rear.loads?.[key]?.peak ?? null, about: 'For a trailing-arm rear: the largest force in this member over every recorded moment of every test, a magnitude (the chassis joint\'s whole force; a link along its length). None for an A-arm.',
      source: 'engine/trailingArm solveLoads via lib/sims scenarioLoadRanges' })),
    ...perAxle('loadtest', 'Largest link load set by', '', undefined, null, (a) => {
      if (!a.loads) return null;
      const [k, v] = Object.entries(a.loads).filter(([, x]) => x.peak !== null).sort((x, y) => y[1].peak - x[1].peak)[0] || [];
      return k ? `${ALL_MEMBERS.find(([m]) => m === k)[1]}, ${SCENARIOS.find((x) => x.value === v.test)?.label.toLowerCase() ?? v.test}` : null;
    }, 'The member with the largest peak load and the test it happens in.', 'engine/loads via lib/sims scenarioLoadRanges'),
  ] },
  // the frame (lib/frameCar frameMetrics): m.frame, set once the frame solver has answered; frame: true marks the rows
  // that wait for it
  { title: 'Frame', rows: [
    { id: 'frameweight', frame: true, label: 'Frame tube weight', unit: 'lb', dec: 1, better: 'lower', get: (m) => m.frame?.weight ?? null, about: 'The frame\'s tubes alone (no welds, tabs or brackets): each tube\'s length × wall area × density. Not added to vehicle.weight.', source: 'lib/frame placeFrame' },
    { id: 'frametubes', frame: true, label: 'Frame tubes', unit: '', dec: 0, better: null, get: (m) => m.frame?.tubes ?? null, about: 'How many tubes the frame has (primary and secondary).', source: INPUT },
    { id: 'framestiff', frame: true, label: 'Frame torsional stiffness', unit: 'lb·ft/°', dec: 0, better: 'higher', get: (m) => m.frame?.stiffness ?? null, about: 'Torque per degree of twist: the rear pivots and shock tops held, the front ones pushed up on one side and down on the other (the frame solver, OpenSees).', source: 'lib/frame twistRequest, readTwist' },
    { id: 'framemargin', frame: true, label: 'Frame least margin to yield', unit: '×', dec: 2, better: 'higher', get: (m) => m.frame?.margin ?? null, about: 'Yield stress over the peak von Mises stress in the most stressed tube\'s wall, over every recorded moment of every test (the link loads at the frame\'s pickups, held by the sprung mass\'s inertia). framewhere says which tube and test.', source: 'lib/frame testStress, frameSummary' },
    { id: 'framewhere', frame: true, label: 'Frame least margin at', get: (m) => m.frame?.where ?? null, about: 'The tube with the least margin to yield (its group and id) and the test it happens in.', source: 'lib/frame frameSummary' },
    { id: 'framefree', frame: true, label: 'Loads off the frame', get: (m) => (m.frame?.free ? (m.frame.free.length ? m.frame.free.map(freeLabel).join(', ') : 'None') : null), about: 'Loaded suspension points with no frame node, free in space, so their loads aren\'t applied to the frame (e.g. tie rod inner ends on a rack).', source: 'lib/frame testStress' },
  ] },
  { title: 'Checks', rows: [
    ...checkRow('width', 'Width', 'width', 'in', (v, f) => `${f(v, 1)} in`, `Overall width at ride height; fails over ${WIDTH_MAX} in (Baja SAE rule).`, 1),
    ...checkRow('sag', 'Sag', 'sag', '%', (v, f) => `${f(v, 0)}%`, 'Shock stroke used at ride height; passes from 18% to 45%, fails outside the stroke.', 0),
    ...checkRow('limit', 'Travel limited by', 'limit', '', (v) => v, 'What ends the travel: the shock (pass) or the linkage before the shock (warn).'),
    ...checkRow('steer', 'Bump steer', 'steer', '°', (v, f) => `${f(v, 2)}°`, `Toe swing from droop to bump; passes under ${STEER_OK}°, fails from ${STEER_FAIL}°.`, 2),
    // shown with the rear's toe direction when it toes out going into bump (the check's warning)
    ...AXES.map((ax) => ({ id: `toeslope-${ax}`, label: `Toe near ride height, ${NAME[ax].toLowerCase()}`, unit: '°/in', num: true, dec: 2,
      check: (m) => m.axle[ax].toeSlope, show: (v, f, m) => (v === null ? '–' : `${f(v, 2)}°/in${m?.axle[ax].rearToesOut ? ', toes out in bump' : ''}`),
      about: `The steepest toe change per inch of wheel travel within ${TOE_SPAN} in of ride height, where the car spends most of its time; passes under ${TOE_SLOPE_OK}°/in, fails from ${TOE_SLOPE_FAIL}°/in.${ax === 'rear' ? ` The rear also warns if it toes out going into bump faster than ${REAR_TOE_OUT}°/in (the outside rear wheel steers out of the turn: roll oversteer, and a twitch on landings).` : ''} A rule of thumb for a dirt car, not a rule requirement.`,
      source: 'lib/checks checkToeSlope (lib/geometry toeNearRide)' })),
    ...checkRow('rollcamber', 'Camber in the corner', 'rollCamber', '°', (v, f) => (v === null ? '–' : `${f(v, 1)}°`), `The outside tire's camber to the ground in the corner test at its end speed (negative = top in, toward the turn), from the cornering sim: the body's roll and the camber at the outside wheel's travel; passes from ${ROLL_CAMBER_OK[0]}° to +${ROLL_CAMBER_OK[1]}°, warns out to ${ROLL_CAMBER_WARN[0]}° and +${ROLL_CAMBER_WARN[1]}°, fails beyond. Positive runs the tread onto its outside shoulder. A rule of thumb for knobby tires on dirt, not a rule requirement.`, 1),
    ...checkRow('droplimit', 'Drop bottom-out', 'drop', '%', (v, f) => (v === null ? '–' : `${f(Math.min(v, 999), 0)}%`), `Peak stroke used in the drop; warns over ${DROP_WARN}%, fails if the shock bottoms out.`, 0),
    ...checkRow('bottomout', 'Bottom-out, every test', 'bottom', '%', (v, f) => (v === null ? '–' : `${f(Math.min(v, 999), 0)}%`), `Most stroke used in any test; warns over ${DROP_WARN}%, fails if the shock bottoms out.`, 0),
    ...checkRow('wheellift', 'Wheel lift, not the drop', 'wheelLift', 'lb', (v, f) => (v === null ? '–' : v <= 0 ? 'Wheel lifts' : `${f(v, 0)} lb`), 'Least tire load in any test but the drop; warns if a wheel leaves the ground (the test turn\'s inside wheel also fails Cornering).', 0),
    ...checkRow('liftcheck', 'Cornering', 'lift', '', (v) => (v === null ? '–' : v ? 'Wheel lifts' : 'No lift'), 'Fails if this axle\'s inside wheel lifts in the test turn.'),
    // the rules of thumb for a dirt car (lib/checks GUIDES): each a number an objective may aim at
    ...GUIDE_AXLE.flatMap((id) => AXES.filter((ax) => guideOn(id, ax)).map((ax) => guideRow(id, ax))),
    guideRow('rollGrad'),
    { id: 'gearcheck', label: 'Gear bending', unit: '×', check: (m) => m.bendingCheck, show: (v, f) => `${f(v, 2)}×`, about: `Smallest gear bending margin at the engine's peak torque; fails under ${BENDING_MIN}×.`, source: 'lib/checks checkBending' },
    { id: 'framecheck', frame: true, label: 'Frame yield', unit: '×', check: (m) => m.frame?.check ?? [null, null], show: (v, f) => (v === null ? '–' : `${f(v, 2)}×`), about: `The frame's least margin to yield in any test; fails under 1× (a tube yields), warns under ${FRAME_WARN}×.`, source: 'lib/checks checkFrame', num: true, dec: 2 },
    { id: 'rulescheck', frame: true, label: 'Roll cage rules', unit: '', check: (m) => (m.frame?.rules ? [m.frame.rules.failing, m.frame.rules.state] : [null, null]), show: (v) => (v === null ? '–' : v ? `${v} not met` : 'All met'), about: `The ${RULEBOOK.title} (${RULEBOOK.revision}) roll cage rules of Article B.3 that can be checked on the frame, measured from the car's own seat if it carries one, else the seat as drawn (for agents, the default seat): fails if a rule is broken, warns if one can't be checked (a named point or member isn't marked). The value is how many aren't met.`, source: 'lib/frameRules frameRules', num: true, dec: 0 },
    { id: 'diffcheck', label: 'Differential landing torque', unit: '×', check: (m) => m.diffCheck, show: (v, f) => (v === null ? '–' : `${f(v, 2)}×`), about: 'Test torque divided by landing torque on the output shaft. The CAD design, in a 48 tooth gear, was stress tested at 2,400 N·m, about a 4 ft drop on the default car. Its weakest part, a housing, reached a factor of 1.3 on yield in a linear static test. The test excluded the bolts, bearings, locking collar and the fitted case. Higher torque is outside what was tested and gives a warning below 1×.', source: 'lib/checks checkDiff', num: true, dec: 2 },
    { id: 'landingcheck', label: 'Gear landing shock', unit: '×', check: (m) => m.landingCheck, show: (v, f) => (v === null ? '–' : `${f(v, 2)}×`), about: `Smallest gear margin under the drop's landing shock; warns under ${BENDING_MIN}×.`, source: 'lib/checks checkLanding' },
  ] },
];

// Every per-axle check of profileMetrics (bottom and wheelLift only when the tests were run: null states don't count)
const AXLE_CHECKS = ['width', 'sag', 'limit', 'steer', 'toeSlope', 'rollCamber', 'drop', 'lift', 'bottom', 'wheelLift'];
// The worst check of each part of the car: { front, rear, drivetrain }, so a question about one isn't hidden by another.
// frame: once the frame has been judged (m.frame), its yield and rules checks.
const frameStates = (m) => (m.frame ? [m.frame.check?.[1], m.frame.rules?.state] : []);
// every state of one axle: its checks, its rules of thumb and the car's roll gradient (the suspension's as a whole)
const axleStates = (m, ax) => [...AXLE_CHECKS.map((k) => m.axle[ax][k][1]), ...GUIDE_AXLE.map((k) => m.axle[ax].guide[k][1]), m.rollGradCheck[1]];
export const statusBy = (m) => ({
  ...Object.fromEntries(AXES.map((ax) => [ax, worst(...axleStates(m, ax))])),
  drivetrain: worst(m.bendingCheck[1], m.landingCheck[1], m.diffCheck[1]),
  ...(m.frame ? { frame: worst(...frameStates(m)) } : {}),
});
// The Differential landing torque row is for cars with a locking unit: it stays hidden while every car shown has a solid axle.
export const rowShown = (row, ms) => row.id !== 'diffcheck' || ms.some((m) => m && !m.error && m.axleMass);
// The worst check state of one profile (suspension, gear and, once judged, frame checks), for its column header.
export const overallState = (m) => worst(...AXES.flatMap((ax) => axleStates(m, ax)), m.bendingCheck[1], m.landingCheck[1], m.diffCheck[1], ...frameStates(m));

// Every check of one car by state, for agents: { crit: [id], warn: [id], unchecked: [{ id, why }] }. A check this run
// couldn't make is unchecked, with why (the tests a request's metrics left out, the frame, a failed simulation), so
// a car isn't taken as clean when part of it was never judged.
const CHECK_ROWS = () => COMPARE_GROUPS.find((g) => g.title === 'Checks').rows;
export function checkList(m) {
  const out = { crit: [], warn: [], unchecked: [] };
  for (const r of CHECK_ROWS()) {
    const [v, state] = r.check(m);
    if (r.id === 'diffcheck' && v === null && !m.axleMass) continue;
    const why = uncheckedWhy(r, m, v, state);
    if (why) out.unchecked.push({ id: r.id, why });
    else if (state === 'crit' || state === 'warn') out[state].push(r.id);
  }
  return out;
}
function uncheckedWhy(r, m, v, state) {
  if (r.frame) {
    if (r.id === 'rulescheck' && m.frame?.rules) return null;
    if (!m.frame) return 'the frame isn\'t solved in this run: evaluate_car or compare_cars with metrics left out (or naming a frame metric) solve it';
    return m.frame.solved ? null : `the frame isn't solved: ${m.frame.error || 'no answer from the frame solver'}`;
  }
  if (/^(bottomout|wheellift)-/.test(r.id) && !m.limits) return m.simError ? `the simulations failed: ${m.simError}` : 'this run left out the tests it needs: leave metrics out, or name bottomout-<axle> or wheellift-<axle>';
  if (state === null || state === undefined || v === null) return m.simError ? `the simulations failed: ${m.simError}` : 'no value for this car';
  return null;
}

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

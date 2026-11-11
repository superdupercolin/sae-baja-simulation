// Drop, cornering and response sims, the link loads at a moment of a scenario, and 3D playback frames, built on the
// Sim, response, Loads and Kin engines.
import K from '../engine/kin.js';
import Sim from '../engine/simcore.js';
import LoadsEngine from '../engine/loads.js';
import { solveLoads as trailingLoads } from '../engine/trailingArm.js';
import { solveModelTravel } from './suspensionModel.js';
import { AXES, GFT, MPH, SIM_DEF } from './constants.js';
import { brakeLevel } from '../engine/response.js';
import { runDriveSims, DRIVE_SIM_DEF, landingCheck, powertrainTraces } from './driveSims.js';
import { gearbox } from '../engine/drivetrain.js';
import { pack, scenarioResults } from './scenarioResults.js';
import { lerpArr, mirrorState, rollCenter, stateAtTravel } from './geometry.js';

const LOADS = LoadsEngine.create(K);
export const G_IN = Sim.G;

export const latG = (mph, R) => Math.pow(mph * MPH, 2) / (GFT * R);
export const mphAt = (g, R) => Math.sqrt(Math.max(0, g) * GFT * R) / MPH;

export const cornerWeight = (ax, veh) => (ax === 'front' ? veh.weight * veh.fpct / 100 : veh.weight * (1 - veh.fpct / 100)) / 2;

// One axle's spring and damper model (engine/simcore axleModel) for design g with kinematic model M on vehicle veh;
// null if the unsprung weight leaves no sprung weight on the corner.
export function axleModelOf(ax, g, M, veh) {
  if (M.arch === 'trailing-links' && M.sw0.pts.some((p) => !Number.isFinite(p.mr) || p.mr <= 1e-6)) throw new Error('The trailing-arm spring model requires positive shock compression throughout bump travel.');
  const tab = M.sw0.pts.filter((p) => isFinite(p.mr)).map((p) => ({ s: p.travel, L: p.shockLen, mr: p.mr, camber: p.camber, toe: p.toe }));
  const wu = ax === 'front' ? veh.wuF : veh.wuR;
  const Wc = cornerWeight(ax, veh);
  if (Wc - wu <= 1) return null;
  return Sim.axleModel({ tab, ext: g.shock.ext, stroke: g.shock.stroke, sprungCorner: Wc - wu, prog: g.prog, zetaC: g.zetaC, zetaR: g.zetaR });
}

function axleModels(geo, models, veh) {
  const out = {};
  for (const ax of AXES) {
    out[ax] = axleModelOf(ax, geo[ax], models[ax], veh);
    if (!out[ax]) return null;
  }
  return out;
}

// Wheel rate through the travel, wheels straight: [[wheel travel (in), rate (lb/in)]], the slope of the corner's
// spring force at the wheel (axle model A's wheelSpring: the air spring through the motion ratio): at each point of
// the sweep, the slope of the parabola through it and its neighbors (the first and last three at the ends). Damping
// and the tire are left out. At ride height it is A.kw.
export function wheelRateSeries(A) {
  const s = A.o.tab.map((r) => r.s), F = s.map((x) => A.wheelSpring(x)), n = s.length;
  if (n < 3) return [];
  return s.map((x, i) => {
    const j = Math.min(Math.max(i, 1), n - 2), [x0, x1, x2] = [s[j - 1], s[j], s[j + 1]];
    const k = F[j - 1] * (2 * x - x1 - x2) / ((x0 - x1) * (x0 - x2))
      + F[j] * (2 * x - x0 - x2) / ((x1 - x0) * (x1 - x2))
      + F[j + 1] * (2 * x - x0 - x1) / ((x2 - x0) * (x2 - x1));
    return [x, k];
  });
}

// Runs every sim once for the designs, the vehicle (store `veh`) and the scenario test inputs (store `sim`).
// Returns { ax, drop, corner, scenarios, Wu } or { error }; Wu is the unsprung weight per corner the sims used. With
// drivetrain inputs also runs (the full-throttle runs), powertrain (every test's powertrain plots) and landing.
// responses: the response tests to run (lib/scenarioResults RESPONSE_KINDS, all by default); without drive the
// full-throttle runs and powertrain plots are left out.
export function runSims(geo, models, veh, sp, drive, { responses } = {}) {
  let ax;
  try { ax = axleModels(geo, models, veh); } catch (e) { return { error: e.message }; }
  if (!ax) return { error: 'Unsprung weight is more than the corner load. Check the weights.' };
  const vv = { W: veh.weight, fpct: veh.fpct, wb: veh.wb, cgh: veh.cgh };
  const Wu = { front: veh.wuF, rear: veh.wuR };
  const drop = Sim.drop(vv, ax, { H: sp.H * 12, pitch0: sp.pitch0, kt: veh.kt, Wu, T: 1.2 });

  const rcAtSim = (axn, so, si) => {
    const M = models[axn];
    const L = solveModelTravel(M, so, { clamp: true }), Rr = solveModelTravel(M, si, { clamp: true });
    const R = mirrorState(Rr), r = rollCenter(L, R);
    if (!r?.rc || !r.rc.every(Number.isFinite)) throw new Error(`The ${axn} roll center is undefined at this wheel travel.`);
    return r.rc[1] - (L.cp[2] + R.cp[2]) / 2;
  };
  const track = { front: 2 * models.front.sw0.s0.cp[1], rear: 2 * models.rear.sw0.s0.cp[1] };
  const speeds = Array.from({ length: 41 }, (_, i) => sp.V * i / 40);
  let corner;
  try { corner = Sim.corner(vv, ax, { ays: speeds.map((x) => latG(x, sp.R)), Wu, track, tireR: (geo.front.tireDia + geo.rear.tireDia) / 4 }, rcAtSim); }
  catch (e) { return { error: e.message }; }
  corner.rows.forEach((row, i) => { row.v = speeds[i]; });

  const res = { ax, drop, corner, Wu };
  res.scenarios = scenarioResults(vv, ax, { ...SIM_DEF, ...sp, kt: veh.kt, Wu, track }, drop, corner, responses);
  res.suspension = { v: vv, ax, p: { ...SIM_DEF, ...sp, kt: veh.kt, Wu, track }, driveAxle: veh.driveAxle };
  if (drive) {
    res.runs = runDriveSims(drive.c, drive.curve, drive.inputs || DRIVE_SIM_DEF, res.suspension);
    for (const [kind, run] of Object.entries(res.runs)) {
      if (run.suspension) res.scenarios[kind] = pack(run.suspension, ax);
    }
    const box = gearbox(drive.c, drive.curve);
    // every test's powertrain (lib/driveSims powertrainTraces), with the full-throttle runs for theirs
    res.powertrain = { ...powertrainTraces(drive.c, drive.curve, box, res.scenarios, res.suspension.p, { corner, driveAxle: veh.driveAxle }), ...res.runs };
    res.landing = landingCheck(drive.c, box, drop, veh.driveAxle);
  }
  return res;
}

export function memberName(ax, key, L) {
  if (L.arch === 'trailing-links') return { shock: 'Shock', pivot: 'Trailing arm, chassis joint', link1: 'Lateral link 1', link2: 'Lateral link 2' }[key];
  return {
    shock: 'Shock', legF: `${L.twoName} arm, front leg`, legR: `${L.twoName} arm, rear leg`, twoBJ: `${L.twoName} ball joint`, rigBJ: `${L.rigName} ball joint`,
    pivF: `${L.rigName} arm, front pivot`, pivR: `${L.rigName} arm, rear pivot`, tie: ax === 'front' ? 'Tie rod' : 'Toe link',
  }[key];
}

// ---------- playback in the whole-car view ----------

// Every scenario uses seconds and the same recorded response channels.
export function playbackRange(kind, sims) {
  const r = sims?.scenarios?.[kind];
  return r?.t.length ? [r.t[0], r.t.at(-1)] : null;
}

export function playbackFrame(kind, t, sims, geo, models, veh, sp) {
  const r = sims?.scenarios?.[kind];
  if (!r?.t.length) return null;
  const at = values => lerpArr(r.t, values, t);
  const travel = k => at(r.wheelTravel[k]);
  const pitch = at(r.pitch), roll = at(r.roll), z = at(r.z);
  const pivot = kind === 'corner' ? at(r.pivot) : veh.cgh;
  // the body pitches about the sprung CG (measured ahead of the rear axle), as in the engines
  const xcg = Sim.sprung({ W: veh.weight, fpct: veh.fpct, wb: veh.wb }, { front: veh.wuF, rear: veh.wuR }).b;
  const cp = Math.cos(pitch), snp = Math.sin(pitch), cr = Math.cos(roll), snr = Math.sin(roll);
  const xform = p => {
    const dx = p[0] - xcg, dz = p[2] - pivot;
    const zz = dx * snp + dz * cp;
    return [xcg + dx * cp - dz * snp, p[1] * cr - zz * snr, pivot + p[1] * snr + zz * cr + z];
  };
  return {
    cur: { front: stateAtTravel(models.front, travel('fl'), travel('fr')), rear: stateAtTravel(models.rear, travel('rl'), travel('rr')) },
    xform, zExtra: kind === 'drop' ? sp.H * 12 + 2 : 0,
  };
}

// Instantaneous left-corner force diagram, using the same response as the plots.
export function scenarioLoad(kind, t, sims, geo, models, sp, axle) {
  return loadSampler(kind, sims, geo, models, sp, axle)(t);
}

// Prepare time channels once when sampling a complete run, rather than rebuilding them at every time step.
function loadSampler(kind, sims, geo, models, sp, axle) {
  const r = sims?.scenarios?.[kind];
  if (!r) return () => null;
  const k = axle === 'front' ? 'fl' : 'rl';
  const rows = sims.corner?.rows;
  const lateral = kind === 'corner' && rows?.length ? rows.map(w => w.ay) : null;
  const run = sims.runs?.[kind];
  const driven = sims.suspension?.driveAxle;
  const takesDrive = driven === 'all' || driven === axle;
  const times = run && takesDrive ? run.rows.map(r => r.time) : null;
  const forces = times ? run.rows.map(r => r.force) : null;
  const drivenLoad = driven === 'all' ? ['fl','fr','rl','rr'] : axle === 'front' ? ['fl','fr'] : ['rl','rr'];
  return t => {
    const at = values => lerpArr(r.t, values, t);
    const fz = at(r.tireLoad[k]);
    const brake = kind === 'brake' ? brakeLevel(sp, t) : 0;
    const ay = lateral ? lerpArr(r.t, lateral, t) : 0;
    const total = times ? lerpArr(times, forces, t) / 4.4482216152605 : 0;
    const normal = drivenLoad.reduce((sum, k) => sum + at(r.tireLoad[k]), 0);
    const F = [normal > 0 && total ? total * fz / normal : -fz * brake, -fz * ay, fz];
    const M = models[axle], s = solveModelTravel(M, at(r.wheelTravel[k]), { clamp: true });
    const Wu = sims.Wu[axle];
    if (M.arch === 'trailing-links') {
      // Explicit prototype convention: chassis-mounted differential / plunging shafts, outboard brakes.
      // Drive force acts at the hub; lateral/vertical and outboard braking forces at the contact patch.
      const driving = !!(normal > 0 && total);
      const forces = [{ at: s.cp, force: [driving ? 0 : F[0], F[1], F[2]] }, { at: s.wc, force: [driving ? F[0] : 0, 0, -Wu] }];
      const load = trailingLoads(M.S, s.travel, { forces });
      if (!load.ok) return { F, s, Wu, L: null, error: load.message };
      const to = { pivot: s.pivot, link1: s.link1I, link2: s.link2I, shock: s.shkU };
      const members = load.members.map((m) => ({ ...m, from: m.at, to: to[m.key], at: to[m.key], vec: K.mul(m.vec, -1) }));
      return { F, s, Wu, L: { arch: M.arch, members, shock: load.shockCompression } };
    }
    return { F, s, Wu, L: s ? LOADS.linkLoads(s, geo[axle], F, Wu) : null };
  };
}

// Signed extrema at every recorded sample of the selected test, independent of the playback clock.
// Joint/tire F is a magnitude; axial member F retains tension/compression, just like scenarioLoad.
export function scenarioLoadRanges(kind, sims, geo, models, sp, axle) {
  const times = sims?.scenarios?.[kind]?.t;
  if (!times?.length) return null;
  const sample = loadSampler(kind, sims, geo, models, sp, axle);
  const ranges = {};
  let solved = 0;
  const add = (key, values) => {
    if (!values.every(Number.isFinite)) return;
    if (!ranges[key]) ranges[key] = values.map(value => [value, value]);
    else values.forEach((value, i) => {
      ranges[key][i][0] = Math.min(ranges[key][i][0], value);
      ranges[key][i][1] = Math.max(ranges[key][i][1], value);
    });
  };
  for (const t of times) {
    const c = sample(t);
    add('tire', [Math.hypot(...c.F), ...c.F]);
    if (!c.L) continue;
    solved++;
    for (const m of c.L.members) add(m.key, [m.F, ...m.vec]);
  }
  return { ranges, samples: times.length, solved };
}

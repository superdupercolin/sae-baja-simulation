// Drop, cornering and response sims, the link loads at a moment of a scenario, and 3D playback frames, built on the
// Sim, response, Loads and Kin engines.
import K from '../engine/kin.js';
import Sim from '../engine/simcore.js';
import LoadsEngine from '../engine/loads.js';
import { AXES, GFT, MPH, SIM_DEF } from './constants.js';
import { brakeLevel } from '../engine/response.js';
import { scenarioResults } from './scenarioResults.js';
import { fmt } from './format.js';
import { lerpArr, mirrorState, rollCenter, stateAtTravel, thetaAt } from './geometry.js';

const LOADS = LoadsEngine.create(K);
export const G_IN = Sim.G;

export const latG = (mph, R) => Math.pow(mph * MPH, 2) / (GFT * R);
export const mphAt = (g, R) => Math.sqrt(Math.max(0, g) * GFT * R) / MPH;

export const cornerWeight = (ax, veh) => (ax === 'front' ? veh.weight * veh.fpct / 100 : veh.weight * (1 - veh.fpct / 100)) / 2;

function axleModels(geo, models, veh) {
  const out = {};
  for (const ax of AXES) {
    const g = geo[ax], sw = models[ax].sw0;
    const tab = sw.pts.filter((p) => isFinite(p.mr)).map((p) => ({ s: p.travel, L: p.shockLen, mr: p.mr, camber: p.camber, toe: p.toe }));
    const wu = ax === 'front' ? veh.wuF : veh.wuR;
    const Wc = cornerWeight(ax, veh);
    if (Wc - wu <= 1) return null;
    out[ax] = Sim.axleModel({ tab, ext: g.shock.ext, stroke: g.shock.stroke, sprungCorner: Wc - wu, prog: g.prog, zetaC: g.zetaC, zetaR: g.zetaR });
  }
  return out;
}

// Runs every sim once for the designs, the vehicle (store `veh`) and the scenario test inputs (store `sim`).
// Returns { ax, drop, corner, scenarios, Wu } or { error }; Wu is the unsprung weight per corner the sims used.
export function runSims(geo, models, veh, sp) {
  const ax = axleModels(geo, models, veh);
  if (!ax) return { error: 'Unsprung weight is more than the corner load. Check the weights.' };
  const vv = { W: veh.weight, fpct: veh.fpct, wb: veh.wb, cgh: veh.cgh };
  const Wu = { front: veh.wuF, rear: veh.wuR };
  const drop = Sim.drop(vv, ax, { H: sp.H * 12, pitch0: sp.pitch0, kt: veh.kt, Wu, T: 1.2 });

  const rcAtSim = (axn, so, si) => {
    const M = models[axn];
    const L = K.solve(M.S, thetaAt(M.sw0, so), 0), Rr = K.solve(M.S, thetaAt(M.sw0, si), 0);
    if (!L || !Rr) return 0;
    const R = mirrorState(Rr), r = rollCenter(L, R);
    return r && r.rc ? r.rc[1] - (L.cp[2] + R.cp[2]) / 2 : 0;
  };
  const track = { front: 2 * models.front.sw0.s0.cp[1], rear: 2 * models.rear.sw0.s0.cp[1] };
  const speeds = Array.from({ length: 41 }, (_, i) => sp.V * i / 40);
  const corner = Sim.corner(vv, ax, { ays: speeds.map((x) => latG(x, sp.R)), Wu, track, tireR: (geo.front.tireDia + geo.rear.tireDia) / 4 }, rcAtSim);
  corner.rows.forEach((row, i) => { row.v = speeds[i]; });

  const res = { ax, drop, corner, Wu };
  res.scenarios = scenarioResults(vv, ax, { ...SIM_DEF, ...sp, kt: veh.kt, Wu, track }, drop, corner);
  return res;
}

export function memberName(ax, key, L) {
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
    hud: [`t = ${fmt(t, 2)} s`, `chassis ${fmt(at(r.chassisLoad), 2)} g`],
  };
}

// Instantaneous left-corner force diagram, using the same response as the plots.
export function scenarioLoad(kind, t, sims, geo, models, sp, axle) {
  const r = sims?.scenarios?.[kind];
  if (!r) return null;
  const k = axle === 'front' ? 'fl' : 'rl';
  const at = values => lerpArr(r.t, values, t);
  const fz = at(r.tireLoad[k]);
  const brake = kind === 'brake' ? brakeLevel(sp, t) : 0;
  const rows = sims.corner?.rows;
  const ay = kind === 'corner' && rows?.length ? lerpArr(r.t, rows.map(w => w.ay), t) : 0;
  const F = [-fz * brake, -fz * ay, fz];
  const s = K.solve(models[axle].S, thetaAt(models[axle].sw0, at(r.wheelTravel[k])), 0);
  const Wu = sims.Wu[axle];
  return { F, s, Wu, L: s ? LOADS.linkLoads(s, geo[axle], F, Wu) : null };
}

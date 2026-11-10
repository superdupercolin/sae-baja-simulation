// Drop and cornering sims, link-load cases and 3D playback frames, built on the Sim, Loads and Kin engines.
import K from '../engine/kin.js';
import Sim from '../engine/simcore.js';
import LoadsEngine from '../engine/loads.js';
import { AXES, D2R, GFT, MPH } from './constants.js';
import { fmt } from './format.js';
import { lerpArr, mirrorState, rollCenter, stateAtTravel, thetaAt } from './geometry.js';

const LOADS = LoadsEngine.create(K);
export const G_IN = Sim.G;

export const latG = (mph, R) => Math.pow(mph * MPH, 2) / (GFT * R);
export const mphAt = (g, R) => Math.sqrt(Math.max(0, g) * GFT * R) / MPH;

export const cornerWeight = (ax, veh) => (ax === 'front' ? veh.weight * veh.fpct / 100 : veh.weight * (1 - veh.fpct / 100)) / 2;

function axleModels(geo, models, veh, sp) {
  const out = {};
  for (const ax of AXES) {
    const g = geo[ax], sw = models[ax].sw0;
    const tab = sw.pts.filter((p) => isFinite(p.mr)).map((p) => ({ s: p.travel, L: p.shockLen, mr: p.mr, camber: p.camber, toe: p.toe }));
    const wu = ax === 'front' ? sp.wuF : sp.wuR;
    const Wc = cornerWeight(ax, veh);
    if (Wc - wu <= 1) return null;
    out[ax] = Sim.axleModel({ tab, ext: g.shock.ext, stroke: g.shock.stroke, sprungCorner: Wc - wu, prog: sp.prog, zetaC: sp.zc, zetaR: sp.zr });
  }
  return out;
}

// Runs both sims and the link-load cases. Returns { ax, drop, corner, loads } or { error }.
export function runSims(geo, models, veh, sp) {
  const ax = axleModels(geo, models, veh, sp);
  if (!ax) return { error: 'Unsprung weight is more than the corner load. Check the weights.' };
  const vv = { W: veh.weight, fpct: veh.fpct, wb: veh.wb, cgh: veh.cgh };
  const Wu = { front: sp.wuF, rear: sp.wuR };
  const drop = Sim.drop(vv, ax, { H: sp.H * 12, pitch0: sp.pitch0, kt: sp.kt, Wu, T: 1.2 });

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

  const res = { ax, drop, corner };
  res.loads = computeLoads(geo, models, veh, sp, res);
  return res;
}

function computeLoads(geo, models, veh, sp, sims) {
  if (!sims.drop || !sims.corner || !sims.corner.rows.length) return null;
  const last = sims.corner.rows[sims.corner.rows.length - 1];
  const shift = veh.weight * veh.cgh * sp.brake / veh.wb;
  const out = {};
  for (const ax of AXES) {
    const g = geo[ax], M = models[ax], Wu = ax === 'front' ? sp.wuF : sp.wuR;
    const Wc = cornerWeight(ax, veh);
    const Wb = Math.max(0, Wc + (ax === 'front' ? 1 : -1) * shift / 2);
    const at = (travel) => K.solve(M.S, thetaAt(M.sw0, travel), 0);
    out[ax] = [
      { F: [0, 0, Wc], s: at(0) },
      { F: [0, 0, sims.drop[ax].tireMax], s: at(sims.drop[ax].sMax) },
      { F: [0, -last[ax].out * last.ay, last[ax].out], s: at(last[ax].so) },
      { F: [-Wb * sp.brake, 0, Wb], s: at(0) },
    ].map((c) => ({ F: c.F, s: c.s, Wu, L: c.s ? LOADS.linkLoads(c.s, g, c.F, Wu) : null }));
  }
  return out;
}

export function memberName(ax, key, L) {
  return {
    shock: 'Shock', legF: `${L.twoName} arm, front leg`, legR: `${L.twoName} arm, rear leg`, twoBJ: `${L.twoName} ball joint`, rigBJ: `${L.rigName} ball joint`,
    pivF: `${L.rigName} arm, front pivot`, pivR: `${L.rigName} arm, rear pivot`, tie: ax === 'front' ? 'Tie rod' : 'Toe link',
  }[key];
}

// ---------- playback in the whole-car view ----------

// Time (drop, s) or speed (corner, mph) range of a playback.
export function playbackRange(kind, sims) {
  if (!sims) return null;
  if (kind === 'drop' && sims.drop) { const r = sims.drop; return [-(r.v0 / Sim.G) - 0.2, r.rec.t[r.rec.t.length - 1]]; }
  if (kind === 'corner' && sims.corner && sims.corner.rows.length) return [0, sims.corner.rows[sims.corner.rows.length - 1].v];
  return null;
}

// Scene for the 3D view at playback position t: corner states, body transform and the overlay text.
export function playbackFrame(kind, t, sims, geo, models, veh, sp) {
  const xcg = veh.wb * veh.fpct / 100;
  if (kind === 'drop' && sims && sims.drop) {
    const r = sims.drop, rec = r.rec;
    let zc, th, sf, sr, nz = 0, xf = 0, xr = 0;
    if (t <= 0) {
      const tt = Math.max(t, -r.v0 / Sim.G);
      zc = rec.zc[0] - r.v0 * tt - 0.5 * Sim.G * tt * tt; th = rec.th[0]; sf = rec.sf[0]; sr = rec.sr[0];
    } else {
      const L = (k) => lerpArr(rec.t, rec[k], t);
      zc = L('zc'); th = L('th'); sf = L('sf'); sr = L('sr'); nz = L('nz'); xf = L('xf'); xr = L('xr');
    }
    const a = th * D2R, ca = Math.cos(a), sa = Math.sin(a);
    const xform = (p) => { const dx = p[0] - xcg, dz = p[2] - veh.cgh; return [xcg + dx * ca - dz * sa, p[1], veh.cgh + dx * sa + dz * ca + zc]; };
    const pf = xf / geo.front.shock.stroke * 100, pr = xr / geo.rear.shock.stroke * 100;
    const hud = t <= 0
      ? [`Falling from ${fmt(sp.H, 2)} ft`, `${fmt(-t, 2)} s to touchdown`]
      : [`t = ${fmt(t, 3)} s after touchdown`, `chassis ${fmt(nz, 1)} g, shock stroke F ${fmt(pf, 0)}% / R ${fmt(pr, 0)}%${pf > 100 || pr > 100 ? ', bottomed' : ''}`];
    return { cur: { front: stateAtTravel(models.front, sf, sf), rear: stateAtTravel(models.rear, sr, sr) }, xform, zExtra: sp.H * 12 + 2, hud };
  }
  if (kind === 'corner' && sims && sims.corner && sims.corner.rows.length) {
    const rows = sims.corner.rows, xs = rows.map((w) => w.v);
    const L = (fn) => lerpArr(xs, rows.map(fn), t);
    const ayNow = L((w) => w.ay), phi = L((w) => w.phi), hra = L((w) => w.hra);
    const ph = -phi * D2R, cp = Math.cos(ph), sn = Math.sin(ph);
    const xform = (p) => { const dz = p[2] - hra; return [p[0], p[1] * cp - dz * sn, hra + p[1] * sn + dz * cp]; };
    const fo = L((w) => w.front.so), fi = L((w) => w.front.si), ro = L((w) => w.rear.so), ri = L((w) => w.rear.si);
    const hud = [
      `${fmt(t, 1)} mph on a ${fmt(sp.R, 0)} ft radius, ${fmt(ayNow, 2)} g, roll ${fmt(phi, 1)}°`,
      `inside tire load F ${fmt(Math.max(0, L((w) => w.front.inn)), 0)} lb / R ${fmt(Math.max(0, L((w) => w.rear.inn)), 0)} lb`,
    ];
    return { cur: { front: stateAtTravel(models.front, fo, fi), rear: stateAtTravel(models.rear, ro, ri) }, xform, zExtra: 0, hud };
  }
  return null;
}

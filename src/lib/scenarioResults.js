import { response } from '../engine/response.js';
import Sim from '../engine/simcore.js';

export const WHEELS = ['fl', 'fr', 'rl', 'rr'];
const rad = Math.PI / 180;

export function pack(samples, ax) {
  const result = { t: [], camber: {}, tireLoad: {}, wheelTravel: {}, chassisLoad: [], z: [], pitch: [], roll: [], pivot: [] };
  WHEELS.forEach(k => { result.camber[k] = []; result.tireLoad[k] = []; result.wheelTravel[k] = []; });
  for (const s of samples) {
    result.t.push(s.t); result.chassisLoad.push(s.nz);
    result.z.push(s.z || 0); result.pitch.push(s.pitch || 0); result.roll.push(s.roll || 0); result.pivot.push(s.pivot || 0);
    WHEELS.forEach((k, i) => {
      const model = ax[i < 2 ? 'front' : 'rear'];
      result.camber[k].push(s.cam ? s.cam[i] : model.at(s.travel[i], 'camber') + (i % 2 ? 1 : -1) * (s.roll || 0) / rad);
      result.tireLoad[k].push(Math.max(0, s.tire[i]));
      result.wheelTravel[k].push(s.travel[i]);
    });
  }
  return result;
}

// Every scenario's recorded response. kinds: the response tests to run (the rest are left out: a caller that needs
// only some of them, e.g. profileMetrics for an optimizer's objective); drop and corner are always packed.
export const RESPONSE_KINDS = ['static', 'heave', 'roll', 'brake'];
export function scenarioResults(v, ax, p, drop, corner, kinds = RESPONSE_KINDS) {
  const results = {};
  for (const kind of kinds) results[kind] = pack(response(kind, v, ax, p), ax);
  const r = drop.rec, fall = -drop.v0 / Sim.G;
  const falling = Array.from({ length: 31 }, (_, i) => {
    const t = fall - 0.2 + (0.2 - fall) * i / 31, tt = Math.max(t, fall);
    return { t, travel: [r.sf[0], r.sf[0], r.sr[0], r.sr[0]], tire: [0, 0, 0, 0], nz: 0,
      z: r.zc[0] - drop.v0 * tt - 0.5 * Sim.G * tt * tt, pitch: r.th[0] * rad };
  });
  results.drop = pack([...falling, ...r.t.map((t, i) => ({ t,
    travel: [r.sf[i], r.sf[i], r.sr[i], r.sr[i]], tire: [r.Tf[i], r.Tf[i], r.Tr[i], r.Tr[i]],
    nz: Math.abs(r.nz[i]), z: r.zc[i], pitch: r.th[i] * rad,
  }))], ax);
  results.corner = pack(corner.rows.map((s, i) => ({ t: i * 3 / Math.max(1, corner.rows.length - 1),
    travel: [s.front.so, s.front.si, s.rear.so, s.rear.si], tire: [s.front.out, s.front.inn, s.rear.out, s.rear.inn],
    cam: [s.front.camO, s.front.camI, s.rear.camO, s.rear.camI], nz: Math.hypot(1, s.ay), roll: -s.phi * rad, pivot: s.hra,
  })), ax);
  return results;
}

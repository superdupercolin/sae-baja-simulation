// Solver adapter shared by geometry and simulations. A-arm theta remains private to its adapter;
// the public motion coordinate is wheel-center travel. Prepared models are rebuilt from designs in workers.
import K from '../engine/kin.js';
import * as Trailing from '../engine/trailingArm.js';
import { architectureOf, trailingInput } from './suspensionArchitecture.js';

export class SuspensionModelError extends Error {
  constructor(reason, message) { super(message); this.name = 'SuspensionModelError'; this.reason = reason; }
}

const requireResult = (r) => {
  if (!r.ok) throw new SuspensionModelError(r.reason, r.message || `Suspension solve failed: ${r.reason}.`);
  return r;
};

// Compatibility helper for the existing A-arm optimizer only; not a coordinate for other architectures.
export function angleAtTravel(sw, travel) {
  const p = sw.pts;
  if (travel <= p[0].travel) return p[0].theta;
  if (travel >= p.at(-1).travel) return p.at(-1).theta;
  for (let i = 1; i < p.length; i++) if (p[i].travel >= travel) {
    const a = p[i - 1], b = p[i], u = (travel - a.travel) / (b.travel - a.travel);
    return a.theta + u * (b.theta - a.theta);
  }
  throw new SuspensionModelError('invalid-travel', 'Wheel travel must be finite.');
}

const trailingState = (s) => ({ ...s, arch: 'trailing-links',
  link1I: s.links[0].inner, link1O: s.links[0].outer, link2I: s.links[1].inner, link2O: s.links[1].outer });

export function prepareModel(g, rack = 0) {
  const arch = architectureOf(g);
  if (arch === 'aarm') {
    const S = K.prepare(g), sw = K.sweep(S, rack, 121), sw0 = rack ? K.sweep(S, 0, 121) : sw;
    return { arch, S, sw, sw0, rack, capabilities: { steering: true, optimizer: true, app: true } };
  }
  if (rack) throw new SuspensionModelError('unsupported-steering', 'A linked trailing arm has no steering rack.');
  const S = Trailing.prepare(trailingInput(g));
  // A bounded search is explicitly reported as such if it reaches neither shock stop.
  // Search the full wheel-center sphere; the engine stops at the first geometry/shock failure.
  const radius = K.len(K.sub(S.g.wc, S.g.pivot));
  const raw = requireResult(Trailing.sweep(S, { min: -2 * radius, max: 2 * radius, step: 0.25 }));
  const sw = { pts: raw.pts.map(trailingState), s0: trailingState(raw.s0), lim: Object.fromEntries(
    Object.entries(raw.lim).map(([end, limit]) => [end, { ...limit, limited: limit.reason.startsWith('shock-') ? 'shock' : limit.reason }])) };
  S.shockStatic = S.ride.shockLen;
  return { arch, S, sw, sw0: sw, rack: 0, capabilities: { steering: false, optimizer: false, app: false } };
}

// Clamp only when explicitly requested for playback: requestedTravel and clamped remain visible.
export function solveModelTravel(M, travel, { rack = 0, clamp = false, display = false } = {}) {
  if (!Number.isFinite(travel)) throw new SuspensionModelError('invalid-travel', 'Wheel travel must be finite.');
  const sw = display ? M.sw : M.sw0, min = sw.pts[0].travel, max = sw.pts.at(-1).travel;
  if (!clamp && (travel < min - 1e-9 || travel > max + 1e-9)) throw new SuspensionModelError('outside-travel', 'Requested wheel travel is outside the solved sweep.');
  const target = Math.max(min, Math.min(max, travel));
  let state;
  if (M.arch === 'trailing-links') {
    if (rack) throw new SuspensionModelError('unsupported-steering', 'A linked trailing arm has no steering rack.');
    state = trailingState(requireResult(Trailing.solveAtTravel(M.S, target)).state);
  } else {
    state = K.solve(M.S, angleAtTravel(sw, target), rack);
    if (!state) throw new SuspensionModelError('geometry', 'The A-arm linkage does not assemble at this travel.');
    state.travel = state.wc[2] - sw.s0.wc[2];
  }
  return { ...state, requestedTravel: travel, clamped: target !== travel };
}

// A-arm slider behavior stays angle-based to preserve existing interactions; new architectures use travel.
export function solveModelFraction(M, fraction, rack = 0) {
  const f = Math.max(0, Math.min(1, fraction));
  if (!Number.isFinite(f)) throw new SuspensionModelError('invalid-travel', 'Travel fraction must be finite.');
  if (M.arch === 'trailing-links') return solveModelTravel(M, M.sw.pts[0].travel + f * (M.sw.pts.at(-1).travel - M.sw.pts[0].travel), { rack });
  const { droop, bump } = M.sw.lim, theta = droop.theta + (bump.theta - droop.theta) * f;
  const state = K.solve(M.S, theta, rack);
  if (!state) throw new SuspensionModelError('geometry', 'The A-arm linkage does not assemble at this fraction.');
  return { ...state, travel: state.wc[2] - M.sw.s0.wc[2] };
}

export function ridePose(g) {
  if (architectureOf(g) === 'trailing-links') return trailingState(Trailing.prepare(trailingInput(g)).ride);
  return K.solve(K.prepare(g), 0, 0);
}

// Schematic members for renderers. These describe connectivity, not a structural tube/plate envelope.
export function modelMembers(M, s) {
  if (M.arch === 'trailing-links') return [
    { key: 'arm', kind: 'rigid', points: [s.pivot, s.link1O, s.wc, s.link2O, s.pivot] },
    { key: 'link1', kind: 'link', points: [s.link1I, s.link1O] },
    { key: 'link2', kind: 'link', points: [s.link2I, s.link2O] },
    { key: 'shock', kind: 'shock', points: [s.shkL, s.shkU] },
  ];
  return [
    { key: 'lower', kind: 'rigid', points: [s.lcaF, s.lbj, s.lcaR] },
    { key: 'upper', kind: 'rigid', points: [s.ucaF, s.ubj, s.ucaR] },
    { key: 'upright', kind: 'rigid', points: [s.lbj, s.ubj, s.tro] },
    { key: 'tie', kind: 'link', points: [s.tri, s.tro] },
    { key: 'shock', kind: 'shock', points: [s.shkL, s.shkU] },
  ];
}

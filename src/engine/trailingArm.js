// Linked trailing-arm prototype: one rigid arm/carrier, a fixed spherical joint and two lateral links.
// X forward, Y left, Z up; inches, lb, degrees. Wheel-center travel is positive in bump.
// This engine is deliberately not wired into the app or its persisted design schema yet.
import K from './kin.js';
import Loads from './loads.js';

const { add, sub, mul, dot, cross, len, norm } = K;
const { solveLinear } = Loads.create(K);
const IDENTITY = [1, 0, 0, 0]; // quaternion [w, x, y, z]
const RESIDUAL = 1e-11; // inches
const CONDITION = 1e-7; // dimensionless; reject rank loss before normalizing tiny vectors
const TRAVEL_CONDITION = 1e-5; // wheel-height inversion loses accuracy sooner than the link constraints
const MAX_STEP = 0.25; // inches of wheel travel per continuation step
const MIN_STEP = 1e-6;
const xyz = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
const fail = (reason, message) => ({ ok: false, reason, message });

export class TrailingArmError extends Error {
  constructor(reason, message) { super(message); this.name = 'TrailingArmError'; this.reason = reason; }
}

function rotate(q, v) {
  const u = q.slice(1), t = mul(cross(u, v), 2);
  return add(v, add(mul(t, q[0]), cross(u, t)));
}

// Apply a world-frame rotation increment. Normalize to keep the carrier rigid over long traces.
function increment(q, delta) {
  const a = len(delta);
  if (!a) return q;
  const w = Math.cos(a / 2), v = mul(delta, Math.sin(a / 2) / a), u = q.slice(1);
  const next = [w * q[0] - dot(v, u), ...add(add(mul(u, w), mul(v, q[0])), cross(v, u))];
  const scale = Math.hypot(...next);
  return next.map((x) => x / scale);
}

// Carry a point fixed to the arm from its ride-height coordinates into a solved pose.
export function carry(S, state, point) {
  return add(S.g.pivot, rotate(state.rotation, sub(point, S.g.pivot)));
}

function pose(S, rotation) {
  const { g } = S, move = (p) => add(g.pivot, rotate(rotation, sub(p, g.pivot)));
  const wc = move(g.wc), shkL = move(g.shkL), axis = rotate(rotation, S.axis);
  const down = sub([0, 0, -1], mul(axis, -axis[2]));
  if (len(down) < CONDITION) return fail('wheel-orientation', 'The tire plane has no unique lowest point.');
  const cp = add(wc, mul(norm(down), g.tireDia / 2));
  const links = g.links.map((l) => ({ inner: l.inner, outer: move(l.outer) }));
  const shockLen = len(sub(g.shkU, shkL));
  if (shockLen < RESIDUAL) return fail('singular', 'The shock eyes coincide.');
  return { ok: true, rotation, wc, axis, cp, links, pivot: g.pivot, shkL, shkU: g.shkU, shockLen,
    travel: wc[2] - g.wc[2], ...K.measure(axis) };
}

// Each link supplies m_i . omega = 0. Their cross product is the instantaneous rotation axis.
// Link length derivatives point outward (inner -> outer); load directions use the opposite sign.
function differential(S, s) {
  const radii = s.links.map((l) => sub(l.outer, s.pivot));
  const moments = s.links.map((l, i) => cross(radii[i], norm(sub(l.outer, l.inner))));
  if (moments.some((m, i) => len(m) <= CONDITION * len(radii[i]))) {
    return fail('singular', 'A lateral link has no moment arm about the chassis joint.');
  }
  const raw = cross(norm(moments[0]), norm(moments[1])), conditioning = len(raw);
  if (conditioning < CONDITION) return fail('singular', 'The lateral-link constraints are dependent.');
  const axis = mul(raw, 1 / conditioning), r = sub(s.wc, s.pivot);
  const vertical = cross(axis, r)[2];
  if (Math.abs(vertical) <= TRAVEL_CONDITION * len(r)) {
    return fail('travel-turning-point', 'Wheel height cannot parameterize this configuration.');
  }
  const omega = mul(axis, 1 / vertical); // radians of carrier motion per inch of wheel travel
  const shockDirection = norm(sub(s.shkL, s.shkU));
  const mr = -dot(shockDirection, cross(omega, sub(s.shkL, s.pivot)));
  return { ok: true, moments, omega, mr, conditioning, branch: Math.sign(vertical),
    jacobian: [...moments, cross(r, [0, 0, 1])] };
}

function complete(S, s) {
  if (!s.ok) return s;
  const d = differential(S, s);
  if (!d.ok) return d;
  if (S.branch && d.branch !== S.branch) return fail('branch-lost', 'The solution crossed a wheel-travel branch boundary.');
  return { ...s, omega: d.omega, mr: d.mr, conditioning: d.conditioning };
}

function shockFailure(S, s) {
  if (s.shockLen > S.g.shock.ext + RESIDUAL) return fail('shock-extension', 'The shock has reached full extension.');
  if (s.shockLen < S.g.shock.ext - S.g.shock.stroke - RESIDUAL) return fail('shock-compression', 'The shock has reached full compression.');
  return null;
}

/** Input geometry describes the assembled ride pose; link lengths are derived, not independent inputs.
 * {pivot, wc, links:[{inner,outer},{inner,outer}], shkL, shkU, shock:{ext,stroke},
 *  tireDia, staticCamber, staticToe}. No CV, joint-angle, collision or structural constraints yet.
 * Throws TrailingArmError for malformed inputs or a singular/unusable ride pose.
 */
export function prepare(geometry) {
  const bad = (message) => { throw new TrailingArmError('invalid-input', message); };
  if (!geometry || typeof geometry !== 'object') bad('Geometry is required.');
  const g = structuredClone(geometry);
  for (const key of ['pivot', 'wc', 'shkL', 'shkU']) if (!xyz(g[key])) bad(`${key} needs three finite coordinates.`);
  if (!Array.isArray(g.links) || g.links.length !== 2 || g.links.some((l) => !l || !xyz(l.inner) || !xyz(l.outer))) bad('Exactly two lateral links are required.');
  if (!(Number.isFinite(g.tireDia) && g.tireDia > 0)) bad('Tire diameter must be positive.');
  if (![g.staticCamber, g.staticToe].every(Number.isFinite)) bad('Static camber and toe must be finite.');
  if (!g.shock || ![g.shock.ext, g.shock.stroke].every(Number.isFinite) || !(g.shock.ext > g.shock.stroke && g.shock.stroke > 0)) bad('Shock length and stroke are invalid.');
  const lengths = g.links.map((l) => len(sub(l.outer, l.inner)));
  if (lengths.some((l) => l < 1e-6) || len(sub(g.wc, g.pivot)) < 1e-6 || g.links.some((l) => len(sub(l.outer, g.pivot)) < 1e-6)) bad('Links and carrier lever arms must have nonzero length.');
  const S = { g, lengths, axis: K.spinAxis(g.staticCamber, g.staticToe) };
  S.ride = complete(S, pose(S, [...IDENTITY]));
  const error = S.ride.ok ? shockFailure(S, S.ride) : S.ride;
  if (error) throw new TrailingArmError(error.reason, error.message);
  S.branch = differential(S, S.ride).branch;
  return S;
}

function residuals(S, s, travel) {
  return [...s.links.map((l, i) => len(sub(l.outer, l.inner)) - S.lengths[i]), s.travel - travel];
}

// Local Newton correction on SO(3), using exact constraint derivatives and a bounded line search.
function correct(S, from, travel) {
  let q = increment(from.rotation, mul(from.omega, travel - from.travel));
  for (let i = 0; i < 24; i++) {
    const s = pose(S, q);
    if (!s.ok) return s;
    const e = residuals(S, s, travel), error = Math.max(...e.map(Math.abs));
    if (error <= RESIDUAL) return complete(S, s);
    const d = differential(S, s);
    if (!d.ok) return d;
    const delta = solveLinear(d.jacobian, e.map((v) => -v));
    if (!delta || !delta.every(Number.isFinite)) return fail('singular', 'The pose Jacobian cannot be solved.');
    let accepted = false;
    for (let scale = Math.min(1, 0.1 / len(delta)); scale >= 1 / 1024; scale /= 2) {
      const trial = increment(q, mul(delta, scale)), p = pose(S, trial);
      if (p.ok && Math.max(...residuals(S, p, travel).map(Math.abs)) < error) {
        q = trial; accepted = true; break;
      }
    }
    if (!accepted) return fail('nonconvergent', 'The local pose correction did not converge.');
  }
  return fail('nonconvergent', 'The local pose correction exceeded its iteration limit.');
}

function advance(S, from, target) {
  if (!Number.isFinite(target)) return { ...fail('invalid-input', 'Travel must be finite.'), lastState: from };
  let current = from, step = MAX_STEP;
  for (let count = 0; count < 20000; count++) {
    if (Math.abs(target - current.travel) <= RESIDUAL) return { ok: true, state: current };
    const dt = Math.sign(target - current.travel) * Math.min(step, Math.abs(target - current.travel));
    let next = withinSphere(S, current.travel + dt) ? correct(S, current, current.travel + dt)
      : fail('unreachable', 'Wheel height is outside the sphere about the chassis joint.');
    if (next.ok) {
      // Local continuation must not jump to a distant root with the same Jacobian sign.
      const cosine = Math.abs(next.rotation.reduce((sum, v, i) => sum + v * current.rotation[i], 0));
      if (2 * Math.acos(Math.min(1, cosine)) > 0.1) next = fail('branch-lost', 'The pose moved too far for a local continuation step.');
    }
    if (next.ok) next = shockFailure(S, next) || next;
    if (!next.ok) {
      if (Math.abs(dt) <= MIN_STEP) return { ...next, lastState: current, requestedTravel: target };
      step = Math.abs(dt) / 2;
    } else { current = next; step = Math.min(MAX_STEP, step * 2); }
  }
  return { ...fail('nonconvergent', 'Continuation exceeded its step limit.'), lastState: current, requestedTravel: target };
}

// Always starts at the assembled ride pose; failure includes the last reachable pose, never a fake state.
const withinSphere = (S, t) => Math.abs(S.g.wc[2] + t - S.g.pivot[2]) <= len(sub(S.g.wc, S.g.pivot)) + RESIDUAL;
export function solveAtTravel(S, travel) {
  if (Number.isFinite(travel) && !withinSphere(S, travel)) return { ...fail('unreachable', 'Wheel height is outside the sphere about the chassis joint.'), lastState: S.ride };
  return advance(S, S.ride, travel);
}

// Trace a path continuously, including reversals, for branch-reversibility checks and future playback.
export function trace(S, travels) {
  if (!Array.isArray(travels) || travels.some((t) => !Number.isFinite(t))) return fail('invalid-input', 'Travel samples must be a finite array.');
  const pts = [];
  let state = S.ride;
  for (const t of travels) {
    const result = advance(S, state, t);
    if (!result.ok) return { ...result, pts };
    state = result.state; pts.push(state);
  }
  return { ok: true, pts };
}

// Search bounds are explicit, not physical travel limits. Stops at the first failed constraint per direction.
export function sweep(S, { min = -6, max = 6, step = 0.25 } = {}) {
  if (![min, max, step].every(Number.isFinite) || min >= 0 || max <= 0 || step <= 0 || (max - min) / step > 10000) return fail('invalid-input', 'Sweep needs min < 0 < max and a positive step (at most 10000 samples).');
  const scan = (bound) => {
    const pts = [], dir = Math.sign(bound);
    let state = S.ride;
    while (Math.abs(bound - state.travel) > RESIDUAL) {
      const target = dir * Math.min(Math.abs(bound), Math.abs(state.travel) + step);
      const result = advance(S, state, target);
      if (!result.ok) {
        if (Math.abs(result.lastState.travel - state.travel) > RESIDUAL) pts.push(result.lastState);
        return { pts, limit: { travel: result.lastState.travel, reason: result.reason } };
      }
      state = result.state; pts.push(state);
    }
    return { pts, limit: { travel: state.travel, reason: 'search-bound' } };
  };
  const droop = scan(min), bump = scan(max);
  return { ok: true, s0: S.ride, pts: [...droop.pts.reverse(), S.ride, ...bump.pts], lim: { droop: droop.limit, bump: bump.limit } };
}

// Kinematic readouts, not additions to the vehicle dynamic equations. RC is for a mirrored axle at equal travel.
// Use velocity of the CURRENT contact point carried with the rigid carrier, not the moving lowest-point locus.
export function geometryFacts(S, state, { wheelbase, cgHeight } = {}) {
  const velocity = (p) => cross(state.omega, sub(p, S.g.pivot));
  const vcp = velocity(state.cp), vw = velocity(state.wc);
  const rollCenter = Math.abs(vcp[2]) > CONDITION ? state.cp[2] + state.cp[1] * vcp[1] / vcp[2] : null;
  const antiSquat = Number.isFinite(wheelbase) && wheelbase > 0 && Number.isFinite(cgHeight) && cgHeight > 0
    ? -vw[0] / vw[2] * wheelbase / cgHeight * 100 : null;
  return { rollCenter, antiSquat, wheelVelocity: vw, contactVelocity: vcp };
}

/** Explicit external forces [{at:[x,y,z], force:[Fx,Fy,Fz]}] in the solved pose, plus a free moment (lb in).
 * No implicit drive/brake torque assumption or unsprung mass placement. Reactions act ON the moving assembly.
 * Axial member forces are positive in tension; shockCompression is positive in compression.
 */
export function solveLoads(S, travel, { forces = [], moment = [0, 0, 0] } = {}) {
  if (!Array.isArray(forces) || forces.some((f) => !f || !xyz(f.at) || !xyz(f.force)) || !xyz(moment)) return fail('invalid-input', 'Forces need finite application points/vectors and a finite moment.');
  const result = solveAtTravel(S, travel);
  if (!result.ok) return result;
  const s = result.state, points = [...s.links.map((l) => l.outer), s.shkL];
  const directions = [...s.links.map((l) => norm(sub(l.inner, l.outer))), norm(sub(s.shkU, s.shkL))];
  const lever = len(sub(s.wc, s.pivot));
  const shockMoment = cross(sub(s.shkL, s.pivot), directions[2]);
  if (Math.abs(dot(norm(s.omega), shockMoment)) <= CONDITION * lever) return fail('singular-load', 'The shock cannot react a moment about the instantaneous axis.');
  const columns = [[1, 0, 0, 0, 0, 0], [0, 1, 0, 0, 0, 0], [0, 0, 1, 0, 0, 0],
    ...directions.map((d, i) => [...d, ...mul(cross(sub(points[i], s.pivot), d), 1 / lever)])];
  const forceSum = forces.reduce((sum, f) => add(sum, f.force), [0, 0, 0]);
  const momentSum = forces.reduce((sum, f) => add(sum, cross(sub(f.at, s.pivot), f.force)), moment);
  const values = solveLinear(Array.from({ length: 6 }, (_, i) => columns.map((c) => c[i])), [...mul(forceSum, -1), ...mul(momentSum, -1 / lever)]);
  if (!values || !values.every(Number.isFinite)) return fail('singular-load', 'The reaction equations cannot be solved.');
  const members = [{ key: 'pivot', at: s.pivot, vec: values.slice(0, 3), kind: 'joint', F: Math.hypot(...values.slice(0, 3)) },
    ...directions.map((d, i) => ({ key: ['link1', 'link2', 'shock'][i], at: points[i], vec: mul(d, values[i + 3]), kind: 'axial', F: values[i + 3] }))];
  return { ok: true, state: s, members, shockCompression: -values[5] };
}
